import { Router } from "express";
import { rejectAuthentication, requireAuth } from "../auth/auth-middleware";
import { getPrismaClient } from "../database/prisma";
import { isUuid } from "../database/uuid";
import { cancelBooking } from "./cancel-booking";

export const bookingsRouter = Router();

bookingsRouter.get("/me", requireAuth, async (req, res) => {
    if (!req.user) {
        rejectAuthentication(res);
        return;
    }

    try {
        const bookings = await getPrismaClient().booking.findMany({
            where: { userId: req.user.id },
            orderBy: { bookingDate: "desc" },
            select: {
                id: true,
                ticketCount: true,
                totalPrice: true,
                bookingDate: true,
                status: true,
                event: {
                    select: {
                        id: true,
                        eventCode: true,
                        name: true,
                        venue: true,
                        category: true,
                        eventDateTime: true,
                        ticketPrice: true,
                    },
                },
            },
        });
        res.json(bookings);
    } catch {
        res.status(500).json({ error: "Booking listing failed" });
    }
});

const cancellationErrors = {
    "booking-not-found": { status: 404, error: "Booking not found" },
    "not-owner": { status: 403, error: "Only the booking owner can cancel it" },
    "already-cancelled": { status: 409, error: "Booking is already cancelled" },
    "event-started": { status: 409, error: "Event has already started" },
};

bookingsRouter.post("/:id/cancel", requireAuth, async (req, res) => {
    if (!req.user) {
        rejectAuthentication(res);
        return;
    }
    if (!isUuid(req.params.id)) {
        res.status(400).json({ error: "Invalid booking ID" });
        return;
    }

    try {
        const result = await cancelBooking(req.params.id, req.user.id);
        if (result === "cancelled") {
            res.json({ status: "CANCELLED" });
            return;
        }

        const { status, error } = cancellationErrors[result];
        res.status(status).json({ error });
    } catch {
        res.status(500).json({ error: "Booking cancellation failed" });
    }
});
