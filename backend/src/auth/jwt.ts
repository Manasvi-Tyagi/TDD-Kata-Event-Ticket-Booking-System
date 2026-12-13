export const jwtAlgorithm = "HS256";

export function getJwtSecret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret.trim(), "utf8") < 32) {
        throw new Error("JWT_SECRET must be configured with at least 32 bytes");
    }

    return secret;
}
