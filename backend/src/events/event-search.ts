import { Prisma } from "../generated/prisma/client";
import { parseEventDate, requiredText } from "./event-input";

const searchFields = ["name", "venue", "category", "startDate", "endDate", "minPrice", "maxPrice"] as const;

function dateBound(value: string | undefined, time: string): Date | undefined {
    if (value === undefined) {
        return;
    }

    return parseEventDate(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T${time}Z` : value);
}

function priceBound(value: string | undefined): Prisma.Decimal | undefined {
    if (value !== undefined && /^\d+(?:\.\d+)?$/.test(value)) {
        return new Prisma.Decimal(value);
    }
}

function literalSubstring(value: string): Prisma.StringFilter<"Event"> {
    return { contains: value.replace(/[\\%_]/g, (character) => "\\" + character), mode: "insensitive" };
}

export function eventSearchWhere(query: Record<string, unknown>, now: Date): Prisma.EventWhereInput | undefined {
    const filters: Partial<Record<(typeof searchFields)[number], string>> = {};
    for (const field of searchFields) {
        if (query[field] === undefined) {
            continue;
        }

        const value = requiredText(query[field]);
        if (value === undefined) {
            return;
        }

        filters[field] = value;
    }

    const { name, venue, category, startDate, endDate, minPrice, maxPrice } = filters;
    const start = dateBound(startDate, "00:00:00.000");
    const end = dateBound(endDate, "23:59:59.999");
    const minimum = priceBound(minPrice);
    const maximum = priceBound(maxPrice);

    if ((startDate && !start) || (endDate && !end) || (start && end && start > end) ||
        (minPrice && !minimum) || (maxPrice && !maximum) || (minimum && maximum && minimum.gt(maximum))) {
        return;
    }

    const eventDateTime: Prisma.DateTimeFilter<"Event"> = { gt: now };
    if (start) eventDateTime.gte = start;
    if (end) eventDateTime.lte = end;

    const where: Prisma.EventWhereInput = { eventDateTime };
    if (name) where.name = literalSubstring(name);
    if (venue) where.venue = literalSubstring(venue);
    if (category) where.category = { equals: category, mode: "insensitive" };
    if (minimum || maximum) {
        where.ticketPrice = { ...(minimum && { gte: minimum }), ...(maximum && { lte: maximum }) };
    }

    return where;
}
