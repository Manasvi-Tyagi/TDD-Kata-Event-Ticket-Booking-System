import type { Response } from "express";
import { Prisma } from "../generated/prisma/client";

export function sendServerError(res: Response, operation: string, error: unknown): void {
    const code = error instanceof Prisma.PrismaClientKnownRequestError && /^P\d{4}$/.test(error.code)
        ? error.code
        : "INTERNAL_ERROR";
    console.error({ operation, code });
    res.status(500).json({ error: operation });
}
