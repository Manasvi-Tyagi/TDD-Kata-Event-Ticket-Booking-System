import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { getTestDatabaseUrl } from "./test-database-url";

let prisma: PrismaClient | undefined;

export function getPrismaClient(): PrismaClient {
    if (prisma) {
        return prisma;
    }

    const isTest = process.env.NODE_ENV === "test" || process.env.JEST_WORKER_ID !== undefined;
    const connectionString = isTest ? getTestDatabaseUrl() : process.env.DATABASE_URL;
    if (!connectionString) {
        throw new Error("DATABASE_URL is required to connect to PostgreSQL");
    }

    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
    return prisma;
}
