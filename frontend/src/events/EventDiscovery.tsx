import { useEffect, useState } from 'react'
import { apiRequest } from '../api'
import BookingDialog from './BookingDialog'
import EventCard, { type EventSummary } from './EventCard'
import EventFilters from './EventFilters'
import { formatPrice } from './price'

type EventQuery = { query: string }
type Result =
  | { request: EventQuery; events: EventSummary[] }
  | { request: EventQuery; error: string }

export default function EventDiscovery({ token }: { token: string }) {
  const [request, setRequest] = useState<EventQuery>({ query: '' })
  const [result, setResult] = useState<Result>()
  const [categories, setCategories] = useState<string[]>([])
  const [selectedBooking, setSelectedBooking] = useState<{ event: EventSummary; trigger: HTMLButtonElement }>()
  const [confirmation, setConfirmation] = useState<{ ticketCount: number; totalPrice: string }>()
  const visibleResult = result?.request === request ? result : undefined
  const hasFilters = request.query !== ''

  function refreshEvents() {
    setRequest({ query: request.query })
  }

  useEffect(() => {
    const controller = new AbortController()
    const path: `/${string}` = request.query ? `/events/search?${request.query}` : '/events'

    async function loadEvents() {
      try {
        const events = await apiRequest<EventSummary[]>(path, { token, signal: controller.signal })
        if (controller.signal.aborted) return
        if (!request.query) {
          setCategories([...new Set(events.map((event) => event.category))].sort((a, b) => a.localeCompare(b)))
        }
        setResult({ request, events })
      } catch (error) {
        if (controller.signal.aborted) return
        setResult({ request, error: error instanceof Error ? error.message : 'Could not load events.' })
      }
    }

    void loadEvents()
    return () => controller.abort()
  }, [request, token])

  return (
    <div className="space-y-8">
      <section aria-labelledby="discovery-title" className="rounded-3xl bg-teal-950 px-4 pt-7 pb-4 text-white sm:px-7 sm:pt-9 sm:pb-7">
        <h2 id="discovery-title" className="mb-5 px-1 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">Events</h2>
        <EventFilters categories={categories} hasFilters={hasFilters} onSearch={(query) => setRequest({ query })} />
      </section>

      {confirmation && (
        <div role="status" className="rounded-2xl border border-teal-200 bg-teal-50 p-5 text-teal-950">
          <p className="font-semibold">Booking confirmed</p>
          <p className="mt-1 text-sm">
            {confirmation.ticketCount} {confirmation.ticketCount === 1 ? 'ticket' : 'tickets'} · Total{' '}
            <span className="font-semibold">{formatPrice(confirmation.totalPrice)}</span>
          </p>
        </div>
      )}
      <section aria-label="Event results" aria-busy={!visibleResult}>
        {!visibleResult ? (
          <p role="status" className="rounded-2xl border border-stone-200 bg-white p-6 text-stone-700">
            Loading {hasFilters ? 'search results' : 'upcoming events'}…
          </p>
        ) : 'error' in visibleResult ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
            <p role="alert" className="font-medium text-red-900">{visibleResult.error}</p>
            <button type="button" onClick={refreshEvents}
              className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-900 hover:bg-red-100">
              Try again
            </button>
          </div>
        ) : visibleResult.events.length === 0 ? (
          <div role="status" className="rounded-2xl border border-stone-200 bg-white p-6">
            <p className="font-semibold">{hasFilters ? 'No events match your filters.' : 'No upcoming events.'}</p>
            {hasFilters && <p className="mt-1 text-sm text-stone-700">Try a different search or clear the filters.</p>}
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleResult.events.map((event) => (
              <li key={event.id} className="min-w-0">
                <EventCard event={event} onBook={(trigger) => {
                  setConfirmation(undefined)
                  setSelectedBooking({ event, trigger })
                }} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {selectedBooking && (
        <BookingDialog event={selectedBooking.event} trigger={selectedBooking.trigger} token={token}
          onClose={() => setSelectedBooking(undefined)}
          onAvailabilityChanged={refreshEvents}
          onBooked={(booking) => {
            setSelectedBooking(undefined)
            setConfirmation(booking)
            refreshEvents()
          }} />
      )}
    </div>
  )
}
