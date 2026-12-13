import { Router } from "express";
import { rejectAuthentication, requireAuth } from "../auth/auth-middleware";
import { getPrismaClient } from "../database/prisma";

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
