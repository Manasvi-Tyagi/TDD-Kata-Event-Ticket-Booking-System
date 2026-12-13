import { Router, type RequestHandler } from "express";
import { requireAdmin, requireAuth } from "../auth/auth-middleware";
import { getPrismaClient } from "../database/prisma";
import { Prisma } from "../generated/prisma/client";
import { handleBodyError, parseJson } from "../http/json-body";
import { parseEventInput } from "./event-input";
import { eventSearchWhere } from "./event-search";

export const eventsRouter = Router();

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
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            res.status(409).json({ error: "Event code already exists" });
            return;
        }

        res.status(500).json({ error: "Event creation failed" });
    }
};

eventsRouter.post("/", requireAuth, requireAdmin, parseJson, createEvent, handleBodyError("Event creation"));

eventsRouter.get("/", requireAuth, async (_req, res) => {
    try {
        const events = await getPrismaClient().event.findMany({
            where: { eventDateTime: { gt: new Date() } },
            orderBy: { eventDateTime: "asc" },
        });
        res.json(events);
    } catch {
        res.status(500).json({ error: "Event listing failed" });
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
    } catch {
        res.status(500).json({ error: "Event search failed" });
    }
});
