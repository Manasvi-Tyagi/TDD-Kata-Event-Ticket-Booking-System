import { useEffect, useState } from 'react'
import { apiRequest } from '../api'
import { formatEventTime } from '../events/event-time'
import { formatPrice } from '../events/price'
import AdminEventDialog, { type AdminAction, type ManagedEvent } from './AdminEventDialog'

type EventList = { revision: number } & ({ events: ManagedEvent[] } | { error: string })
const columns = ['Event', 'Code', 'Venue', 'Category', 'Date', 'Price', 'Seats', 'Actions']
const actionStyle = 'rounded-md border border-stone-200 bg-white px-2.5 py-2 text-xs font-semibold hover:bg-teal-50'

export default function AdminEvents({ token }: { token: string }) {
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<EventList>()
  const [action, setAction] = useState<AdminAction>()
  const [message, setMessage] = useState('')
  const list = result?.revision === revision ? result : undefined

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const events = await apiRequest<ManagedEvent[]>('/events/admin', { token, signal: controller.signal })
        if (!controller.signal.aborted) setResult({ revision, events })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ revision, error: error instanceof Error ? error.message : 'Event listing failed' })
      }
    }
    void load()
    return () => controller.abort()
  }, [revision, token])

  return (
    <section aria-labelledby="admin-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="admin-heading" className="font-serif text-4xl font-semibold tracking-tight">Admin events</h2>
        <button type="button" onClick={(event) => setAction({ kind: 'create', trigger: event.currentTarget })}
          className="rounded-lg bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-900">Create event</button>
      </div>
      {message && <p role="status" className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-teal-950">{message}</p>}
      {!list ? <p role="status" className="rounded-xl border border-stone-200 bg-white p-4">Loading events…</p>
        : 'error' in list ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900">
          <p role="alert">{list.error}</p>
          <button type="button" className="mt-2 font-semibold underline" onClick={() => setRevision((current) => current + 1)}>Try again</button>
        </div>
        : list.events.length === 0 ? <p className="rounded-xl border border-stone-200 bg-white p-4">No events yet.</p>
        : <div tabIndex={0} role="region" aria-label="Event management table" className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-100 text-stone-800">
              <tr>{columns.map((column) => <th key={column} scope="col" className="px-4 py-3 font-semibold">{column}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {list.events.map((event) => (
                <tr key={event.id}>
                  <th scope="row" className="min-w-32 break-words px-4 py-4">{event.name}</th>
                  <td className="whitespace-nowrap px-4 py-4">{event.eventCode}</td>
                  <td className="px-4 py-4">{event.venue}</td>
                  <td className="px-4 py-4">{event.category}</td>
                  <td className="min-w-36 px-4 py-4"><time dateTime={event.eventDateTime}>{formatEventTime(event.eventDateTime)}</time></td>
                  <td className="px-4 py-4 tabular-nums">{formatPrice(event.ticketPrice)}</td>
                  <td className="px-4 py-4 tabular-nums">{event.availableSeats}</td>
                  <td className="px-4 py-4">
                    <div className="flex min-w-32 flex-wrap gap-1.5">
                      <button type="button" className={actionStyle} aria-label={`Edit ${event.name}`}
                        onClick={(click) => setAction({ kind: 'edit', event, trigger: click.currentTarget })}>Edit</button>
                      <button type="button" className={actionStyle} aria-label={`Add seats for ${event.name}`}
                        onClick={(click) => setAction({ kind: 'seats', event, trigger: click.currentTarget })}>Add seats</button>
                      <button type="button" className={`${actionStyle} text-red-900`} aria-label={`Delete ${event.name}`}
                        onClick={(click) => setAction({ kind: 'delete', event, trigger: click.currentTarget })}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
      {action && <AdminEventDialog action={action} token={token} onClose={() => setAction(undefined)}
        onSave={(notice) => {
          setAction(undefined)
          setMessage(notice)
          setRevision((current) => current + 1)
        }} />}
    </section>
  )
}
