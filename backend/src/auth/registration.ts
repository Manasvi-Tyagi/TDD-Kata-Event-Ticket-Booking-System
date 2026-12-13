import { hash } from "bcrypt";
import { getPrismaClient } from "../database/prisma";
import { bcryptRounds, parseNewCredentials, type Credentials } from "./credentials";

type Registration = Credentials & {
    name: string;
};

export function parseRegistration(body: unknown): Registration | undefined {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return;
    }

    const { name, email, password, role } = body as Record<string, unknown>;
    if (typeof name !== "string" || (role !== undefined && role !== "USER")) {
        return;
    }

    const trimmedName = name.trim();
    const credentials = parseNewCredentials(email, password);
    if (!trimmedName || trimmedName.includes("\u0000") || !credentials) {
        return;
    }

    return { name: trimmedName, ...credentials };
}

export async function registerUser({ name, email, password }: Registration) {
    const passwordHash = await hash(password, bcryptRounds);
    return getPrismaClient().user.create({
        data: { name, email, passwordHash, role: "USER" },
        select: { id: true, name: true, email: true, role: true },
    });
}
