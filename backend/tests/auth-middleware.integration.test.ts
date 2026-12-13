import { randomBytes, randomUUID } from "node:crypto";
import express, { type Express, type RequestHandler } from "express";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { getPrismaClient } from "../src/database/prisma";
import type { PrismaClient } from "../src/generated/prisma/client";

const signingSecret = randomBytes(32).toString("hex");
const previousSigningSecret = process.env.JWT_SECRET;
const userId = randomUUID();
const adminId = randomUUID();
let app: Express;
let prisma: PrismaClient;
let databaseVerified = false;

beforeAll(async () => {
    process.env.JWT_SECRET = signingSecret;
    const { requireAuth, requireAdmin } = require("../src/auth/auth-middleware") as {
        requireAuth: RequestHandler;
        requireAdmin: RequestHandler;
    };

    app = express();
    const sendIdentity: RequestHandler = (_req, res) => {
        const user = res.locals.user;
        res.json({ id: user?.id, role: user?.role });
    };
    app.get("/protected", requireAuth, sendIdentity);
    app.get("/admin", requireAuth, requireAdmin, sendIdentity);

    prisma = getPrismaClient();
    const [identity] = await prisma.$queryRaw<{ database: string; role: string }[]>`
        SELECT current_database() AS database, current_user AS role
    `;
    expect(identity).toEqual({ database: "ticket_booking_test", role: "ticket_booking_test" });
    databaseVerified = true;

    await prisma.user.createMany({
        data: [
            { id: userId, email: `${userId}@example.com`, passwordHash: "fixture-only", role: "USER" },
            { id: adminId, email: `${adminId}@example.com`, passwordHash: "fixture-only", role: "ADMIN" },
        ],
    });
});

afterAll(async () => {
    try {
        if (databaseVerified) {
            await prisma.user.deleteMany({ where: { id: { in: [userId, adminId] } } });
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

function tokenFor(id: string, expiresIn = 300, secret = signingSecret): string {
    return sign({}, secret, { algorithm: "HS256", subject: id, expiresIn });
}

describe("Authentication middleware", () => {
    test("returns 401 when the Authorization header is missing", async () => {
        await request(app).get("/protected").expect(401);
    });

    test("returns 401 for a malformed bearer token", async () => {
        await request(app).get("/protected").set("Authorization", "Bearer not-a-jwt").expect(401);
    });

    test("returns 401 for a token signed with the wrong secret", async () => {
        const token = tokenFor(userId, 300, randomBytes(32).toString("hex"));

        await request(app).get("/protected").set("Authorization", `Bearer ${token}`).expect(401);
    });

    test("returns 401 for an expired token", async () => {
        const token = tokenFor(userId, -60);

        await request(app).get("/protected").set("Authorization", `Bearer ${token}`).expect(401);
    });

    test("makes the authenticated identity available to the route", async () => {
        const token = tokenFor(userId);

        const response = await request(app).get("/protected").set("Authorization", `Bearer ${token}`).expect(200);

        expect(response.body).toEqual({ id: userId, role: "USER" });
    });
});

describe("Admin middleware", () => {
    test("returns 403 for an authenticated normal user", async () => {
        const token = tokenFor(userId);

        await request(app).get("/admin").set("Authorization", `Bearer ${token}`).expect(403);
    });

    test("allows an authenticated admin through", async () => {
        const token = tokenFor(adminId);

        const response = await request(app).get("/admin").set("Authorization", `Bearer ${token}`).expect(200);

        expect(response.body).toEqual({ id: adminId, role: "ADMIN" });
    });
});
