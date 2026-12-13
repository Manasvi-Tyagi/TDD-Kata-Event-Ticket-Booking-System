export const bcryptRounds = 12;
const minimumNewPasswordLength = 8;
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

/** Login accepts any existing password; new accounts must meet the minimum length. */
export function parseNewCredentials(email: unknown, password: unknown): Credentials | undefined {
    const credentials = parseCredentials(email, password);
    if (credentials && credentials.password.length >= minimumNewPasswordLength) {
        return credentials;
    }
}
