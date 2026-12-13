import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { sign } from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { getPrismaClient } from "../src/database/prisma";
import { getTestDatabaseUrl } from "../src/database/test-database-url";
import { PrismaClient, type Booking, type BookingStatus, type Event } from "../src/generated/prisma/client";

const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
const ownerId = randomUUID();
const otherUserId = randomUUID();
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

    await prisma.user.createMany({
        data: [ownerId, otherUserId].map((id) => ({
            id, email: `${id}@example.com`, passwordHash: "fixture-only",
        })),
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
            await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherUserId] } } });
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

async function cancellationFixture(dateOffset = oneDay, status: BookingStatus = "CONFIRMED") {
    const id = randomUUID();
    fixtureEventIds.add(id);
    const event = await prisma.event.create({
        data: {
            id,
            eventCode: id,
            name: "Cancellation test concert",
            venue: "Test venue",
            category: "concert",
            eventDateTime: new Date(Date.now() + dateOffset),
            ticketPrice: "19.95",
            availableSeats: status === "CANCELLED" ? 8 : 5,
        },
    });
    const booking = await prisma.booking.create({
        data: {
            eventId: event.id,
            userId: ownerId,
            ticketCount: 3,
            totalPrice: "59.85",
            bookingDate: new Date(Date.now() - 2 * oneDay),
            status,
        },
    });
    return { event, booking };
}

function cancel(bookingId: string, purchaserId: string | null = ownerId) {
    const cancellation = request(app).post(`/api/bookings/${bookingId}/cancel`);
    if (purchaserId) {
        const token = sign({}, signingSecret, { algorithm: "HS256", subject: purchaserId, expiresIn: 300 });
        cancellation.set("Authorization", `Bearer ${token}`);
    }
    return cancellation;
}

async function expectState(expectedBooking: Booking, expectedEvent: Event) {
    await expect(prisma.booking.findMany({ where: { eventId: expectedEvent.id } }))
        .resolves.toEqual([expectedBooking]);
    await expect(prisma.event.findUnique({ where: { id: expectedEvent.id } })).resolves.toEqual(expectedEvent);
}

async function waitForCancellations(lockPid: number, waiters: number, requestsFinished: () => boolean = () => false) {
    for (let attempt = 0; attempt < 80 && !requestsFinished(); attempt++) {
        // PostgreSQL can queue one request behind the other.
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
        if (state.waiters === waiters) {
            return true;
        }
        await delay(25);
    }
    return false;
}

describe("POST /api/bookings/:id/cancel", () => {
    test("rolls back booking status when restoring seats overflows legacy inventory", async () => {
        const { booking, event } = await cancellationFixture();
        const availableSeats = 2_147_483_647;
        await prisma.event.update({ where: { id: event.id }, data: { availableSeats } });
        const diagnostics = jest.spyOn(console, "error").mockImplementation(() => {});
        try {
            const response = await cancel(booking.id).expect(500);
            expect(response.body).toEqual({ error: "Booking cancellation failed" });
            await expectState(booking, { ...event, availableSeats });
            expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({
                operation: "Booking cancellation failed",
                code: expect.stringMatching(/^P\d{4}$/),
            }));
        } finally {
            diagnostics.mockRestore();
        }
    });

    test("uses the new start time when cancellation waits behind a reschedule", async () => {
        const { booking, event } = await cancellationFixture();
        const eventDateTime = new Date(Date.now() - oneDay);
        let pending: Promise<request.Response> | undefined;
        try {
            await prisma.$transaction(async (tx) => {
                const [lock] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
                await tx.event.update({ where: { id: event.id }, data: { eventDateTime } });
                pending = cancel(booking.id).then((response) => response);
                expect(await waitForCancellations(lock.pid, 1)).toBe(true);
            });
            expect(await pending).toMatchObject({ status: 409, body: { error: "Event has already started" } });
            await expectState(booking, { ...event, eventDateTime });
        } finally {
            await pending;
        }
    });

    test("marks the owner's booking cancelled and restores exactly its ticket count", async () => {
        const { booking, event } = await cancellationFixture();

        await cancel(booking.id).expect(200);

        await expectState(
            { ...booking, status: "CANCELLED" },
            { ...event, availableSeats: event.availableSeats + booking.ticketCount },
        );
    });

    test.each([
        { label: "another user tries to cancel", requester: otherUserId, expectedStatus: 403 },
        { label: "the booking is missing", missing: true, expectedStatus: 404 },
        { label: "the event has started", dateOffset: -oneDay, expectedStatus: 409 },
        { label: "the booking is already cancelled", status: "CANCELLED" as const, expectedStatus: 409 },
        { label: "the request is unauthenticated", requester: null, expectedStatus: 401 },
    ])("leaves the booking and seats unchanged when $label", async ({
        requester, missing, dateOffset, status, expectedStatus,
    }) => {
        const { booking, event } = await cancellationFixture(dateOffset, status);
        const bookingId = missing ? randomUUID() : booking.id;

        const response = await cancel(bookingId, requester);

        await expectState(booking, event);
        if (missing) {
            await expect(prisma.booking.findUnique({ where: { id: bookingId } })).resolves.toBeNull();
        }
        expect(response.status).toBe(expectedStatus);
        expect(response.headers["content-type"]).toMatch(/json/);
    });

    test("returns 400 for a malformed booking ID", async () => {
        const response = await cancel("not-a-booking-id");

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: "Invalid booking ID" });
    });

    test("restores seats only once when two requests try to cancel the same booking", async () => {
        const { booking, event } = await cancellationFixture();
        const locker = new PrismaClient({ adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }) });
        let pending: Promise<PromiseSettledResult<request.Response>[]> | undefined;
        try {
            const bothBlocked = await locker.$transaction(async (tx) => {
                const [lock] = await tx.$queryRaw<{ pid: number }[]>`
                    SELECT pg_backend_pid() AS pid FROM "Event" WHERE id = ${event.id}::uuid FOR UPDATE
                `;
                await tx.$queryRaw`
                    SELECT id FROM "Booking" WHERE id = ${booking.id}::uuid FOR UPDATE
                `;

                let finished = false;
                pending = Promise.allSettled([cancel(booking.id), cancel(booking.id)]).then((responses) => {
                    finished = true;
                    return responses;
                });
                return waitForCancellations(lock.pid, 2, () => finished);
            });

            const statuses = (await pending)?.map((result) => {
                if (result.status === "rejected") throw result.reason;
                return result.value.status;
            });
            expect(statuses?.sort()).toEqual([200, 409]);
            expect(bothBlocked).toBe(true);
            await expectState(
                { ...booking, status: "CANCELLED" },
                { ...event, availableSeats: event.availableSeats + booking.ticketCount },
            );
        } finally {
            await pending;
            await locker.$disconnect();
        }
    });
});
