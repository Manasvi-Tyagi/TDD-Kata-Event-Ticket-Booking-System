import { randomBytes, randomUUID } from "node:crypto";
import { sign } from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { getPrismaClient } from "../src/database/prisma";
import type { PrismaClient } from "../src/generated/prisma/client";

const eventsPath = "/api/events";
const dayInMilliseconds = 24 * 60 * 60 * 1000;
const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
const adminId = randomUUID();
const userId = randomUUID();
const fixtureCodes = new Set<string>();
const fixtureNames = new Set<string>();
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
        data: [
            { id: adminId, email: `${adminId}@example.com`, passwordHash: "fixture-only", role: "ADMIN" },
            { id: userId, email: `${userId}@example.com`, passwordHash: "fixture-only", role: "USER" },
        ],
    });
});

afterEach(async () => {
    if (databaseVerified && fixtureCodes.size > 0) {
        await prisma.event.deleteMany({
            where: { OR: [{ eventCode: { in: [...fixtureCodes] } }, { name: { in: [...fixtureNames] } }] },
        });
        fixtureCodes.clear();
        fixtureNames.clear();
    }
});

afterAll(async () => {
    try {
        if (databaseVerified) {
            await prisma.user.deleteMany({ where: { id: { in: [adminId, userId] } } });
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

function bearerFor(id: string): string {
    return `Bearer ${sign({}, signingSecret, { algorithm: "HS256", subject: id, expiresIn: 300 })}`;
}

function eventInput(offset = dayInMilliseconds) {
    const eventCode = randomUUID();
    const name = `Test concert ${eventCode}`;
    fixtureCodes.add(eventCode);
    fixtureNames.add(name);
    return {
        eventCode,
        name,
        venue: "Test venue",
        category: "concert",
        eventDateTime: new Date(Date.now() + offset).toISOString(),
        ticketPrice: 25.5,
        availableSeats: 12,
    };
}

describe("POST /api/events", () => {
    test("returns 201 and saves all required event fields for an admin", async () => {
        const input = eventInput();

        await request(app).post(eventsPath).set("Authorization", bearerFor(adminId)).send(input).expect(201);

        const saved = await prisma.event.findUniqueOrThrow({ where: { eventCode: input.eventCode } });
        expect(saved).toMatchObject({
            id: expect.any(String),
            eventCode: input.eventCode,
            name: input.name,
            venue: input.venue,
            category: input.category,
            eventDateTime: new Date(input.eventDateTime),
            availableSeats: input.availableSeats,
        });
        expect(saved.ticketPrice.toString()).toBe("25.5");
    });

    test("accepts zero price and zero seats", async () => {
        const input = { ...eventInput(), ticketPrice: 0, availableSeats: 0 };

        await request(app).post(eventsPath).set("Authorization", bearerFor(adminId)).send(input).expect(201);

        const saved = await prisma.event.findUniqueOrThrow({ where: { eventCode: input.eventCode } });
        expect(saved.ticketPrice.toString()).toBe("0");
        expect(saved.availableSeats).toBe(0);
    });

    test("returns 409 for a duplicate event code and preserves the original event", async () => {
        const original = await prisma.event.create({ data: eventInput() });
        const input = { ...eventInput(), eventCode: original.eventCode };

        await request(app).post(eventsPath).set("Authorization", bearerFor(adminId)).send(input).expect(409);

        await expect(prisma.event.findMany({ where: { eventCode: original.eventCode } })).resolves.toEqual([original]);
    });

    test.each([
        { label: "a missing event code", overrides: { eventCode: undefined } },
        { label: "a missing name", overrides: { name: undefined } },
        { label: "a missing venue", overrides: { venue: undefined } },
        { label: "a missing category", overrides: { category: undefined } },
        { label: "a missing event date and time", overrides: { eventDateTime: undefined } },
        { label: "an invalid event date and time", overrides: { eventDateTime: "not-a-date" } },
        { label: "a missing ticket price", overrides: { ticketPrice: undefined } },
        { label: "a negative ticket price", overrides: { ticketPrice: -0.01 } },
        { label: "a missing seat count", overrides: { availableSeats: undefined } },
        { label: "a negative seat count", overrides: { availableSeats: -1 } },
        { label: "a fractional seat count", overrides: { availableSeats: 1.5 } },
    ])("returns 400 for $label and saves no event", async ({ overrides }) => {
        const input = eventInput();

        await request(app).post(eventsPath).set("Authorization", bearerFor(adminId))
            .send({ ...input, ...overrides }).expect(400);

        await expect(prisma.event.count({
            where: { OR: [{ eventCode: input.eventCode }, { name: input.name }] },
        })).resolves.toBe(0);
    });

    test("requires authentication", async () => {
        const input = eventInput();

        await request(app).post(eventsPath).send(input).expect(401);

        await expect(prisma.event.findUnique({ where: { eventCode: input.eventCode } })).resolves.toBeNull();
    });

    test("returns 403 for an authenticated normal user", async () => {
        const input = eventInput();

        await request(app).post(eventsPath).set("Authorization", bearerFor(userId)).send(input).expect(403);

        await expect(prisma.event.findUnique({ where: { eventCode: input.eventCode } })).resolves.toBeNull();
    });
});

describe("GET /api/events", () => {
    test("returns only upcoming events to an authenticated normal user", async () => {
        const upcoming = await prisma.event.create({ data: eventInput() });
        const soldOut = await prisma.event.create({ data: { ...eventInput(), availableSeats: 0 } });
        const past = await prisma.event.create({ data: eventInput(-dayInMilliseconds) });
        const requestTime = Date.now();

        const response = await request(app).get(eventsPath).set("Authorization", bearerFor(userId)).expect(200);

        expect(response.body).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: upcoming.id, eventCode: upcoming.eventCode }),
            expect.objectContaining({ id: soldOut.id, eventCode: soldOut.eventCode }),
        ]));
        expect(response.body).not.toContainEqual(expect.objectContaining({ id: past.id }));
        for (const event of response.body as { eventDateTime: string }[]) {
            expect(Date.parse(event.eventDateTime)).toBeGreaterThan(requestTime);
        }
    });

    test("requires authentication", async () => {
        await request(app).get(eventsPath).expect(401);
    });
});
