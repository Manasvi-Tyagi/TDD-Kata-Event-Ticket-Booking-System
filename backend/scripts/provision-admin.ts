import { hash } from "bcrypt";
import { bcryptRounds, parseNewCredentials } from "../src/auth/credentials";
import { getPrismaClient } from "../src/database/prisma";
import { Prisma } from "../src/generated/prisma/client";

async function provisionAdmin(): Promise<void> {
    const credentials = parseNewCredentials(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
    if (!credentials) {
        console.error("ADMIN_EMAIL and ADMIN_PASSWORD must contain a valid email and a password of at least 8 characters.");
        process.exitCode = 1;
        return;
    }

    const { email, password } = credentials;
    const prisma = getPrismaClient();
    try {
        const passwordHash = await hash(password, bcryptRounds);
        await prisma.user.create({
            data: { email, passwordHash, role: "ADMIN" },
            select: { id: true },
        });
        console.log("Admin account created.");
    } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
            throw error;
        }

        const existing = await prisma.user.findUniqueOrThrow({ where: { email }, select: { role: true } });
        if (existing.role !== "ADMIN") {
            console.error("This email already belongs to a normal user. Use a different email for the admin account.");
            process.exitCode = 1;
            return;
        }

        console.log("Admin account already exists. No changes made.");
    } finally {
        await prisma.$disconnect();
    }
}

provisionAdmin().catch(() => {
    console.error("Admin provisioning failed. Check the database connection and migrations.");
    process.exitCode = 1;
});
