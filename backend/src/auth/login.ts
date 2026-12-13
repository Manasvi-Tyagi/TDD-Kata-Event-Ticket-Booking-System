import { randomBytes } from "node:crypto";
import { compare, hash } from "bcrypt";
import { sign } from "jsonwebtoken";
import { getPrismaClient } from "../database/prisma";
import { bcryptRounds, type Credentials } from "./credentials";
import { getJwtSecret, jwtAlgorithm } from "./jwt";

const tokenLifetimeSeconds = 60 * 60;
let dummyHash: Promise<string> | undefined;

export async function login({ email, password }: Credentials): Promise<string | undefined> {
    const secret = getJwtSecret();

    // Do comparable bcrypt work even when the account does not exist.
    const fallbackHash = await (dummyHash ??= hash(randomBytes(32).toString("hex"), bcryptRounds));
    const user = await getPrismaClient().user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true, role: true },
    });
    const matches = await compare(password, user?.passwordHash ?? fallbackHash);
    if (!user || !matches) {
        return;
    }

    return sign({ role: user.role }, secret, {
        algorithm: jwtAlgorithm,
        subject: user.id,
        expiresIn: tokenLifetimeSeconds,
    });
}
