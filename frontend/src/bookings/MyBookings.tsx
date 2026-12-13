import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../api'
import { formatEventTime, useHasStarted } from '../events/event-time'
import { formatPrice } from '../events/price'
import CancelBookingDialog from './CancelBookingDialog'

type Booking = {
  id: string
  ticketCount: number
  totalPrice: string
  bookingDate: string
  status: 'CONFIRMED' | 'CANCELLED'
  event: { name: string; venue: string; eventDateTime: string }
}

type History = { revision: number } & ({ bookings: Booking[] } | { error: string })

function BookingCard({ booking, onCancel }: {
  booking: Booking
  onCancel: (trigger: HTMLButtonElement) => void
}) {
  const { event } = booking
  const hasStarted = useHasStarted(event.eventDateTime)
  const confirmed = booking.status === 'CONFIRMED'

  return (
    <article className="flex h-full min-w-0 flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-serif text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{event.name}</h3>
        <p className={`rounded-full px-2.5 py-1 text-xs font-semibold ${confirmed ? 'bg-teal-50 text-teal-900' : 'bg-stone-100 text-stone-700'}`}>
          {confirmed ? 'Confirmed' : 'Cancelled'}
        </p>
      </div>
      <p className="text-sm text-stone-700 [overflow-wrap:anywhere]">{event.venue}</p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-stone-600">Event date</dt>
          <dd><time dateTime={event.eventDateTime}>{formatEventTime(event.eventDateTime)}</time></dd>
        </div>
        <div>
          <dt className="text-stone-600">Booking date</dt>
          <dd><time dateTime={booking.bookingDate}>{formatEventTime(booking.bookingDate)}</time></dd>
        </div>
        <div>
          <dt className="text-stone-600">Tickets</dt>
          <dd>{booking.ticketCount} {booking.ticketCount === 1 ? 'ticket' : 'tickets'}</dd>
        </div>
        <div>
          <dt className="text-stone-600">Original total</dt>
          <dd className="font-semibold">{formatPrice(booking.totalPrice)}</dd>
        </div>
      </dl>
      {confirmed && !hasStarted && (
        <div className="mt-auto border-t border-stone-200 pt-4">
          <button type="button" onClick={(event) => onCancel(event.currentTarget)}
            aria-label={`Cancel booking for ${booking.event.name}`}
            className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-900 hover:bg-red-50">
            Cancel booking
          </button>
        </div>
      )}
    </article>
  )
}

export default function MyBookings({ token }: { token: string }) {
  const [revision, setRevision] = useState(0)
  const [history, setHistory] = useState<History>()
  const [selection, setSelection] = useState<{ booking: Booking; trigger: HTMLButtonElement }>()
  const [cancelled, setCancelled] = useState(false)
  const noticeRef = useRef<HTMLParagraphElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const visibleHistory = history?.revision === revision ? history : undefined

  useEffect(() => {
    const controller = new AbortController()
    async function loadHistory() {
      try {
        const bookings = await apiRequest<Booking[]>('/bookings/me', { token, signal: controller.signal })
        if (!controller.signal.aborted) setHistory({ revision, bookings })
      } catch (error) {
        if (!controller.signal.aborted) {
          setHistory({ revision, error: error instanceof Error ? error.message : 'Booking listing failed' })
        }
      }
    }
    void loadHistory()
    return () => controller.abort()
  }, [revision, token])

  useEffect(() => {
    if (cancelled) noticeRef.current?.focus()
  }, [cancelled])

  useLayoutEffect(() => {
    if (revision > 0) titleRef.current?.focus()
  }, [revision])

  function refreshHistory() {
    setRevision((current) => current + 1)
  }

  return (
    <section aria-labelledby="my-bookings-title" className="space-y-6">
      <h2 ref={titleRef} tabIndex={-1} id="my-bookings-title" className="font-serif text-4xl font-semibold tracking-tight">
        My Bookings
      </h2>
      {cancelled && (
        <p ref={noticeRef} tabIndex={-1} role="status" className="rounded-2xl border border-teal-200 bg-teal-50 p-5 text-teal-950">
          Booking cancelled
        </p>
      )}
      {!visibleHistory ? (
        <p role="status" className="rounded-2xl border border-stone-200 bg-white p-6 text-stone-700">Loading bookings…</p>
      ) : 'error' in visibleHistory ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <p role="alert" className="font-medium text-red-900">{visibleHistory.error}</p>
          <button type="button" onClick={refreshHistory}
            className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-900 hover:bg-red-100">
            Try again
          </button>
        </div>
      ) : visibleHistory.bookings.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <p className="font-semibold">No bookings yet.</p>
          <Link to="/events" className="mt-2 inline-block text-sm font-semibold text-teal-800 underline underline-offset-4">Browse events</Link>
        </div>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {visibleHistory.bookings.map((booking) => (
            <li key={booking.id} className="min-w-0">
              <BookingCard booking={booking} onCancel={(trigger) => {
                setCancelled(false)
                setSelection({ booking, trigger })
              }} />
            </li>
          ))}
        </ul>
      )}
      {selection && (
        <CancelBookingDialog bookingId={selection.booking.id} eventName={selection.booking.event.name}
          eventDateTime={selection.booking.event.eventDateTime} trigger={selection.trigger} token={token}
          onClose={(refresh) => {
            setSelection(undefined)
            if (refresh) refreshHistory()
          }}
          onCancelled={() => {
            setSelection(undefined)
            setCancelled(true)
            refreshHistory()
          }} />
      )}
    </section>
  )
}
