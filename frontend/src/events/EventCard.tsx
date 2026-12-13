import { CalendarDays, MapPin, Ticket } from 'lucide-react'
import { formatEventTime, useHasStarted } from './event-time'
import { formatPrice } from './price'

export type EventSummary = {
  id: string
  name: string
  venue: string
  category: string
  eventDateTime: string
  ticketPrice: string
  availableSeats: number
}

export default function EventCard({ event, onBook }: { event: EventSummary; onBook: (trigger: HTMLButtonElement) => void }) {
  const hasStarted = useHasStarted(event.eventDateTime)
  const canBook = event.availableSeats > 0 && !hasStarted

  return (
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex flex-1 flex-col gap-4 p-5">
        <p className="w-fit max-w-full rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-900 [overflow-wrap:anywhere]">
          {event.category}
        </p>
        <h3 className="font-serif text-2xl font-semibold leading-tight tracking-tight text-stone-950 [overflow-wrap:anywhere]">
          {event.name}
        </h3>
        <div className="space-y-2.5 text-sm text-stone-700">
          <p className="flex items-start gap-2">
            <MapPin aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-teal-800" />
            <span className="[overflow-wrap:anywhere]">{event.venue}</span>
          </p>
          <p className="flex items-start gap-2">
            <CalendarDays aria-hidden="true" size={17} className="mt-0.5 shrink-0 text-teal-800" />
            <time dateTime={event.eventDateTime}>{formatEventTime(event.eventDateTime)}</time>
          </p>
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
        <p className="text-sm text-stone-700">
          <span className="mr-1.5 font-semibold text-stone-950">{formatPrice(event.ticketPrice)}</span>
          per ticket
        </p>
        <p className="flex items-center gap-1.5 text-sm font-medium text-stone-700">
          <Ticket aria-hidden="true" size={16} className="shrink-0" />
          {event.availableSeats} {event.availableSeats === 1 ? 'seat' : 'seats'} available
        </p>
      </footer>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 px-5 py-3">
        <button type="button" disabled={!canBook} onClick={(click) => onBook(click.currentTarget)} aria-label={`Book tickets for ${event.name}`}
          className="rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-700">
          Book
        </button>
        {!canBook && <p className="text-sm text-stone-700">{hasStarted ? 'Event started' : 'Sold out'}</p>}
      </div>
    </article>
  )
}
