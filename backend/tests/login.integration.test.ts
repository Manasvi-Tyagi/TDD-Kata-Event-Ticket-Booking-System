import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcrypt";
import type { Express } from "express";
import { verify } from "jsonwebtoken";
import request from "supertest";
import { getPrismaClient } from "../src/database/prisma";
import type { PrismaClient } from "../src/generated/prisma/client";

const loginPath = "/api/auth/login";
const email = `login-${randomUUID()}@example.com`;
const password = "ExampleLoginPassword!42";
const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
let app: Express;
let prisma: PrismaClient;
let userId: string | undefined;

beforeAll(async () => {
    process.env.JWT_SECRET = signingSecret;
    // Load the application after configuring the suite's signing secret.
    const { default: application } = require("../src/app") as typeof import("../src/app");
    app = application;

    prisma = getPrismaClient();
    const [identity] = await prisma.$queryRaw<{ database: string; role: string }[]>`
        SELECT current_database() AS database, current_user AS role
    `;
    expect(identity).toEqual({ database: "ticket_booking_test", role: "ticket_booking_test" });

    const user = await prisma.user.create({
        data: { name: "Login fixture", email, passwordHash: await hash(password, 4) },
        select: { id: true },
    });
    userId = user.id;
});

afterAll(async () => {
    try {
        if (userId) {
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

describe("POST /api/auth/login", () => {
    test("returns a signed, expiring JWT for the authenticated user", async () => {
        const response = await request(app).post(loginPath).send({ email, password });

        expect(response.status).toBe(200);
        expect(response.body).toEqual(expect.objectContaining({ token: expect.any(String) }));
        const payload = verify(response.body.token, signingSecret);
        if (typeof payload === "string" || typeof payload.exp !== "number") {
            throw new Error("Expected the login JWT to contain an expiry");
        }

        expect(payload.sub).toBe(userId);
        expect(payload.role).toBe("USER");
        expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    });

    test("returns the same generic 401 for a wrong password and an unknown email", async () => {
        const wrongPassword = await request(app).post(loginPath)
            .send({ email, password: "IncorrectPassword!42" });
        const unknownEmail = await request(app).post(loginPath)
            .send({ email: `unknown-${randomUUID()}@example.com`, password });

        expect([wrongPassword.status, unknownEmail.status]).toEqual([401, 401]);
        expect(wrongPassword.body).toEqual({ error: expect.stringMatching(/\S/) });
        expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    test.each([
        { label: "a missing email", overrides: { email: undefined } },
        { label: "a malformed email", overrides: { email: "invalid-email" } },
        { label: "a missing password", overrides: { password: undefined } },
        { label: "an empty password", overrides: { password: "" } },
        { label: "a non-string password", overrides: { password: 12345 } },
    ])("returns 400 for $label", async ({ overrides }) => {
        const response = await request(app).post(loginPath).send({ email, password, ...overrides });

        expect(response.status).toBe(400);
    });
});
