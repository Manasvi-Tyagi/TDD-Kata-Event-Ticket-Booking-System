import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { sign } from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { bookTickets } from "../src/bookings/book-tickets";
import { getPrismaClient } from "../src/database/prisma";
import { getTestDatabaseUrl } from "../src/database/test-database-url";
import { PrismaClient } from "../src/generated/prisma/client";

const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
const userId = randomUUID();
const fixtureUserIds = new Set([userId]);
const fixtureEventIds = new Set<string>();
const oneDay = 24 * 60 * 60 * 1000;
let prisma: PrismaClient;
let databaseVerified = false;

beforeAll(async () => {
    process.env.JWT_SECRET = signingSecret;
    prisma = getPrismaClient();
    const [identity] = await prisma.$queryRaw<{ database: string; role: string }[]>`
        SELECT current_database() AS database, current_user AS role
    `;
    expect(identity).toEqual({ database: "ticket_booking_test", role: "ticket_booking_test" });
    databaseVerified = true;

    await prisma.user.create({
        data: { id: userId, email: `${userId}@example.com`, passwordHash: "fixture-only", role: "USER" },
    });
});

afterEach(async () => {
    if (databaseVerified && fixtureEventIds.size > 0) {
        const ids = [...fixtureEventIds];
        await prisma.booking.deleteMany({ where: { eventId: { in: ids } } });
        await prisma.event.deleteMany({ where: { id: { in: ids } } });
        fixtureEventIds.clear();
    }
});

afterAll(async () => {
    try {
        if (databaseVerified) {
            await prisma.user.deleteMany({ where: { id: { in: [...fixtureUserIds] } } });
        }
    } finally {
        if (previousSigningSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = previousSigningSecret;
        }
        await prisma?.$disconnect();
    }
});

function eventFixture(availableSeats = 5, dateOffset = oneDay) {
    const id = randomUUID();
    fixtureEventIds.add(id);
    return prisma.event.create({
        data: {
            id,
            eventCode: id,
            name: "Booking test concert",
            venue: "Test venue",
            category: "concert",
            eventDateTime: new Date(Date.now() + dateOffset),
            ticketPrice: "19.95",
            availableSeats,
        },
    });
}

function bookingPath(eventId: string): string {
    return `/api/events/${eventId}/book`;
}

function book(eventId: string, body: { tickets?: unknown }, purchaserId = userId) {
    const token = sign({}, signingSecret, { algorithm: "HS256", subject: purchaserId, expiresIn: 300 });
    return request(app).post(bookingPath(eventId)).set("Authorization", `Bearer ${token}`).send(body);
}

async function expectNoBookingAndUnchangedSeats(event: { id: string; availableSeats: number }) {
    await expect(prisma.booking.count({ where: { eventId: event.id } })).resolves.toBe(0);
    await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({
        availableSeats: event.availableSeats,
    });
}

async function waitForBookingTransactions(lockPid: number, expectedWaiters: number) {
    for (let attempt = 0; attempt < 80; attempt++) {
        // PostgreSQL can queue the second waiter behind the first waiter.
        const [state] = await prisma.$queryRaw<{ waiters: number }[]>`
            WITH RECURSIVE blocked(pid) AS (
                SELECT ${lockPid}::integer
                UNION
                SELECT activity.pid
                FROM pg_stat_activity AS activity
                JOIN blocked ON blocked.pid = ANY(pg_blocking_pids(activity.pid))
                WHERE activity.datname = current_database()
            )
            SELECT count(*)::integer AS waiters FROM blocked WHERE pid <> ${lockPid}::integer
        `;
        if (state.waiters === expectedWaiters) {
            return;
        }
        await delay(25);
    }

    throw new Error("Booking requests must reach PostgreSQL while the event row is locked");
}

describe("POST /api/events/:id/book", () => {
    test("returns 201, reduces seats and records the authenticated user's confirmed booking at the current price", async () => {
        const event = await eventFixture();

        await book(event.id, { tickets: 3 }).expect(201);

        const bookings = await prisma.booking.findMany({ where: { eventId: event.id } });
        expect(bookings).toHaveLength(1);
        expect(bookings[0]).toMatchObject({
            userId, eventId: event.id, ticketCount: 3, status: "CONFIRMED", bookingDate: expect.any(Date),
        });
        expect(bookings[0].totalPrice.toString()).toBe("59.85");
        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({
            availableSeats: 2,
        });
    });

    test("allows booking all remaining seats", async () => {
        const event = await eventFixture(2);

        await book(event.id, { tickets: 2 }).expect(201);

        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({
            availableSeats: 0,
        });
        await expect(prisma.booking.findMany({ where: { eventId: event.id } })).resolves.toEqual([
            expect.objectContaining({ userId, ticketCount: 2, status: "CONFIRMED" }),
        ]);
    });

    test.each([
        { label: "zero tickets", body: { tickets: 0 } },
        { label: "a negative ticket count", body: { tickets: -1 } },
        { label: "a fractional ticket count", body: { tickets: 1.5 } },
        { label: "a missing ticket count", body: {} },
        { label: "a string ticket count", body: { tickets: "2" } },
        { label: "a null ticket count", body: { tickets: null } },
    ])("returns 400 for $label without changing the database", async ({ body }) => {
        const event = await eventFixture();

        const response = await book(event.id, body);

        await expectNoBookingAndUnchangedSeats(event);
        expect(response.status).toBe(400);
    });

    test.each([
        { label: "there are insufficient seats", seats: 2, tickets: 3, dateOffset: oneDay },
        { label: "the event is sold out", seats: 0, tickets: 1, dateOffset: oneDay },
        { label: "the event is in the past", seats: 5, tickets: 1, dateOffset: -oneDay },
    ])("returns 409 when $label and leaves seats unchanged", async ({ seats, tickets, dateOffset }) => {
        const event = await eventFixture(seats, dateOffset);

        const response = await book(event.id, { tickets });

        await expectNoBookingAndUnchangedSeats(event);
        expect(response.status).toBe(409);
        expect(response.body).toEqual(expect.objectContaining({ error: expect.any(String) }));
    });

    test("returns a JSON 404 and creates no booking if the event is missing", async () => {
        const eventId = randomUUID();
        fixtureEventIds.add(eventId);

        const response = await book(eventId, { tickets: 1 });

        await expect(prisma.booking.count({ where: { userId } })).resolves.toBe(0);
        expect(response.status).toBe(404);
        expect(response.body).toEqual(expect.objectContaining({ error: expect.any(String) }));
    });

    test("returns 401 without authentication and leaves seats unchanged", async () => {
        const event = await eventFixture();

        const response = await request(app).post(bookingPath(event.id)).send({ tickets: 1 });

        await expectNoBookingAndUnchangedSeats(event);
        expect(response.status).toBe(401);
    });
});

describe("Booking consistency", () => {
    test("stores the exact price at the accepted ticket and price limits", async () => {
        const tickets = 2_147_483_647;
        const event = await eventFixture(tickets);
        await prisma.event.update({ where: { id: event.id }, data: { ticketPrice: "9999999999.99" } });

        const response = await book(event.id, { tickets }).expect(201);
        const exactTotal = "21474836469978525163.53";
        expect(response.body.totalPrice).toBe(exactTotal);
        const saved = await prisma.booking.findUniqueOrThrow({ where: { id: response.body.id } });
        expect(saved.totalPrice.toFixed(2)).toBe(exactTotal);

        const token = sign({}, signingSecret, { algorithm: "HS256", subject: userId, expiresIn: 300 });
        const history = await request(app).get("/api/bookings/me").set("Authorization", `Bearer ${token}`).expect(200);
        expect(history.body).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: saved.id, totalPrice: exactTotal }),
        ]));
    });

    test("uses the committed event date when booking waits behind a reschedule", async () => {
        const event = await eventFixture();
        let pending: Promise<request.Response> | undefined;
        try {
            await prisma.$transaction(async (tx) => {
                const [lock] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
                await tx.event.update({
                    where: { id: event.id },
                    data: { eventDateTime: new Date(Date.now() - oneDay) },
                });
                pending = book(event.id, { tickets: 1 }).then((response) => response);
                await waitForBookingTransactions(lock.pid, 1);
            });

            expect(await pending).toMatchObject({ status: 409, body: { error: "Event has already started" } });
            await expectNoBookingAndUnchangedSeats(event);
        } finally {
            await pending;
        }
    });

    test("only one of two competing bookings for four and three of five seats succeeds", async () => {
        const event = await eventFixture(5);
        const secondUserId = randomUUID();
        fixtureUserIds.add(secondUserId);
        await prisma.user.create({
            data: { id: secondUserId, email: `${secondUserId}@example.com`, passwordHash: "fixture-only" },
        });

        const locker = new PrismaClient({ adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }) });
        let pending: Promise<PromiseSettledResult<request.Response>[]> | undefined;
        try {
            const { responses } = await locker.$transaction(async (tx) => {
                const [lock] = await tx.$queryRaw<{ pid: number }[]>`
                    SELECT pg_backend_pid() AS pid FROM "Event" WHERE id = ${event.id}::uuid FOR UPDATE
                `;
                const responses = Promise.allSettled([
                    book(event.id, { tickets: 4 }, userId),
                    book(event.id, { tickets: 3 }, secondUserId),
                ]);
                pending = responses;
                await waitForBookingTransactions(lock.pid, 2);
                return { responses };
            });

            const statuses = (await responses).map((result) => {
                if (result.status === "rejected") throw result.reason;
                return result.value.status;
            });
            expect([...statuses].sort()).toEqual([201, 409]);

            const winner = statuses[0] === 201 ? { userId, ticketCount: 4 } : { userId: secondUserId, ticketCount: 3 };
            const bookings = await prisma.booking.findMany({ where: { eventId: event.id } });
            expect(bookings).toEqual([expect.objectContaining({ ...winner, status: "CONFIRMED" })]);
            await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({
                availableSeats: 5 - winner.ticketCount,
            });
        } finally {
            await pending;
            await locker.$disconnect();
        }
    });

    test("rolls back the seat reservation if PostgreSQL rejects the booking insert", async () => {
        const event = await eventFixture();

        await expect(bookTickets(event.id, randomUUID(), 3)).rejects.toMatchObject({ code: "P2003" });

        await expectNoBookingAndUnchangedSeats(event);
    });

    test("preserves the original booking total after the event price changes", async () => {
        const event = await eventFixture();
        await book(event.id, { tickets: 3 }).expect(201);
        const booking = await prisma.booking.findFirstOrThrow({ where: { eventId: event.id, userId } });
        expect(booking.totalPrice.toString()).toBe("59.85");

        const updatedEvent = await prisma.event.update({ where: { id: event.id }, data: { ticketPrice: "29.95" } });

        expect(updatedEvent.ticketPrice.toString()).toBe("29.95");
        await expect(prisma.booking.findUnique({ where: { id: booking.id } })).resolves.toEqual(booking);
    });
});
