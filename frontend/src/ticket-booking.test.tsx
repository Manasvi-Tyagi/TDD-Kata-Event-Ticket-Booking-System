import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'

const purchaserId = 'b036a14c-b2a1-45dc-a369-9ee15420d22d'
const event = {
  id: 'dc99e383-b91c-4560-8625-80d02a03f6db',
  eventCode: 'JAZZ-BOOK',
  name: 'Jazz & Brass',
  venue: 'Riverside Theatre',
  category: 'concert',
  eventDateTime: new Date(Date.now() + 86_400_000).toISOString(),
  ticketPrice: '19.95',
  availableSeats: 5,
}
const bookingPath = `/api/events/${event.id}/book`
const sessionKey = 'ticket-booking-token'
const fetchMock = vi.fn<typeof fetch>()
let token: string

beforeEach(() => {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  const header = encode({ alg: 'HS256', typ: 'JWT' })
  const claims = encode({ sub: purchaserId, role: 'USER', exp: Math.floor(Date.now() / 1000) + 3600 })
  token = `${header}.${claims}.fixture-signature`
  sessionStorage.setItem(sessionKey, token)
  fetchMock.mockReset().mockRejectedValue(new Error('Unexpected API request'))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_URL', '/api')
})

afterEach(() => {
  sessionStorage.removeItem(sessionKey)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function renderEvents() {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={['/events']}><App /></MemoryRouter>)
  return user
}

async function eventCard() {
  const heading = await screen.findByRole('heading', { name: event.name })
  return within(heading.closest('article')!)
}

async function openBooking(user: ReturnType<typeof userEvent.setup>) {
  const book = (await eventCard()).getByRole('button', { name: /\bbook\b/i })
  await user.click(book)
  const dialog = await screen.findByRole('dialog')
  return { book, dialog }
}

function bookingRequests() {
  return fetchMock.mock.calls.filter(([url]) => url === bookingPath)
}

function ticketQuantity(dialog: HTMLElement) {
  return within(dialog).getByRole('spinbutton', { name: /quantity|tickets/i })
}

function confirmBooking(dialog: HTMLElement) {
  return within(dialog).getByRole('button', { name: /^(confirm|book|processing)/i })
}

test('opens a labelled booking dialog, shows an estimate, and returns focus on Escape', async () => {
  fetchMock.mockResolvedValueOnce(Response.json([event]))
  const user = renderEvents()
  const { book, dialog } = await openBooking(user)

  expect(dialog).toHaveAccessibleName(/book|jazz & brass/i)
  expect(dialog).toHaveTextContent(event.name)
  expect(dialog).toHaveTextContent(/\b5\s+seats\b|available seats:?\s*5/i)
  expect(dialog.contains(document.activeElement)).toBe(true)

  const quantity = ticketQuantity(dialog)
  await user.clear(quantity)
  await user.type(quantity, '3')
  expect(within(dialog).getByText(/19[.,]95/)).toBeVisible()
  expect(within(dialog).getByText(/59[.,]85/)).toBeVisible()

  await user.keyboard('{Escape}')

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(book).toHaveFocus()
  expect(bookingRequests()).toHaveLength(0)
})

test.each([
  { reason: 'sold out', overrides: { availableSeats: 0 } },
  {
    reason: 'already started',
    overrides: { eventDateTime: new Date(Date.now() - 3_600_000).toISOString() },
  },
])('disables booking for an event that is $reason', async ({ overrides }) => {
  fetchMock.mockResolvedValueOnce(Response.json([{ ...event, ...overrides }]))
  const user = renderEvents()
  const book = (await eventCard()).getByRole('button', { name: /\bbook\b/i })

  expect(book).toBeDisabled()
  await user.click(book)

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(bookingRequests()).toHaveLength(0)
})

test.each(['0', '-1', '1.5', '6'])('rejects a quantity of %s before sending a booking request', async (value) => {
  fetchMock.mockResolvedValueOnce(Response.json([event]))
  const user = renderEvents()
  const { dialog } = await openBooking(user)
  const quantity = ticketQuantity(dialog)

  await user.clear(quantity)
  await user.type(quantity, value)
  await user.click(confirmBooking(dialog))

  expect(quantity).toHaveValue(Number(value))
  expect(quantity).toBeInvalid()
  expect(bookingRequests()).toHaveLength(0)
})

test('submits once while pending, confirms the server total and reloads available seats', async () => {
  let completeBooking: ((response: Response) => void) | undefined
  fetchMock
    .mockResolvedValueOnce(Response.json([event]))
    .mockImplementationOnce(() => new Promise<Response>((resolve) => { completeBooking = resolve }))
    .mockResolvedValueOnce(Response.json([{ ...event, availableSeats: 2 }]))
  const user = renderEvents()
  const { dialog } = await openBooking(user)
  const quantity = ticketQuantity(dialog)

  await user.clear(quantity)
  await user.type(quantity, '3')
  expect(within(dialog).getByText(/59[.,]85/)).toBeVisible()
  await user.click(confirmBooking(dialog))

  try {
    const pendingButton = confirmBooking(dialog)
    expect(pendingButton).toBeDisabled()
    await user.click(pendingButton)
    const requests = bookingRequests()
    expect(requests).toHaveLength(1)
    const [, options] = requests[0]
    expect(options?.method).toBe('POST')
    expect(new Headers(options?.headers).get('Authorization')).toBe(`Bearer ${token}`)
    expect(JSON.parse(String(options?.body))).toEqual({ tickets: 3 })
  } finally {
    completeBooking?.(Response.json({
      id: 'a310d6c6-d9ff-4d8f-9231-d9d344de59d8',
      eventId: event.id,
      userId: purchaserId,
      ticketCount: 3,
      totalPrice: '62.85',
      bookingDate: new Date().toISOString(),
      status: 'CONFIRMED',
    }, { status: 201 }))
  }

  expect(await screen.findByText(/booking confirmed/i)).toBeVisible()
  expect(screen.getByText(/62[.,]85/)).toBeVisible()
  await waitFor(async () => expect((await eventCard()).getByText(/\b2\s+seats\s+available/i)).toBeVisible())
  const listRequests = fetchMock.mock.calls.filter(([url]) => url === '/api/events')
  expect(listRequests).toHaveLength(2)
  expect(new Headers(listRequests[1][1]?.headers).get('Authorization')).toBe(`Bearer ${token}`)
})

test.each([
  { status: 409, message: 'Not enough seats available' },
  { status: 409, message: 'Event has already started' },
  { status: 500, message: 'Booking failed' },
])('shows a booking failure when the API returns "$message"', async ({ status, message }) => {
  fetchMock
    .mockResolvedValueOnce(Response.json([event]))
    .mockResolvedValueOnce(Response.json({ error: message }, { status }))
    .mockResolvedValueOnce(Response.json([{ ...event, availableSeats: 0 }]))
  const user = renderEvents()
  const { dialog } = await openBooking(user)

  await user.click(confirmBooking(dialog))

  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.queryByText(/booking confirmed/i)).not.toBeInTheDocument()
  expect(bookingRequests()).toHaveLength(1)
})
