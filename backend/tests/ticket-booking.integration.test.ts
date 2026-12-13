import { randomBytes, randomUUID } from "node:crypto";
import { sign } from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { getPrismaClient } from "../src/database/prisma";
import type { PrismaClient } from "../src/generated/prisma/client";

const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
const userId = randomUUID();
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
            await prisma.user.deleteMany({ where: { id: userId } });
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

function book(eventId: string, body: { tickets?: unknown }) {
    const token = sign({}, signingSecret, { algorithm: "HS256", subject: userId, expiresIn: 300 });
    return request(app).post(bookingPath(eventId)).set("Authorization", `Bearer ${token}`).send(body);
}

async function expectNoBookingAndUnchangedSeats(event: { id: string; availableSeats: number }) {
    await expect(prisma.booking.count({ where: { eventId: event.id } })).resolves.toBe(0);
    await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({
        availableSeats: event.availableSeats,
    });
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
