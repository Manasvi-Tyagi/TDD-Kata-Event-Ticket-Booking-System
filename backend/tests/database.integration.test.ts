import { randomUUID } from "node:crypto";
import { getPrismaClient } from "../src/database/prisma";
import type { Prisma, PrismaClient } from "../src/generated/prisma/client";

let prisma: PrismaClient;

beforeAll(async () => {
    prisma = getPrismaClient();
    const [identity] = await prisma.$queryRaw<{ database: string; role: string }[]>`
        SELECT current_database() AS database, current_user AS role
    `;
    expect(identity).toEqual({ database: "ticket_booking_test", role: "ticket_booking_test" });
});

afterAll(async () => {
    await prisma?.$disconnect();
});

function createEvent(tx: Prisma.TransactionClient) {
    return tx.event.create({
        data: {
            eventCode: randomUUID(),
            name: "Test event",
            venue: "Test venue",
            category: "concert",
            eventDateTime: new Date("2030-01-01T12:00:00Z"),
            ticketPrice: "25.50",
            availableSeats: 10,
        },
    });
}

function createUser(tx: Prisma.TransactionClient) {
    return tx.user.create({
        data: { email: `${randomUUID()}@example.invalid`, passwordHash: "test-fixture" },
    });
}

async function expectPostgresError(code: string, write: (tx: Prisma.TransactionClient) => Promise<unknown>) {
    await expect(prisma.$transaction(async (tx) => {
        await write(tx);
        throw new Error(`Expected PostgreSQL to reject the write with SQLSTATE ${code}`);
    })).rejects.toMatchObject({
        code: "P2010",
        meta: { driverAdapterError: { cause: { originalCode: code } } },
    });
}

test("connects to the migrated test database", async () => {
    await expect(prisma.booking.count()).resolves.toEqual(expect.any(Number));
});

test("PostgreSQL rejects duplicate user email addresses", async () => {
    await expectPostgresError("23505", async (tx) => {
        const { email } = await createUser(tx);
        await tx.$executeRaw`INSERT INTO "User" ("email", "passwordHash") VALUES (${email}, 'test-fixture')`;
    });
});

test("PostgreSQL rejects updating an event to an existing event code", async () => {
    await expectPostgresError("23505", async (tx) => {
        const first = await createEvent(tx);
        const second = await createEvent(tx);
        await tx.$executeRaw`UPDATE "Event" SET "eventCode" = ${first.eventCode} WHERE id = ${second.id}::uuid`;
    });
});

test.each(["user", "event"])("PostgreSQL rejects a booking with no matching %s", async (missing) => {
    await expectPostgresError("23503", async (tx) => {
        const userId = missing === "user" ? randomUUID() : (await createUser(tx)).id;
        const eventId = missing === "event" ? randomUUID() : (await createEvent(tx)).id;
        await tx.$executeRaw`
            INSERT INTO "Booking" ("userId", "eventId", "ticketCount", "totalPrice")
            VALUES (${userId}::uuid, ${eventId}::uuid, 1, 25.50)
        `;
    });
});

test.each([
    { description: "zero tickets", ticketCount: 0, total: "0.00" },
    { description: "a negative total", ticketCount: 1, total: "-0.01" },
])("PostgreSQL rejects $description on a booking", async ({ ticketCount, total }) => {
    await expectPostgresError("23514", async (tx) => {
        const event = await createEvent(tx);
        const user = await createUser(tx);
        await tx.$executeRaw`
            INSERT INTO "Booking" ("userId", "eventId", "ticketCount", "totalPrice")
            VALUES (${user.id}::uuid, ${event.id}::uuid, ${ticketCount}, ${total}::numeric)
        `;
    });
});

test("PostgreSQL rejects negative seats and prices", async () => {
    await expectPostgresError("23514", async (tx) => {
        const event = await createEvent(tx);
        await tx.$executeRaw`UPDATE "Event" SET "availableSeats" = -1 WHERE id = ${event.id}::uuid`;
    });
    await expectPostgresError("23514", async (tx) => {
        const event = await createEvent(tx);
        await tx.$executeRaw`UPDATE "Event" SET "ticketPrice" = -0.01 WHERE id = ${event.id}::uuid`;
    });
});
