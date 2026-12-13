import { useRef, useState } from 'react'
import { ApiError, apiRequest } from '../api'
import ModalDialog from '../ModalDialog'

type CancelBookingDialogProps = {
  bookingId: string
  eventName: string
  eventDateTime: string
  trigger: HTMLButtonElement
  token: string
  onClose: (refresh: boolean) => void
  onCancelled: () => void
}

export default function CancelBookingDialog({
  bookingId, eventName, eventDateTime, trigger, token, onClose, onCancelled,
}: CancelBookingDialogProps) {
  const keepButton = useRef<HTMLButtonElement>(null)
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [needsRefresh, setNeedsRefresh] = useState(false)

  function dismiss() {
    if (!submitting.current) onClose(needsRefresh)
  }

  async function cancel() {
    if (submitting.current || needsRefresh) return
    if (Date.parse(eventDateTime) <= Date.now()) {
      setError('Event has already started')
      setNeedsRefresh(true)
      return
    }

    submitting.current = true
    setPending(true)
    setError('')
    try {
      await apiRequest(`/bookings/${bookingId}/cancel`, { method: 'POST', token })
      onCancelled()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Booking cancellation failed')
      if (failure instanceof ApiError && (failure.status === 403 || failure.status === 404 || failure.status === 409)) {
        setNeedsRefresh(true)
      }
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <ModalDialog trigger={trigger} titleId="cancellation-title" initialFocus={keepButton} onDismiss={dismiss}>
      <h3 id="cancellation-title" className="font-serif text-2xl font-semibold">Cancel booking?</h3>
      <p className="mt-2 text-sm text-stone-700 [overflow-wrap:anywhere]">
        Your tickets for <strong>{eventName}</strong> will be released.
      </p>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
      <div aria-busy={pending} className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" ref={keepButton} onClick={dismiss} disabled={pending}
          className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold hover:bg-stone-100 disabled:opacity-60">
          {needsRefresh ? 'Close' : 'Keep booking'}
        </button>
        <button type="button" onClick={() => { void cancel() }} disabled={pending || needsRefresh}
          className="rounded-lg bg-red-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-60">
          {pending ? 'Cancelling…' : 'Confirm cancellation'}
        </button>
      </div>
    </ModalDialog>
  )
}
