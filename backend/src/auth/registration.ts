import { hash } from "bcrypt";
import { getPrismaClient } from "../database/prisma";

const bcryptRounds = 12;
const bcryptPasswordByteLimit = 72;
const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

type Registration = {
    name: string;
    email: string;
    password: string;
};

export function parseRegistration(body: unknown): Registration | undefined {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return;
    }

    const { name, email, password, role } = body as Record<string, unknown>;
    if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
        return;
    }

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    if (
        !trimmedName ||
        normalizedEmail.length > 254 ||
        !emailPattern.test(normalizedEmail) ||
        !password.trim() ||
        Buffer.byteLength(password, "utf8") > bcryptPasswordByteLimit ||
        (role !== undefined && role !== "USER")
    ) {
        return;
    }

    return { name: trimmedName, email: normalizedEmail, password };
}

export async function registerUser({ name, email, password }: Registration) {
    const passwordHash = await hash(password, bcryptRounds);
    return getPrismaClient().user.create({
        data: { name, email, passwordHash, role: "USER" },
        select: { id: true, name: true, email: true, role: true },
    });
}
