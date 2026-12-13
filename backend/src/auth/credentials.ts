export const bcryptRounds = 12;
const bcryptPasswordByteLimit = 72;
const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

export type Credentials = {
    email: string;
    password: string;
};

export function parseCredentials(email: unknown, password: unknown): Credentials | undefined {
    if (typeof email !== "string" || typeof password !== "string") {
        return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (
        normalizedEmail.length > 254 ||
        !emailPattern.test(normalizedEmail) ||
        !password.trim() ||
        Buffer.byteLength(password, "utf8") > bcryptPasswordByteLimit
    ) {
        return;
    }

    return { email: normalizedEmail, password };
}
