import { randomBytes, randomUUID } from "node:crypto";
import { sign } from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { getPrismaClient } from "../src/database/prisma";
import type { BookingStatus, PrismaClient } from "../src/generated/prisma/client";

const eventsPath = "/api/events";
const dayInMilliseconds = 24 * 60 * 60 * 1000;
const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
const adminId = randomUUID();
const userId = randomUUID();
const fixtureCodes = new Set<string>();
const fixtureNames = new Set<string>();
const fixtureBookingIds = new Set<string>();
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
    if (databaseVerified && fixtureBookingIds.size > 0) {
        await prisma.booking.deleteMany({ where: { id: { in: [...fixtureBookingIds] } } });
        fixtureBookingIds.clear();
    }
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

describe("GET /api/events/admin", () => {
    test("lists future and past events only for administrators", async () => {
        const upcoming = await prisma.event.create({ data: eventInput() });
        const past = await prisma.event.create({ data: eventInput(-dayInMilliseconds) });
        await request(app).get(`${eventsPath}/admin`).expect(401);
        await request(app).get(`${eventsPath}/admin`).set("Authorization", bearerFor(userId)).expect(403);
        const response = await request(app).get(`${eventsPath}/admin`).set("Authorization", bearerFor(adminId)).expect(200);
        expect(response.body).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: upcoming.id }),
            expect.objectContaining({ id: past.id }),
        ]));
    });
});

describe("GET /api/events/search", () => {
    const searchPath = `${eventsPath}/search`;

    async function searchFixtures() {
        const tag = randomUUID();
        const boundary = Date.now() + 3 * dayInMilliseconds;
        const date = new Date(boundary).toISOString();
        const base = {
            name: `${tag} Jazz Night`,
            venue: `${tag} Main Hall`,
            category: "concert",
            eventDateTime: date,
            ticketPrice: 35.5,
        };
        // Each variant differs from the match on only one search dimension.
        const variants = {
            match: {},
            otherName: { name: `${tag} Chamber Music` },
            otherVenue: { venue: `${tag} Side Room` },
            otherCategory: { category: "theatre" },
            beforeStart: { eventDateTime: new Date(boundary - dayInMilliseconds).toISOString() },
            afterEnd: { eventDateTime: new Date(boundary + dayInMilliseconds).toISOString() },
            belowMinimum: { ticketPrice: 35.49 },
            aboveMaximum: { ticketPrice: 35.51 },
        };
        const fixtures = Object.entries(variants).map(([label, overrides]) => ({
            label,
            data: { ...eventInput(), ...base, ...overrides },
        }));
        await prisma.event.createMany({ data: fixtures.map(({ data }) => data) });

        const codes = Object.fromEntries(fixtures.map(({ label, data }) => [label, data.eventCode])) as
            Record<keyof typeof variants, string>;
        return {
            codes,
            filters: {
                name: `${tag} jAZZ`,
                venue: `${tag} mAIN`,
                category: "concert",
                startDate: date,
                endDate: date,
                minPrice: "35.50",
                maxPrice: "35.50",
            },
        };
    }

    test.each([
        { filter: "name", excluded: "otherName" },
        { filter: "venue", excluded: "otherVenue" },
        { filter: "category", excluded: "otherCategory" },
        { filter: "startDate", excluded: "beforeStart" },
        { filter: "endDate", excluded: "afterEnd" },
        { filter: "minPrice", excluded: "belowMinimum" },
        { filter: "maxPrice", excluded: "aboveMaximum" },
    ] as const)("filters by $filter on its own", async ({ filter, excluded }) => {
        const { codes, filters } = await searchFixtures();

        const response = await request(app).get(searchPath).set("Authorization", bearerFor(userId))
            .query({ [filter]: filters[filter] }).expect(200);

        expect(response.body).toEqual(expect.arrayContaining(Object.entries(codes)
            .filter(([label]) => label !== excluded)
            .map(([, eventCode]) => expect.objectContaining({ eventCode }))));
        expect(response.body).not.toContainEqual(expect.objectContaining({ eventCode: codes[excluded] }));
    });

    test("requires every supplied filter to match", async () => {
        const { codes, filters } = await searchFixtures();

        const response = await request(app).get(searchPath).set("Authorization", bearerFor(userId))
            .query(filters).expect(200);

        expect(response.body).toEqual([expect.objectContaining({ eventCode: codes.match })]);
    });

    test("matches the whole category regardless of letter case", async () => {
        const { codes } = await searchFixtures();

        const exact = await request(app).get(searchPath).set("Authorization", bearerFor(userId))
            .query({ category: "CONCERT" }).expect(200);
        const partial = await request(app).get(searchPath).set("Authorization", bearerFor(userId))
            .query({ category: "conc" }).expect(200);

        expect(exact.body).toContainEqual(expect.objectContaining({ eventCode: codes.match }));
        expect(exact.body).not.toContainEqual(expect.objectContaining({ eventCode: codes.otherCategory }));
        expect(partial.body).not.toContainEqual(expect.objectContaining({ eventCode: codes.match }));
    });

    test("returns an empty array when no events match", async () => {
        const response = await request(app).get(searchPath).set("Authorization", bearerFor(userId))
            .query({ name: `No event named ${randomUUID()}` }).expect(200);

        expect(response.body).toEqual([]);
    });

    test.each([
        { label: "a malformed start date", query: { startDate: "not-a-date" } },
        { label: "a malformed end date", query: { endDate: "not-a-date" } },
        { label: "a reversed date range", query: { startDate: "2030-03-03T00:00:00Z", endDate: "2030-03-01T00:00:00Z" } },
        { label: "a non-numeric minimum price", query: { minPrice: "free" } },
        { label: "a non-numeric maximum price", query: { maxPrice: "free" } },
        { label: "a negative minimum price", query: { minPrice: "-0.01" } },
        { label: "a negative maximum price", query: { maxPrice: "-0.01" } },
        { label: "a reversed price range", query: { minPrice: "50", maxPrice: "25" } },
    ])("returns 400 for $label", async ({ query }) => {
        await request(app).get(searchPath).set("Authorization", bearerFor(userId)).query(query).expect(400);
    });

    test("returns 401 for unauthenticated access", async () => {
        await request(app).get(searchPath).query({ name: "Jazz" }).expect(401);
    });
});

function eventPath(id: string): string {
    return `${eventsPath}/${id}`;
}

function eventUpdateInput() {
    const { availableSeats: _availableSeats, ...input } = eventInput();
    return input;
}

async function bookEvent(eventId: string, status: BookingStatus = "CONFIRMED") {
    const booking = await prisma.booking.create({
        data: { eventId, userId, ticketCount: 2, totalPrice: "51.00", status },
    });
    fixtureBookingIds.add(booking.id);
    return booking;
}

describe("PUT /api/events/:id", () => {
    test("updates event details and price without changing seats or existing booking totals", async () => {
        const original = await prisma.event.create({ data: eventInput() });
        const booking = await bookEvent(original.id);
        const input = {
            ...eventUpdateInput(),
            venue: "Updated venue",
            category: "theatre",
            eventDateTime: new Date(Date.now() + 2 * dayInMilliseconds).toISOString(),
            ticketPrice: 35.75,
        };

        await request(app).put(eventPath(original.id)).set("Authorization", bearerFor(adminId)).send(input).expect(200);

        const saved = await prisma.event.findUniqueOrThrow({ where: { id: original.id } });
        const { ticketPrice, eventDateTime, ...details } = input;
        expect(saved).toMatchObject({
            ...details,
            eventDateTime: new Date(eventDateTime),
            availableSeats: original.availableSeats,
        });
        expect(saved.ticketPrice.toString()).toBe(ticketPrice.toString());
        await expect(prisma.booking.findUnique({ where: { id: booking.id } })).resolves.toEqual(booking);
    });

    test("allows an event to retain its own event code", async () => {
        const original = await prisma.event.create({ data: eventInput() });
        const input = { ...eventUpdateInput(), eventCode: original.eventCode };

        await request(app).put(eventPath(original.id)).set("Authorization", bearerFor(adminId)).send(input).expect(200);

        await expect(prisma.event.findUnique({ where: { id: original.id } })).resolves.toMatchObject({
            eventCode: original.eventCode, name: input.name,
        });
    });

    test("returns 409 when the event code belongs to another event", async () => {
        const original = await prisma.event.create({ data: eventInput() });
        const other = await prisma.event.create({ data: eventInput() });
        const input = { ...eventUpdateInput(), eventCode: other.eventCode };

        await request(app).put(eventPath(original.id)).set("Authorization", bearerFor(adminId)).send(input).expect(409);

        await expect(prisma.event.findUnique({ where: { id: original.id } })).resolves.toEqual(original);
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
        { label: "an attempt to change seats", overrides: { availableSeats: 50 } },
    ])("returns 400 for $label and leaves the event unchanged", async ({ overrides }) => {
        const original = await prisma.event.create({ data: eventInput() });

        await request(app).put(eventPath(original.id)).set("Authorization", bearerFor(adminId))
            .send({ ...eventUpdateInput(), ...overrides }).expect(400);

        await expect(prisma.event.findUnique({ where: { id: original.id } })).resolves.toEqual(original);
    });
});

describe("DELETE /api/events/:id", () => {
    test("returns 204 and deletes an event that has no bookings", async () => {
        const event = await prisma.event.create({ data: eventInput() });

        await request(app).delete(eventPath(event.id)).set("Authorization", bearerFor(adminId)).expect(204);

        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toBeNull();
    });

    test.each(["CONFIRMED", "CANCELLED"] as const)("returns 409 and preserves a %s booking", async (status) => {
        const event = await prisma.event.create({ data: eventInput() });
        const booking = await bookEvent(event.id, status);

        await request(app).delete(eventPath(event.id)).set("Authorization", bearerFor(adminId)).expect(409);

        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toEqual(event);
        await expect(prisma.booking.findUnique({ where: { id: booking.id } })).resolves.toEqual(booking);
    });
});

describe("POST /api/events/:id/add-seats", () => {
    test("reserves integer capacity for confirmed tickets so cancellation stays possible", async () => {
        const limit = 2_147_483_647;
        const event = await prisma.event.create({ data: { ...eventInput(), availableSeats: limit } });
        const customer = bearerFor(userId);
        const booked = await request(app).post(`${eventsPath}/${event.id}/book`)
            .set("Authorization", customer).send({ tickets: limit }).expect(201);
        fixtureBookingIds.add(booked.body.id);

        await request(app).post(`${eventsPath}/${event.id}/add-seats`)
            .set("Authorization", bearerFor(adminId)).send({ seats: 1 }).expect(400);
        await request(app).post(`/api/bookings/${booked.body.id}/cancel`)
            .set("Authorization", customer).expect(200);
        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({ availableSeats: limit });
    });

    test("serializes concurrent seat additions when only one seat of total capacity is left", async () => {
        const limit = 2_147_483_647;
        const event = await prisma.event.create({ data: { ...eventInput(), availableSeats: limit - 1 } });
        const booked = await request(app).post(`${eventsPath}/${event.id}/book`)
            .set("Authorization", bearerFor(userId)).send({ tickets: 2 }).expect(201);
        fixtureBookingIds.add(booked.body.id);
        const add = () => request(app).post(`${eventsPath}/${event.id}/add-seats`)
            .set("Authorization", bearerFor(adminId)).send({ seats: 1 });

        const results = await Promise.all([add(), add()]);
        expect(results.map((response) => response.status).sort()).toEqual([200, 400]);
        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({ availableSeats: limit - 2 });
    });

    test("increases available seats by the requested amount", async () => {
        const event = await prisma.event.create({ data: eventInput() });

        await request(app).post(`${eventPath(event.id)}/add-seats`).set("Authorization", bearerFor(adminId))
            .send({ seats: 8 }).expect(200);

        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toEqual({
            ...event, availableSeats: event.availableSeats + 8,
        });
    });

    test.each([
        { label: "a missing seat count", seats: undefined },
        { label: "zero seats", seats: 0 },
        { label: "a negative seat count", seats: -1 },
        { label: "a fractional seat count", seats: 1.5 },
        { label: "a non-numeric seat count", seats: "5" },
    ])("returns 400 for $label and leaves seats unchanged", async ({ seats }) => {
        const event = await prisma.event.create({ data: eventInput() });

        await request(app).post(`${eventPath(event.id)}/add-seats`).set("Authorization", bearerFor(adminId))
            .send({ seats }).expect(400);

        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toEqual(event);
    });

    test("preserves every increment when seat additions run concurrently", async () => {
        const event = await prisma.event.create({ data: eventInput() });
        const additions = [2, 4, 7, 11];

        await Promise.all(additions.map((seats) => request(app).post(`${eventPath(event.id)}/add-seats`)
            .set("Authorization", bearerFor(adminId)).send({ seats }).expect(200)));

        const total = additions.reduce((sum, seats) => sum + seats, event.availableSeats);
        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toMatchObject({
            availableSeats: total,
        });
    });
});

describe.each([
    { operation: "update", send: (id: string) => request(app).put(eventPath(id)).send(eventUpdateInput()) },
    { operation: "delete", send: (id: string) => request(app).delete(eventPath(id)) },
    { operation: "add seats", send: (id: string) => request(app).post(`${eventPath(id)}/add-seats`).send({ seats: 5 }) },
])("Admin event $operation checks", ({ send }) => {
    test("returns a JSON 404 for a missing event", async () => {
        const response = await send(randomUUID()).set("Authorization", bearerFor(adminId)).expect(404);

        expect(response.body).toEqual(expect.objectContaining({ error: expect.any(String) }));
    });

    test("returns 400 for a malformed event ID", async () => {
        await send("not-a-uuid").set("Authorization", bearerFor(adminId)).expect(400);
    });

    test("returns 401 without authentication", async () => {
        const event = await prisma.event.create({ data: eventInput() });

        await send(event.id).expect(401);

        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toEqual(event);
    });

    test("returns 403 for an authenticated normal user", async () => {
        const event = await prisma.event.create({ data: eventInput() });

        await send(event.id).set("Authorization", bearerFor(userId)).expect(403);

        await expect(prisma.event.findUnique({ where: { id: event.id } })).resolves.toEqual(event);
    });
});
