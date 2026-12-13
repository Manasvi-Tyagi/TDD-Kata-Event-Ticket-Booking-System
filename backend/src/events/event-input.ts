import { Prisma } from "../generated/prisma/client";

const maximumTicketPrice = new Prisma.Decimal("9999999999.99");
export const maximumSeatCount = 2_147_483_647;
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

function isInputObject(body: unknown): body is Record<string, unknown> {
    return typeof body === "object" && body !== null && !Array.isArray(body);
}

function isSeatCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maximumSeatCount;
}

function parseEventDetails(fields: Record<string, unknown>) {
    const eventCode = requiredText(fields.eventCode);
    const name = requiredText(fields.name);
    const venue = requiredText(fields.venue);
    const category = requiredText(fields.category);
    const eventDateTime = parseEventDate(fields.eventDateTime);
    const price = fields.ticketPrice;
    if (!eventCode || !name || !venue || !category || !eventDateTime ||
        typeof price !== "number" || !Number.isFinite(price) || price < 0) {
        return;
    }

    const ticketPrice = new Prisma.Decimal(price);
    if (ticketPrice.decimalPlaces() > 2 || ticketPrice.greaterThan(maximumTicketPrice)) {
        return;
    }

    return { eventCode, name, venue, category, eventDateTime, ticketPrice };
}

export function parseEventInput(body: unknown): Prisma.EventCreateInput | undefined {
    if (!isInputObject(body) || !isSeatCount(body.availableSeats)) {
        return;
    }

    const details = parseEventDetails(body);
    if (details) {
        return { ...details, availableSeats: body.availableSeats };
    }
}

export function parseEventUpdate(body: unknown): Prisma.EventUpdateInput | undefined {
    if (isInputObject(body) && !Object.hasOwn(body, "availableSeats")) {
        return parseEventDetails(body);
    }
}

export function parseSeatAddition(body: unknown): number | undefined {
    if (isInputObject(body) && isSeatCount(body.seats) && body.seats > 0) {
        return body.seats;
    }
}
