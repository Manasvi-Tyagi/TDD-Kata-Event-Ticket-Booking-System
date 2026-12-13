import { randomUUID } from "node:crypto";
import { compare } from "bcrypt";
import request from "supertest";
import app from "../src/app";
import { getPrismaClient } from "../src/database/prisma";
import type { PrismaClient } from "../src/generated/prisma/client";

const registrationPath = "/api/auth/register";
const fixtureEmails = new Set<string>();
let prisma: PrismaClient;

beforeAll(async () => {
    prisma = getPrismaClient();
    const [identity] = await prisma.$queryRaw<{ database: string; role: string }[]>`
        SELECT current_database() AS database, current_user AS role
    `;
    expect(identity).toEqual({ database: "ticket_booking_test", role: "ticket_booking_test" });
});

afterEach(async () => {
    if (fixtureEmails.size > 0) {
        await prisma.user.deleteMany({ where: { email: { in: [...fixtureEmails] } } });
        fixtureEmails.clear();
    }
});

afterAll(async () => {
    await prisma?.$disconnect();
});

function registration() {
    const email = `registration-${randomUUID()}@example.com`;
    fixtureEmails.add(email);
    return { name: "Taylor Example", email, password: "ExampleRegistration!42" };
}

describe("POST /api/auth/register", () => {
    test("returns 201, saves a USER with a bcrypt hash, and keeps credentials out of the response", async () => {
        const input = registration();

        const response = await request(app).post(registrationPath).send(input);

        expect(response.status).toBe(201);
        const saved = await prisma.user.findUniqueOrThrow({ where: { email: input.email } });
        expect(saved).toMatchObject({ name: input.name, email: input.email, role: "USER" });
        expect(saved.passwordHash).not.toBe(input.password);
        await expect(compare(input.password, saved.passwordHash)).resolves.toBe(true);
        const body = JSON.stringify(response.body);
        expect(body).not.toContain('"passwordHash"');
        expect(body).not.toContain(saved.passwordHash);
        expect(body).not.toContain(input.password);
    });

    test("returns 409 for an existing email and leaves only one user", async () => {
        const input = registration();

        const first = await request(app).post(registrationPath).send(input);
        const duplicate = await request(app).post(registrationPath).send(input);

        expect([first.status, duplicate.status]).toEqual([201, 409]);
        await expect(prisma.user.count({ where: { email: input.email } })).resolves.toBe(1);
    });

    test.each([
        { label: "a missing name", overrides: { name: undefined } },
        { label: "a missing email", overrides: { email: undefined } },
        { label: "a missing password", overrides: { password: undefined } },
        { label: "a blank name", overrides: { name: "   " } },
        { label: "a name containing NUL", overrides: { name: "Taylor\u0000Example" } },
        { label: "an empty password", overrides: { password: "" } },
        { label: "a password shorter than eight characters", overrides: { password: "Short!7" } },
        { label: "a non-string password", overrides: { password: 12345 } },
    ])("returns 400 for $label", async ({ overrides }) => {
        const input = registration();

        const response = await request(app).post(registrationPath).send({ ...input, ...overrides });

        expect(response.status).toBe(400);
        await expect(prisma.user.findUnique({ where: { email: input.email } })).resolves.toBeNull();
    });

    test("returns 400 for a malformed JSON body", async () => {
        const response = await request(app).post(registrationPath)
            .set("Content-Type", "application/json").send('{"email":');

        expect(response.status).toBe(400);
        expect(response.body).toEqual({ error: "Invalid registration request body" });
    });

    test("returns 400 for an invalid email address", async () => {
        const input = registration();
        const email = input.email.replace("@", "");
        fixtureEmails.add(email);

        const response = await request(app).post(registrationPath).send({ ...input, email });

        expect(response.status).toBe(400);
        await expect(prisma.user.findUnique({ where: { email } })).resolves.toBeNull();
    });

    test("returns 400 and saves no user when the caller requests the ADMIN role", async () => {
        const input = registration();

        const response = await request(app).post(registrationPath).send({ ...input, role: "ADMIN" });

        expect(response.status).toBe(400);
        await expect(prisma.user.findUnique({ where: { email: input.email } })).resolves.toBeNull();
    });
});
