export function getTestDatabaseUrl(): string {
    const value = process.env.TEST_DATABASE_URL;
    if (!value) {
        throw new Error("TEST_DATABASE_URL is required for database tests");
    }

    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL");
    }

    if (
        !["postgresql:", "postgres:"].includes(url.protocol) ||
        url.username !== "ticket_booking_test" ||
        url.pathname !== "/ticket_booking_test" ||
        url.searchParams.has("user")
    ) {
        throw new Error("TEST_DATABASE_URL must use the ticket_booking_test database and user");
    }

    return value;
}
