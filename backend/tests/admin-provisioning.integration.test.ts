import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { compare } from "bcrypt";
import { getPrismaClient } from "../src/database/prisma";
import type { PrismaClient } from "../src/generated/prisma/client";

const password = "ExampleAdminPassword!42";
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

function fixtureEmail(): string {
    const email = `admin-provisioning-${randomUUID()}@example.com`;
    fixtureEmails.add(email);
    return email;
}

function provision(email: string, adminPassword: string) {
    return new Promise<{ exitCode: number | string; stdout: string; stderr: string }>((resolve) => {
        execFile(process.execPath, ["--import", "tsx", "scripts/provision-admin.ts"], {
            env: { ...process.env, NODE_ENV: "test", ADMIN_EMAIL: email, ADMIN_PASSWORD: adminPassword },
        }, (error, stdout, stderr) => {
            resolve({ exitCode: error ? error.code ?? 1 : 0, stdout, stderr });
        });
    });
}

test("creates an admin from environment credentials and stores a bcrypt hash", async () => {
    const email = fixtureEmail();

    const result = await provision(` ${email.toUpperCase()} `, password);

    expect(result).toMatchObject({ exitCode: 0, stderr: "" });
    const admin = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(admin.role).toBe("ADMIN");
    await expect(compare(password, admin.passwordHash)).resolves.toBe(true);
    expect(result.stdout + result.stderr).not.toContain(password);
    expect(result.stdout + result.stderr).not.toContain(admin.passwordHash);
});

test("rerunning the command preserves the existing admin and password hash", async () => {
    const email = fixtureEmail();
    expect((await provision(email, password)).exitCode).toBe(0);
    const original = await prisma.user.findUniqueOrThrow({ where: { email } });

    const repeated = await provision(email, "DifferentAdminPassword!42");

    expect(repeated.exitCode).toBe(0);
    await expect(prisma.user.findUnique({ where: { email } })).resolves.toMatchObject({
        id: original.id, role: "ADMIN", passwordHash: original.passwordHash,
    });
});

test("concurrent provisioning creates only one admin for the same email", async () => {
    const email = fixtureEmail();

    const attempts = await Promise.all([provision(email, password), provision(email, password)]);

    expect(attempts.map(({ exitCode }) => exitCode)).toEqual([0, 0]);
    await expect(prisma.user.count({ where: { email, role: "ADMIN" } })).resolves.toBe(1);
});

test("refuses to promote or change an existing normal user", async () => {
    const email = fixtureEmail();
    const existing = await prisma.user.create({ data: { email, passwordHash: "test-fixture", role: "USER" } });

    const result = await provision(email, password);

    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toMatch(/normal user/i);
    await expect(prisma.user.findUnique({ where: { email } })).resolves.toMatchObject({
        id: existing.id, role: "USER", passwordHash: existing.passwordHash,
    });
});

test.each(["email", "password"])("rejects a missing admin %s", async (missing) => {
    const email = fixtureEmail();

    const result = await provision(missing === "email" ? "" : email, missing === "password" ? "" : password);

    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toMatch(/ADMIN_EMAIL and ADMIN_PASSWORD/);
    await expect(prisma.user.findUnique({ where: { email } })).resolves.toBeNull();
});

test("rejects an admin password shorter than eight characters", async () => {
    const email = fixtureEmail();

    const result = await provision(email, "Short!7");

    expect(result.exitCode).toBe(1);
    await expect(prisma.user.findUnique({ where: { email } })).resolves.toBeNull();
});
