import { Router, type RequestHandler, type Response } from "express";
import { rejectAuthentication, requireAdmin, requireAuth } from "../auth/auth-middleware";
import { bookTickets } from "../bookings/book-tickets";
import { getPrismaClient } from "../database/prisma";
import { isUuid } from "../database/uuid";
import { Prisma } from "../generated/prisma/client";
import { handleBodyError, parseJson } from "../http/json-body";
import { sendServerError } from "../http/server-error";
import { maximumSeatCount, parseEventInput, parseEventUpdate, parseSeatAddition } from "./event-input";
import { eventSearchWhere } from "./event-search";

export const eventsRouter = Router();
const adminOnly = [requireAuth, requireAdmin];
const eventNotFound = { error: "Event not found" };
type EventParams = { id: string };

const writeErrors: Partial<Record<string, { status: number; body: { error: string } }>> = {
    P2002: { status: 409, body: { error: "Event code already exists" } },
    P2003: { status: 409, body: { error: "Event has existing bookings" } },
    P2025: { status: 404, body: eventNotFound },
};

function sendWriteError(res: Response, error: unknown, fallback: string): void {
    const known = error instanceof Prisma.PrismaClientKnownRequestError ? writeErrors[error.code] : undefined;
    if (known) {
        res.status(known.status).json(known.body);
        return;
    }

    sendServerError(res, fallback, error);
}

const requireEventId: RequestHandler = (req, res, next) => {
    if (!isUuid(req.params.id)) {
        res.status(400).json({ error: "Invalid event ID" });
        return;
    }

    next();
};

const createEvent: RequestHandler = async (req, res) => {
    const data = parseEventInput(req.body);
    if (!data) {
        res.status(400).json({ error: "Invalid event details" });
        return;
    }

    try {
        const event = await getPrismaClient().event.create({ data });
        res.status(201).json(event);
    } catch (error) {
        sendWriteError(res, error, "Event creation failed");
    }
};

eventsRouter.post("/", ...adminOnly, parseJson, createEvent, handleBodyError("Event creation"));

eventsRouter.get("/", requireAuth, async (_req, res) => {
    try {
        const events = await getPrismaClient().event.findMany({
            where: { eventDateTime: { gt: new Date() } },
            orderBy: { eventDateTime: "asc" },
        });
        res.json(events);
    } catch (error) {
        sendServerError(res, "Event listing failed", error);
    }
});

eventsRouter.get("/search", requireAuth, async (req, res) => {
    const where = eventSearchWhere(req.query, new Date());
    if (!where) {
        res.status(400).json({ error: "Invalid event search filters" });
        return;
    }

    try {
        const events = await getPrismaClient().event.findMany({ where, orderBy: { eventDateTime: "asc" } });
        res.json(events);
    } catch (error) {
        sendServerError(res, "Event search failed", error);
    }
});

eventsRouter.get("/admin", ...adminOnly, async (_req, res) => {
    try {
        res.json(await getPrismaClient().event.findMany({
            orderBy: [{ eventDateTime: "asc" }, { id: "asc" }],
        }));
    } catch (error) {
        sendServerError(res, "Event listing failed", error);
    }
});

const updateEvent: RequestHandler<EventParams> = async (req, res) => {
    const data = parseEventUpdate(req.body);
    if (!data) {
        res.status(400).json({ error: "Invalid event details" });
        return;
    }

    try {
        const event = await getPrismaClient().event.update({ where: { id: req.params.id }, data });
        res.json(event);
    } catch (error) {
        sendWriteError(res, error, "Event update failed");
    }
};

const deleteEvent: RequestHandler<EventParams> = async (req, res) => {
    try {
        await getPrismaClient().event.delete({ where: { id: req.params.id } });
        res.status(204).end();
    } catch (error) {
        sendWriteError(res, error, "Event deletion failed");
    }
};

const addSeats: RequestHandler<EventParams> = async (req, res) => {
    const seats = parseSeatAddition(req.body);
    if (seats === undefined) {
        res.status(400).json({ error: "Seats must be a positive whole number" });
        return;
    }

    try {
        const id = req.params.id;
        const event = await getPrismaClient().$transaction(async (tx) => {
            // Booking and cancellation take the same event lock before changing confirmed inventory.
            const [current] = await tx.$queryRaw<{ availableSeats: number }[]>`
                SELECT "availableSeats" FROM "Event" WHERE "id" = ${id}::uuid FOR UPDATE
            `;
            if (!current) return undefined;

            const { _sum } = await tx.booking.aggregate({
                where: { eventId: id, status: "CONFIRMED" },
                _sum: { ticketCount: true },
            });
            if (current.availableSeats + (_sum.ticketCount ?? 0) + seats > maximumSeatCount) return null;

            return tx.event.update({ where: { id }, data: { availableSeats: { increment: seats } } });
        }, { isolationLevel: "ReadCommitted" });
        if (event === undefined) {
            res.status(404).json(eventNotFound);
        } else if (event === null) {
            res.status(400).json({ error: "Seat total would exceed the supported limit" });
        } else {
            res.json(event);
        }
    } catch (error) {
        sendWriteError(res, error, "Adding seats failed");
    }
};

eventsRouter.put("/:id", ...adminOnly, requireEventId, parseJson, updateEvent, handleBodyError("Event update"));
eventsRouter.delete("/:id", ...adminOnly, requireEventId, deleteEvent);
eventsRouter.post("/:id/add-seats", ...adminOnly, requireEventId, parseJson, addSeats, handleBodyError("Adding seats"));

const bookingErrors = {
    "event-not-found": { status: 404, body: eventNotFound },
    "insufficient-seats": { status: 409, body: { error: "Not enough seats available" } },
    "event-started": { status: 409, body: { error: "Event has already started" } },
};

const createBooking: RequestHandler<EventParams> = async (req, res) => {
    if (!req.user) {
        rejectAuthentication(res);
        return;
    }

    const tickets: unknown = req.body?.tickets;
    if (typeof tickets !== "number" || !Number.isInteger(tickets) || tickets < 1 || tickets > maximumSeatCount) {
        res.status(400).json({ error: "Tickets must be a positive whole number within the supported range" });
        return;
    }

    try {
        const result = await bookTickets(req.params.id, req.user.id, tickets);
        if (result.kind === "confirmed") {
            res.status(201).json(result.booking);
            return;
        }

        const { status, body } = bookingErrors[result.kind];
        res.status(status).json(body);
    } catch (error) {
        sendServerError(res, "Booking failed", error);
    }
};

eventsRouter.post("/:id/book", requireAuth, requireEventId, parseJson, createBooking, handleBodyError("Booking"));
