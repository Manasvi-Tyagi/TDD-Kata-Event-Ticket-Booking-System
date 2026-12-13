import { randomBytes, randomUUID } from "node:crypto";
import { sign } from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { getPrismaClient } from "../src/database/prisma";
import type { BookingStatus, PrismaClient } from "../src/generated/prisma/client";

const path = "/api/bookings/me";
const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
const userId = randomUUID();
const otherUserId = randomUUID();
const fixtureEventIds = new Set<string>();
const eventDateTime = new Date("2030-08-10T19:00:00.000Z");
const bookingDate = new Date("2030-08-01T12:30:00.000Z");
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
        data: [userId, otherUserId].map((id) => ({
            id,
            email: `${id}@example.com`,
            passwordHash: "fixture-only",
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
            await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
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

function createEvent() {
    const id = randomUUID();
    fixtureEventIds.add(id);
    return prisma.event.create({
        data: {
            id,
            eventCode: id,
            name: "Summer concert",
            venue: "City theatre",
            category: "concert",
            eventDateTime,
            ticketPrice: "19.97",
            availableSeats: 10,
        },
    });
}

function createBooking(
    eventId: string,
    purchaserId = userId,
    status: BookingStatus = "CONFIRMED",
    date = bookingDate,
) {
    return prisma.booking.create({
        data: {
            eventId,
            userId: purchaserId,
            ticketCount: 2,
            totalPrice: "39.94",
            bookingDate: date,
            status,
        },
    });
}

function getMyBookings(purchaserId = userId) {
    const token = sign({}, signingSecret, { algorithm: "HS256", subject: purchaserId, expiresIn: 300 });
    return request(app).get(path).set("Authorization", `Bearer ${token}`);
}

describe("GET /api/bookings/me", () => {
    test("returns confirmed and cancelled bookings with event details", async () => {
        const event = await createEvent();
        const confirmed = await createBooking(event.id);
        const cancelled = await createBooking(event.id, userId, "CANCELLED");

        const { body } = await getMyBookings().expect(200).expect("Content-Type", /json/);

        const expectedDetails = {
            ticketCount: 2,
            totalPrice: "39.94",
            bookingDate: bookingDate.toISOString(),
            event: expect.objectContaining({
                id: event.id,
                eventCode: event.eventCode,
                name: event.name,
                venue: event.venue,
                category: event.category,
                eventDateTime: eventDateTime.toISOString(),
            }),
        };
        expect(body).toHaveLength(2);
        expect(body).toEqual(expect.arrayContaining([
            expect.objectContaining({ ...expectedDetails, id: confirmed.id, status: "CONFIRMED" }),
            expect.objectContaining({ ...expectedDetails, id: cancelled.id, status: "CANCELLED" }),
        ]));
    });

    test("returns bookings in descending order by booking date", async () => {
        const event = await createEvent();
        const newest = await createBooking(event.id, userId, "CONFIRMED", new Date("2030-08-03T12:30:00.000Z"));
        const oldest = await createBooking(event.id);
        const middle = await createBooking(event.id, userId, "CANCELLED", new Date("2030-08-02T12:30:00.000Z"));

        const { body } = await getMyBookings().expect(200);

        expect(body).toEqual([
            expect.objectContaining({ id: newest.id }),
            expect.objectContaining({ id: middle.id }),
            expect.objectContaining({ id: oldest.id }),
        ]);
    });

    test("returns an empty array for an authenticated user without bookings", async () => {
        await getMyBookings().expect(200).expect("Content-Type", /json/).expect([]);
    });

    test("returns 401 when the request is unauthenticated", async () => {
        const event = await createEvent();
        await createBooking(event.id);

        await request(app).get(path).expect(401);
    });

    test("returns only the authenticated user's bookings even when users book the same event", async () => {
        const event = await createEvent();
        const ownBooking = await createBooking(event.id);
        const otherBooking = await createBooking(event.id, otherUserId);

        const ownResponse = await getMyBookings().expect(200);
        const otherResponse = await getMyBookings(otherUserId).expect(200);

        expect(ownResponse.body).toEqual([expect.objectContaining({ id: ownBooking.id })]);
        expect(otherResponse.body).toEqual([expect.objectContaining({ id: otherBooking.id })]);
    });

    test("returns the original booking total after the event price changes", async () => {
        const event = await createEvent();
        const booking = await createBooking(event.id);
        await prisma.event.update({ where: { id: event.id }, data: { ticketPrice: "29.95" } });

        const { body } = await getMyBookings().expect(200);

        expect(body).toEqual([expect.objectContaining({
            id: booking.id,
            totalPrice: "39.94",
            event: expect.objectContaining({ id: event.id, ticketPrice: "29.95" }),
        })]);
    });
});
