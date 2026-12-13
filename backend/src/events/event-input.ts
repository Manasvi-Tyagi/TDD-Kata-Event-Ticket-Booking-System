import { Prisma } from "../generated/prisma/client";

const maximumTicketPrice = new Prisma.Decimal("9999999999.99");
const maximumSeatCount = 2_147_483_647;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

export function requiredText(value: unknown): string | undefined {
    if (typeof value === "string" && !value.includes("\u0000")) {
        return value.trim() || undefined;
    }
}

export function parseEventDate(value: unknown): Date | undefined {
    if (typeof value !== "string" || !timestampPattern.test(value)) {
        return;
    }

    const timestamp = new Date(value);
    const calendarDate = value.slice(0, 10);
    const midnight = new Date(`${calendarDate}T00:00:00Z`);
    if (Number.isFinite(timestamp.getTime()) && Number.isFinite(midnight.getTime()) &&
        midnight.toISOString().slice(0, 10) === calendarDate) {
        return timestamp;
    }
}

export function parseEventInput(body: unknown): Prisma.EventCreateInput | undefined {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return;
    }

    const fields = body as Record<string, unknown>;
    const eventCode = requiredText(fields.eventCode);
    const name = requiredText(fields.name);
    const venue = requiredText(fields.venue);
    const category = requiredText(fields.category);
    const eventDateTime = parseEventDate(fields.eventDateTime);
    const { ticketPrice: price, availableSeats } = fields;
    if (!eventCode || !name || !venue || !category || !eventDateTime ||
        typeof price !== "number" || !Number.isFinite(price) || price < 0 ||
        typeof availableSeats !== "number" || !Number.isInteger(availableSeats) ||
        availableSeats < 0 || availableSeats > maximumSeatCount) {
        return;
    }

    const ticketPrice = new Prisma.Decimal(price);
    if (ticketPrice.decimalPlaces() > 2 || ticketPrice.greaterThan(maximumTicketPrice)) {
        return;
    }

    return { eventCode, name, venue, category, eventDateTime, ticketPrice, availableSeats };
}
