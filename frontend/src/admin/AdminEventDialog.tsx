import { useRef, useState, type SubmitEvent } from 'react'
import { apiRequest } from '../api'
import type { EventSummary } from '../events/EventCard'
import ModalDialog from '../ModalDialog'

export type ManagedEvent = EventSummary & { eventCode: string }
export type AdminAction =
  | { kind: 'create'; trigger: HTMLButtonElement }
  | { kind: 'edit' | 'delete' | 'seats'; event: ManagedEvent; trigger: HTMLButtonElement }

const titles = { create: 'Create event', edit: 'Edit event', delete: 'Delete event', seats: 'Add seats' }
const messages = { create: 'Event created', edit: 'Event updated', delete: 'Event deleted', seats: 'Seats added' }
const fieldStyle = 'mt-1 block w-full rounded-lg border border-stone-300 px-3 py-2.5 font-normal focus-visible:outline-2 focus-visible:outline-teal-700'
const maxSeats = 2_147_483_647

export default function AdminEventDialog({ token, action, onClose, onSave }: {
  token: string
  action: AdminAction
  onClose: () => void
  onSave: (message: string) => void
}) {
  const { kind, trigger } = action
  const existing = 'event' in action ? action.event : undefined
  const editingDetails = kind === 'edit' || kind === 'create'
  const title = titles[kind]
  const initialFocus = useRef<HTMLInputElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const submitting = useRef(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function dismiss() {
    if (!submitting.current) onClose()
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const data = new FormData(event.currentTarget)
    const path = existing ? `/events/${existing.id}` as const : '/events'
    try {
      submitting.current = true
      setPending(true)
      setError('')
      switch (kind) {
        case 'delete':
          await apiRequest<void>(path, { method: 'DELETE', token })
          break
        case 'seats':
          await apiRequest(`${path}/add-seats`, { method: 'POST', token, body: { seats: Number(data.get('seats')) } })
          break
        default: {
          const fields = {
            eventCode: String(data.get('eventCode')).trim(),
            name: String(data.get('name')).trim(),
            venue: String(data.get('venue')).trim(),
            category: String(data.get('category')).trim(),
          }
          const date = new Date(`${data.get('eventDateTime')}Z`)
          if (Object.values(fields).some((text) => !text || text.includes('\u0000')) || !Number.isFinite(date.getTime())) {
            setError('Enter an event code, name, venue, category and valid date.')
            return
          }
          const body = { ...fields, eventDateTime: date.toISOString(), ticketPrice: Number(data.get('ticketPrice')) }
          await apiRequest(path, {
            method: kind === 'edit' ? 'PUT' : 'POST',
            token,
            body: kind === 'create' ? { ...body, availableSeats: Number(data.get('availableSeats')) } : body,
          })
        }
      }
      onSave(messages[kind])
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the event.')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <ModalDialog trigger={trigger} titleId="admin-event-title" initialFocus={kind === 'delete' ? closeButton : initialFocus} onDismiss={dismiss}>
      <h3 id="admin-event-title" className="font-serif text-2xl font-semibold">{title}</h3>
      {!editingDetails && <p className="mt-2 text-sm text-stone-700 [overflow-wrap:anywhere]">
        {kind === 'delete' ? <>Delete <strong>{existing?.name}</strong> permanently?</> : <>Add availability for <strong>{existing?.name}</strong>.</>}
      </p>}
      <form onSubmit={submit} aria-busy={pending} className="mt-4">
        <fieldset disabled={pending} className="grid min-w-0 gap-3">
          {editingDetails && <>
            <label className="text-sm font-semibold">
              Event name<input ref={initialFocus} name="name" required defaultValue={existing?.name} className={fieldStyle} />
            </label>
            <label className="text-sm font-semibold">
              Event code<input name="eventCode" required defaultValue={existing?.eventCode} className={fieldStyle} />
            </label>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold">
                Venue<input name="venue" required defaultValue={existing?.venue} className={fieldStyle} />
              </label>
              <label className="text-sm font-semibold">
                Category<input name="category" required defaultValue={existing?.category} className={fieldStyle} />
              </label>
            </div>
            <label className="text-sm font-semibold">
              Date and time (UTC)
              <input name="eventDateTime" type="datetime-local" step="0.001" required
                defaultValue={existing?.eventDateTime.replace(/Z$/, '')} className={fieldStyle} />
            </label>
            <label className="text-sm font-semibold">
              Ticket price<input name="ticketPrice" type="number" min="0" max="9999999999.99" step="0.01"
                required defaultValue={existing?.ticketPrice} className={fieldStyle} />
            </label>
            {kind === 'create' && <label className="text-sm font-semibold">
              Available seats<input name="availableSeats" type="number" min="0" max={maxSeats} step="1"
                required className={fieldStyle} />
            </label>}
          </>}
          {kind === 'seats' && <label className="text-sm font-semibold">
            Seats to add<input ref={initialFocus} name="seats" type="number" min="1" max={maxSeats} step="1"
              required className={fieldStyle} />
          </label>}
        </fieldset>
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button ref={closeButton} type="button" disabled={pending} onClick={dismiss}
            className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold hover:bg-stone-100 disabled:opacity-60">Close</button>
          <button type="submit" disabled={pending}
            className={`rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 ${kind === 'delete' ? 'bg-red-800 hover:bg-red-900' : 'bg-teal-800 hover:bg-teal-900'}`}>
            {pending ? 'Saving…' : kind === 'edit' ? 'Save changes' : title}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
