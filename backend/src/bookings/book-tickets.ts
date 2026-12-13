import { getPrismaClient } from "../database/prisma";
import type { Booking, Event } from "../generated/prisma/client";

type BookingResult =
    | { kind: "confirmed"; booking: Booking }
    | { kind: "event-not-found" | "insufficient-seats" | "event-started" };

type ReservedEvent = Pick<Booking, "totalPrice" | "bookingDate">;

export async function bookTickets(eventId: string, userId: string, tickets: number): Promise<BookingResult> {
    return getPrismaClient().$transaction<BookingResult>(async (tx) => {
        const [event] = await tx.$queryRaw<Pick<Event, "availableSeats">[]>`
            SELECT "availableSeats"
            FROM "Event"
            WHERE "id" = ${eventId}::uuid
            FOR UPDATE
        `;
        if (!event) {
            return { kind: "event-not-found" };
        }
        if (event.availableSeats < tickets) {
            return { kind: "insufficient-seats" };
        }

        // This statement's clock starts after the event row lock is acquired.
        const [reservation] = await tx.$queryRaw<ReservedEvent[]>`
            UPDATE "Event"
            SET "availableSeats" = "availableSeats" - ${tickets}::integer
            WHERE "id" = ${eventId}::uuid AND "eventDateTime" > statement_timestamp()
            RETURNING "ticketPrice" * ${tickets}::numeric AS "totalPrice", statement_timestamp() AS "bookingDate"
        `;
        if (!reservation) {
            return { kind: "event-started" };
        }

        const booking = await tx.booking.create({
            data: {
                eventId,
                userId,
                ticketCount: tickets,
                totalPrice: reservation.totalPrice,
                bookingDate: reservation.bookingDate,
                status: "CONFIRMED",
            },
        });
        return { kind: "confirmed", booking };
    }, { isolationLevel: "ReadCommitted" });
}
