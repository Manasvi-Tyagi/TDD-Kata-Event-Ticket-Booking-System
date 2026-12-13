import { getPrismaClient } from "../database/prisma";

type CancellationResult = "cancelled" | "booking-not-found" | "not-owner" | "already-cancelled" | "event-started";

class EventStartedError extends Error {}

export async function cancelBooking(bookingId: string, userId: string): Promise<CancellationResult> {
    try {
        return await getPrismaClient().$transaction<CancellationResult>(async (tx) => {
            const booking = await tx.booking.findUnique({
                where: { id: bookingId },
                select: { userId: true, eventId: true },
            });
            if (!booking) {
                return "booking-not-found";
            }
            if (booking.userId !== userId) {
                return "not-owner";
            }

            // Lock the event before writing the booking so a reschedule can't race the seat update.
            const [event] = await tx.$queryRaw<{ id: string }[]>`
                SELECT "id" FROM "Event" WHERE "id" = ${booking.eventId}::uuid FOR UPDATE
            `;
            if (!event) {
                return "booking-not-found";
            }

            const [cancelled] = await tx.booking.updateManyAndReturn({
                where: { id: bookingId, userId, eventId: event.id, status: "CONFIRMED" },
                data: { status: "CANCELLED" },
                select: { ticketCount: true },
            });
            if (!cancelled) {
                return "already-cancelled";
            }

            const restored = await tx.$executeRaw`
                UPDATE "Event"
                SET "availableSeats" = "availableSeats" + ${cancelled.ticketCount}::integer
                WHERE "id" = ${event.id}::uuid AND "eventDateTime" > statement_timestamp()
            `;
            if (restored === 0) {
                throw new EventStartedError();
            }

            return "cancelled";
        }, { isolationLevel: "ReadCommitted" });
    } catch (error) {
        if (error instanceof EventStartedError) {
            return "event-started";
        }
        throw error;
    }
}
