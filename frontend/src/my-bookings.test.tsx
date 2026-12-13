import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'

const oneDay = 86_400_000
const now = Date.now()
const historyPath = '/api/bookings/me'
const sessionKey = 'ticket-booking-token'
const futureBooking = {
  id: '2d4c6c0a-4515-4ee3-b50a-636c943700bb',
  ticketCount: 3,
  totalPrice: '59.85',
  bookingDate: new Date(now - oneDay).toISOString(),
  status: 'CONFIRMED',
  event: {
    id: '2ab95c2a-9bd6-427b-9a3c-9a21409b38e0',
    eventCode: 'JAZZ-MY-BOOKINGS',
    name: 'Jazz & Brass',
    venue: 'Riverside Theatre',
    category: 'concert',
    eventDateTime: new Date(now + oneDay).toISOString(),
    ticketPrice: '29.95',
  },
}
const earlierBooking = {
  ...futureBooking,
  id: '30ef6a51-30cb-4003-b7d1-3149d5468522',
  bookingDate: new Date(now - 3 * oneDay).toISOString(),
  event: {
    ...futureBooking.event,
    id: 'a9207827-daab-4a7c-8ed5-d192ffa0abfc',
    name: 'Midweek Recital',
    eventDateTime: new Date(now - oneDay).toISOString(),
  },
}
const cancelledBooking = {
  ...futureBooking,
  id: 'c10fd61f-fee0-4f5c-acb9-72c5bd263b91',
  bookingDate: new Date(now - 2 * oneDay).toISOString(),
  status: 'CANCELLED',
  event: {
    ...futureBooking.event,
    id: 'b898611e-5f39-4e37-a936-978166be2ef3',
    name: 'Chamber at Dusk',
  },
}
const cancelPath = `/api/bookings/${futureBooking.id}/cancel`
const fetchMock = vi.fn<typeof fetch>()
let token: string

beforeEach(() => {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  const header = encode({ alg: 'HS256', typ: 'JWT' })
  const claims = encode({
    sub: 'b036a14c-b2a1-45dc-a369-9ee15420d22d',
    role: 'USER',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })
  token = `${header}.${claims}.fixture-signature`
  sessionStorage.setItem(sessionKey, token)
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_URL', '/api')
})

afterEach(() => {
  sessionStorage.removeItem(sessionKey)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

type Reply = {
  path: string
  method?: 'GET' | 'POST'
  respond: () => Response | Promise<Response>
}

function mockApi(...replies: Reply[]) {
  fetchMock.mockImplementation(async (url, options) => {
    const method = options?.method ?? 'GET'
    const index = replies.findIndex((reply) => reply.path === url && (reply.method ?? 'GET') === method)
    if (index === -1) throw new Error(`Unexpected API request: ${method} ${url}`)
    const [reply] = replies.splice(index, 1)
    return reply.respond()
  })
}

function history(...bookings: typeof futureBooking[]): Reply {
  return { path: historyPath, respond: () => Response.json(bookings) }
}

function eventList(availableSeats: number): Reply {
  return { path: '/api/events', respond: () => Response.json([{ ...futureBooking.event, availableSeats }]) }
}

function requestsFor(path: string, method = 'GET') {
  return fetchMock.mock.calls.filter(([url, options]) => url === path && (options?.method ?? 'GET') === method)
}

function RouteProbe() {
  return <output aria-label="Current route">{useLocation().pathname}</output>
}

function renderAt(path = '/bookings') {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <RouteProbe />
    </MemoryRouter>,
  )
  return user
}

async function bookingCard(name = futureBooking.event.name) {
  const heading = await screen.findByRole('heading', { name })
  return heading.closest('article')!
}

async function openCancellation(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(await bookingCard()).getByRole('button', { name: /cancel/i }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveAccessibleName(/cancel/i)
  expect(dialog).toHaveTextContent(futureBooking.event.name)
  return dialog
}

test('opens My Bookings from navigation and shows loading and the stored booking details', async () => {
  let completeHistory: ((response: Response) => void) | undefined
  mockApi(eventList(2), {
    path: historyPath,
    respond: () => new Promise<Response>((resolve) => { completeHistory = resolve }),
  })
  const user = renderAt('/events')

  try {
    await user.click(screen.getByRole('link', { name: 'My Bookings' }))
    expect(await screen.findByText(/loading.*bookings/i)).toBeVisible()
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/bookings')
    const requests = requestsFor(historyPath)
    expect(requests).toHaveLength(1)
    expect(new Headers(requests[0][1]?.headers).get('Authorization')).toBe(`Bearer ${token}`)
  } finally {
    completeHistory?.(Response.json([futureBooking, cancelledBooking]))
  }

  const card = await bookingCard()
  const details = within(card)
  expect(details.getByText(futureBooking.event.venue, { exact: false })).toBeVisible()
  expect(details.getByText(/\b3\s+tickets\b|tickets[^\d]*3/i)).toBeVisible()
  expect(details.getByText(/59[.,]85/)).toBeVisible()
  expect(details.queryByText(/89[.,]85/)).not.toBeInTheDocument()
  expect(details.getByText(/^confirmed$/i)).toBeVisible()
  const dates = Array.from(card.querySelectorAll('time'))
  expect(dates.map((date) => date.getAttribute('datetime')))
    .toEqual(expect.arrayContaining([futureBooking.bookingDate, futureBooking.event.eventDateTime]))
  dates.forEach((date) => expect(date).toBeVisible())
  expect(within(await bookingCard(cancelledBooking.event.name)).getByText(/^cancelled$/i)).toBeVisible()
})

test('shows an empty history message when the user has no bookings', async () => {
  mockApi(history())
  renderAt()

  expect(await screen.findByText(/no bookings|haven.t booked/i)).toBeVisible()
  expect(requestsFor(historyPath)).toHaveLength(1)
})

test('offers cancellation only for confirmed bookings before the event starts', async () => {
  mockApi(history(futureBooking, cancelledBooking, earlierBooking))
  renderAt()

  expect(within(await bookingCard()).getByRole('button', { name: /cancel/i })).toBeEnabled()
  for (const booking of [cancelledBooking, earlierBooking]) {
    const cancel = within(await bookingCard(booking.event.name)).queryByRole('button', { name: /cancel/i })
    if (cancel) expect(cancel).toBeDisabled()
  }
  expect(requestsFor(cancelPath, 'POST')).toHaveLength(0)
})

test('keeps the booking confirmed when the user dismisses the cancellation confirmation', async () => {
  mockApi(history(futureBooking))
  const user = renderAt()
  const dialog = await openCancellation(user)

  expect(requestsFor(cancelPath, 'POST')).toHaveLength(0)
  await user.keyboard('{Escape}')

  expect(dialog).not.toBeInTheDocument()
  expect(within(await bookingCard()).getByText(/^confirmed$/i)).toBeVisible()
  expect(requestsFor(cancelPath, 'POST')).toHaveLength(0)
})

test('submits cancellation once, reloads history, and shows restored seats on returning to Events', async () => {
  let completeCancellation: ((response: Response) => void) | undefined
  mockApi(
    history(futureBooking),
    {
      path: cancelPath,
      method: 'POST',
      respond: () => new Promise<Response>((resolve) => { completeCancellation = resolve }),
    },
    history({ ...futureBooking, status: 'CANCELLED' }),
    eventList(5),
  )
  const user = renderAt()
  const dialog = await openCancellation(user)
  const confirm = within(dialog).getByRole('button', { name: /confirm cancellation|confirm cancel|yes,? cancel/i })
  expect(requestsFor(cancelPath, 'POST')).toHaveLength(0)
  await user.click(confirm)

  try {
    expect(confirm).toBeDisabled()
    await user.click(confirm)
    const requests = requestsFor(cancelPath, 'POST')
    expect(requests).toHaveLength(1)
    expect(new Headers(requests[0][1]?.headers).get('Authorization')).toBe(`Bearer ${token}`)
  } finally {
    completeCancellation?.(Response.json({ status: 'CANCELLED' }))
  }

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(await within(await bookingCard()).findByText(/^cancelled$/i)).toBeVisible()
  expect(requestsFor(historyPath)).toHaveLength(2)
  await user.click(screen.getByRole('link', { name: 'Events' }))
  expect(await screen.findByText(/\b5\s+seats\s+available/i)).toBeVisible()
  expect(requestsFor('/api/events')).toHaveLength(1)
})

test('shows a history API error instead of reporting an empty history', async () => {
  mockApi({ path: historyPath, respond: () => Response.json({ error: 'Booking listing failed' }, { status: 500 }) })
  renderAt()

  expect(await screen.findByRole('alert')).toHaveTextContent('Booking listing failed')
  expect(screen.queryByText(/no bookings|haven.t booked/i)).not.toBeInTheDocument()
})

test('shows the cancellation error when the event has started since history loaded', async () => {
  mockApi(history(futureBooking), {
    path: cancelPath,
    method: 'POST',
    respond: () => Response.json({ error: 'Event has already started' }, { status: 409 }),
  })
  const user = renderAt()
  const dialog = await openCancellation(user)
  await user.click(within(dialog).getByRole('button', { name: /confirm cancellation|confirm cancel|yes,? cancel/i }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Event has already started')
  expect(within(await bookingCard()).queryByText(/^cancelled$/i)).not.toBeInTheDocument()
  expect(requestsFor(cancelPath, 'POST')).toHaveLength(1)
})

test('clears the session and returns to login when booking history returns 401', async () => {
  mockApi({ path: historyPath, respond: () => Response.json({ error: 'Authentication required' }, { status: 401 }) })
  renderAt()

  await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent('/login'))
  expect(screen.getByRole('heading', { name: 'Log in' })).toBeVisible()
  expect(sessionStorage.getItem(sessionKey)).toBeNull()
  expect(requestsFor(historyPath)).toHaveLength(1)
})
