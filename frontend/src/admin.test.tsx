import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'

const event = {
  id: '8081fc46-2040-49e8-a7c8-8ef4cf8a57a9',
  eventCode: 'ADMIN-01',
  name: 'Gallery opening',
  venue: 'Town Hall',
  category: 'exhibition',
  eventDateTime: '2032-10-01T19:00:00.000Z',
  ticketPrice: '19.95',
  availableSeats: 10,
}
const target = `/api/events/${event.id}`
const sessionKey = 'ticket-booking-token'
const fetchMock = vi.fn<typeof fetch>()
const calls: { path: string; method: string; body: unknown; authorization: string | null }[] = []

function openAdmin(role: 'ADMIN' | 'USER' = 'ADMIN') {
  const claims = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, role })).replace(/=+$/, '')
  const token = `fixture.${claims}.signature`
  sessionStorage.setItem(sessionKey, token)
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_URL', '/api')
  render(<MemoryRouter initialEntries={['/admin']}><App /></MemoryRouter>)
  return { user: userEvent.setup(), token }
}

function mockAdmin(replies: Record<string, () => Response> = {}) {
  calls.length = 0
  fetchMock.mockReset().mockImplementation(async (url, options) => {
    const method = options?.method ?? 'GET'
    calls.push({
      path: String(url), method,
      body: options?.body ? JSON.parse(String(options.body)) : undefined,
      authorization: new Headers(options?.headers).get('Authorization'),
    })
    const reply = replies[`${method} ${url}`]
    if (reply) return reply()
    if (url === '/api/events/admin') return Response.json([event])
    if (url === '/api/events') return Response.json([])
    throw new Error('Unexpected request')
  })
}

afterEach(() => {
  sessionStorage.removeItem(sessionKey)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test('loads the protected admin event list and displays the event details', async () => {
  mockAdmin()
  const { token } = openAdmin()
  expect(await screen.findByText(event.name)).toBeVisible()
  expect(screen.getByText(event.eventCode)).toBeVisible()
  expect(screen.getByText(event.venue)).toBeVisible()
  expect(calls).toContainEqual({ path: '/api/events/admin', method: 'GET', body: undefined, authorization: `Bearer ${token}` })
})

test('keeps admin actions and the admin API out of the normal user route', async () => {
  mockAdmin()
  openAdmin('USER')
  expect(await screen.findByRole('heading', { name: 'Events' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Create event' })).not.toBeInTheDocument()
  expect(calls.some((call) => call.path === '/api/events/admin')).toBe(false)
})

test('validates the create form and sends valid fields to the create endpoint', async () => {
  mockAdmin({ 'POST /api/events': () => Response.json(event, { status: 201 }) })
  const { user, token } = openAdmin()
  await user.click(await screen.findByRole('button', { name: 'Create event' }))
  const dialog = within(screen.getByRole('dialog'))
  await user.click(dialog.getByRole('button', { name: 'Create event' }))
  expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0)
  expect(dialog.getByLabelText('Event name')).toBeInvalid()
  for (const [label, value] of Object.entries({
    'Event code': event.eventCode, 'Event name': event.name, Venue: event.venue, Category: event.category,
    'Ticket price': event.ticketPrice, 'Available seats': '10',
  })) await user.type(dialog.getByLabelText(label), value)
  fireEvent.change(dialog.getByLabelText(/date and time/i), { target: { value: '2032-10-01T19:00' } })
  await user.click(dialog.getByRole('button', { name: 'Create event' }))
  expect(await screen.findByText('Event created')).toBeVisible()
  expect(calls).toContainEqual({
    path: '/api/events', method: 'POST', authorization: `Bearer ${token}`,
    body: {
      eventCode: event.eventCode, name: event.name, venue: event.venue, category: event.category,
      eventDateTime: event.eventDateTime, ticketPrice: 19.95, availableSeats: 10,
    },
  })
})

test('edits details without sending an inventory change and shows duplicate code errors', async () => {
  mockAdmin({ [`PUT ${target}`]: () => Response.json({ error: 'Event code already exists' }, { status: 409 }) })
  const { user } = openAdmin()
  await user.click(await screen.findByRole('button', { name: /edit/i }))
  const dialog = within(screen.getByRole('dialog'))
  const venue = dialog.getByLabelText('Venue')
  expect(venue).toHaveValue(event.venue)
  await user.clear(venue)
  await user.type(venue, 'New venue')
  await user.click(dialog.getByRole('button', { name: 'Save changes' }))
  expect(await dialog.findByRole('alert')).toHaveTextContent('Event code already exists')
  const put = calls.find((call) => call.method === 'PUT')
  expect(put?.path).toBe(target)
  expect(put?.body).toMatchObject({ venue: 'New venue' })
  expect(put?.body).not.toHaveProperty('availableSeats')
})

test('uses the dedicated add seats endpoint and displays the updated inventory', async () => {
  let saved = event
  mockAdmin({
    'GET /api/events/admin': () => Response.json([saved]),
    [`POST ${target}/add-seats`]: () => { saved = { ...event, availableSeats: 13 }; return Response.json(saved) },
  })
  const { user } = openAdmin()
  await user.click(await screen.findByRole('button', { name: /add seats/i }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Seats to add'), '3')
  await user.click(dialog.getByRole('button', { name: 'Add seats' }))
  expect(await screen.findByText('Seats added')).toBeVisible()
  expect(await screen.findByText('13')).toBeVisible()
  expect(calls.find((call) => call.method === 'POST')).toMatchObject({ path: `${target}/add-seats`, body: { seats: 3 } })
})

test('asks before deleting an event and preserves it if PostgreSQL rejects deletion', async () => {
  mockAdmin({ [`DELETE ${target}`]: () => Response.json({ error: 'Event has existing bookings' }, { status: 409 }) })
  const { user } = openAdmin()
  await user.click(await screen.findByRole('button', { name: /delete/i }))
  expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0)
  const dialog = within(screen.getByRole('dialog'))
  await user.click(dialog.getByRole('button', { name: 'Delete event' }))
  expect(await dialog.findByRole('alert')).toHaveTextContent('Event has existing bookings')
  expect(screen.getAllByText(event.name).some((node) => node.closest('table'))).toBe(true)
})
