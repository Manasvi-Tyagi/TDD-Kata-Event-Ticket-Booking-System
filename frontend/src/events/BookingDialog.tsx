import { useLayoutEffect, useRef, useState, type SubmitEvent } from 'react'
import { ApiError, apiRequest } from '../api'
import type { EventSummary } from './EventCard'
import { estimatePrice, formatPrice } from './price'

type BookingReceipt = {
  ticketCount: number
  totalPrice: string
}

type BookingDialogProps = {
  event: EventSummary
  trigger: HTMLButtonElement
  token: string
  onClose: () => void
  onAvailabilityChanged: () => void
  onBooked: (booking: BookingReceipt) => void
}

export default function BookingDialog({ event, trigger, token, onClose, onAvailabilityChanged, onBooked }: BookingDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const quantityRef = useRef<HTMLInputElement>(null)
  const submitting = useRef(false)
  const [quantity, setQuantity] = useState('1')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [availabilityChanged, setAvailabilityChanged] = useState(false)
  const tickets = Number(quantity)
  const validQuantity = Number.isInteger(tickets) && tickets >= 1 && tickets <= event.availableSeats

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    quantityRef.current?.focus()

    return () => {
      if (dialog.open) dialog.close()
      if (trigger.isConnected) trigger.focus()
    }
  }, [trigger])

  function dismiss() {
    if (!submitting.current) onClose()
  }

  async function submit(formEvent: SubmitEvent<HTMLFormElement>) {
    formEvent.preventDefault()
    if (submitting.current || !validQuantity || availabilityChanged) return
    if (Date.parse(event.eventDateTime) <= Date.now()) {
      setError('Event has already started')
      setAvailabilityChanged(true)
      onAvailabilityChanged()
      return
    }

    submitting.current = true
    setPending(true)
    setError('')
    try {
      const booking = await apiRequest<BookingReceipt>(`/events/${event.id}/book`, {
        method: 'POST', token, body: { tickets },
      })
      onBooked(booking)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Booking failed')
      if (failure instanceof ApiError && (failure.status === 409 || failure.status === 404)) {
        setAvailabilityChanged(true)
        onAvailabilityChanged()
      }
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby="booking-title" className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-5 text-stone-900 shadow-xl backdrop:bg-stone-950/60 sm:p-7"
      onCancel={(cancelEvent) => { cancelEvent.preventDefault(); dismiss() }}
      onKeyDown={(keyEvent) => {
        if (keyEvent.key === 'Escape') {
          keyEvent.preventDefault()
          dismiss()
        }
      }}>
      <h3 id="booking-title" className="font-serif text-2xl font-semibold [overflow-wrap:anywhere]">Book tickets</h3>
      <p className="mt-1 font-medium [overflow-wrap:anywhere]">{event.name}</p>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-y border-stone-200 py-3 text-sm text-stone-700">
        <p>{formatPrice(event.ticketPrice)} per ticket</p>{' '}
        <p>{event.availableSeats} {event.availableSeats === 1 ? 'seat' : 'seats'} available</p>
      </div>

      <form onSubmit={submit} aria-busy={pending} className="mt-4">
        <label htmlFor="ticket-quantity" className="block text-sm font-semibold">Ticket quantity</label>
        <input ref={quantityRef} id="ticket-quantity" name="tickets" type="number" min={1} max={event.availableSeats}
          step={1} required value={quantity} disabled={pending || availabilityChanged}
          aria-invalid={!validQuantity} aria-describedby={!validQuantity ? 'ticket-quantity-error' : undefined}
          onChange={(changeEvent) => setQuantity(changeEvent.target.value)}
          className="mt-1.5 w-28 rounded-lg border border-stone-300 px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-teal-700 aria-invalid:border-red-700" />
        {!validQuantity && (
          <p id="ticket-quantity-error" className="mt-2 text-sm text-red-800">
            Enter a whole number from 1 to {event.availableSeats}.
          </p>
        )}
        <p className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-teal-50 px-3 py-2.5 text-sm text-teal-950">
          Estimated total
          <output className="font-semibold">{validQuantity ? estimatePrice(event.ticketPrice, tickets) : '—'}</output>
        </p>
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={dismiss} disabled={pending}
            className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold hover:bg-stone-100 disabled:opacity-60">
            Close
          </button>
          <button type="submit" disabled={!validQuantity || pending || availabilityChanged}
            className="rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-60">
            {pending ? 'Booking…' : 'Confirm booking'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
