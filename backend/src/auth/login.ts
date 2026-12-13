import { randomBytes } from "node:crypto";
import { compare, hash } from "bcrypt";
import { sign } from "jsonwebtoken";
import { getPrismaClient } from "../database/prisma";
import { bcryptRounds, type Credentials } from "./credentials";

const tokenLifetimeSeconds = 60 * 60;
const minimumSigningKeyBytes = 32;
let dummyHash: Promise<string> | undefined;

export async function login({ email, password }: Credentials): Promise<string | undefined> {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret.trim(), "utf8") < minimumSigningKeyBytes) {
        throw new Error("JWT_SECRET must be configured with at least 32 bytes");
    }

    // Do comparable bcrypt work even when the account does not exist.
    const fallbackHash = await (dummyHash ??= hash(randomBytes(32).toString("hex"), bcryptRounds));
    const user = await getPrismaClient().user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true },
    });
    const matches = await compare(password, user?.passwordHash ?? fallbackHash);
    if (!user || !matches) {
        return;
    }

    return sign({}, secret, {
        algorithm: "HS256",
        subject: user.id,
        expiresIn: tokenLifetimeSeconds,
    });
}
