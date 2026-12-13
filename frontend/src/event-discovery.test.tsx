import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'

const jazzEvent = {
  id: 'dc99e383-b91c-4560-8625-80d02a03f6db',
  eventCode: 'JAZZ-2032',
  name: 'Jazz & Brass',
  venue: 'Riverside Theatre',
  category: 'concert',
  eventDateTime: '2032-08-10T19:00:00.000Z',
  ticketPrice: '29.95',
  availableSeats: 12,
}
const theatreEvent = {
  ...jazzEvent,
  id: '6b13c006-d958-4ce2-bca4-f23c02de3479',
  eventCode: 'STAGE-2032',
  name: 'Evening on Stage',
  category: 'theatre',
  eventDateTime: '2032-08-11T19:00:00.000Z',
}
const fetchMock = vi.fn<typeof fetch>()
const sessionKey = 'ticket-booking-token'
const searchButton = { name: /search|apply filters/i }
const emptyMessage = /no (?:upcoming )?events|no results/i
let token: string

beforeEach(() => {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  const header = encode({ alg: 'HS256', typ: 'JWT' })
  const claims = encode({
    sub: 'b036a14c-b2a1-45dc-a369-9ee15420d22d',
    exp: Math.floor(Date.now() / 1000) + 3600,
    role: 'USER',
  })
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

function renderDiscovery() {
  return render(<MemoryRouter initialEntries={['/events']}><App /></MemoryRouter>)
}

function expectEventRequest(path: string, filters: Record<string, string> = {}) {
  const request = fetchMock.mock.calls.find(([url]) => new URL(String(url), 'http://localhost').pathname === path)
  expect(request).toBeDefined()
  const [url, options] = request!
  expect(options?.method ?? 'GET').toBe('GET')
  expect(new Headers(options?.headers).get('Authorization')).toBe(`Bearer ${token}`)
  expect(Object.fromEntries(new URL(String(url), 'http://localhost').searchParams)).toEqual(filters)
}

test('shows loading while fetching upcoming events and renders the event details', async () => {
  let completeRequest: ((response: Response) => void) | undefined
  fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => {
    completeRequest = resolve
  }))
  const { container } = renderDiscovery()

  try {
    expect(await screen.findByText(/loading/i)).toBeVisible()
    expect(screen.queryByRole('heading', { name: jazzEvent.name })).not.toBeInTheDocument()
    expectEventRequest('/api/events')
  } finally {
    completeRequest?.(Response.json([jazzEvent]))
  }

  expect(await screen.findByRole('heading', { name: jazzEvent.name })).toBeVisible()
  expect(screen.getByText(jazzEvent.venue, { exact: false })).toBeVisible()
  expect(screen.getByText(/\bconcert\b/i, { ignore: 'option' })).toBeVisible()
  expect(container.querySelector('time')).toHaveAttribute('datetime', jazzEvent.eventDateTime)
  expect(container.querySelector('time')).toBeVisible()
  expect(screen.getByText(/29[.,]95/)).toBeVisible()
  expect(screen.getByText(/\b12 seats\b|seats[^\d]*12/i)).toBeVisible()
  expect(screen.queryByText(/loading/i)).not.toBeInTheDocument()
})

test('searches by partial name and replaces the list with the API results', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json([jazzEvent, theatreEvent]))
    .mockResolvedValueOnce(Response.json([jazzEvent]))
  const user = userEvent.setup()
  renderDiscovery()

  expect(await screen.findByRole('heading', { name: theatreEvent.name })).toBeVisible()
  await user.type(screen.getByLabelText(/^(?:event )?name$/i), 'Jazz &')
  await user.click(screen.getByRole('button', searchButton))

  expect(await screen.findByRole('heading', { name: jazzEvent.name })).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('heading', { name: theatreEvent.name })).not.toBeInTheDocument())
  expectEventRequest('/api/events/search', { name: 'Jazz &' })
})

test('sends name, venue, category, date and price filters in one search request', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json([theatreEvent]))
    .mockResolvedValueOnce(Response.json([jazzEvent]))
  const user = userEvent.setup()
  renderDiscovery()
  await screen.findByRole('heading', { name: theatreEvent.name })

  await user.type(screen.getByLabelText(/^(?:event )?name$/i), 'Jazz')
  await user.type(screen.getByLabelText(/^venue$/i), 'Riverside')
  const category = screen.getByLabelText(/^category$/i)
  if (category instanceof HTMLSelectElement) {
    await user.selectOptions(category, 'concert')
  } else {
    await user.type(category, 'concert')
  }
  await user.click(screen.getByText('Date and price filters'))
  await user.type(screen.getByLabelText(/start date|from date|date from/i), '2032-08-01')
  await user.type(screen.getByLabelText(/end date|to date|date to/i), '2032-08-31')
  await user.type(screen.getByLabelText(/min(?:imum)? price|price from/i), '0')
  await user.type(screen.getByLabelText(/max(?:imum)? price|price to/i), '40.55')
  await user.click(screen.getByRole('button', searchButton))

  expect(await screen.findByRole('heading', { name: jazzEvent.name })).toBeVisible()
  expectEventRequest('/api/events/search', {
    name: 'Jazz',
    venue: 'Riverside',
    category: 'concert',
    startDate: '2032-08-01',
    endDate: '2032-08-31',
    minPrice: '0',
    maxPrice: '40.55',
  })
})

test('shows an empty state when there are no upcoming events', async () => {
  fetchMock.mockResolvedValueOnce(Response.json([]))
  renderDiscovery()

  expect(await screen.findByText(emptyMessage)).toBeVisible()
  expectEventRequest('/api/events')
})

test('shows an empty state when no events match the search', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json([jazzEvent]))
    .mockResolvedValueOnce(Response.json([]))
  const user = userEvent.setup()
  renderDiscovery()
  await screen.findByRole('heading', { name: jazzEvent.name })

  await user.type(screen.getByLabelText(/^venue$/i), 'Unknown venue')
  await user.click(screen.getByRole('button', searchButton))

  expect(await screen.findByText(emptyMessage)).toBeVisible()
  expect(screen.queryByRole('heading', { name: jazzEvent.name })).not.toBeInTheDocument()
  expectEventRequest('/api/events/search', { venue: 'Unknown venue' })
})

test('shows the API error when the upcoming events request fails', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: 'Event listing failed' }, { status: 500 }))
  renderDiscovery()

  expect(await screen.findByRole('alert')).toHaveTextContent('Event listing failed')
  expect(screen.queryByText(emptyMessage)).not.toBeInTheDocument()
})

test('shows the API error when search fails', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json([jazzEvent]))
    .mockResolvedValueOnce(Response.json({ error: 'Event search failed' }, { status: 500 }))
  const user = userEvent.setup()
  renderDiscovery()
  await screen.findByRole('heading', { name: jazzEvent.name })

  await user.type(screen.getByLabelText(/^venue$/i), 'Riverside')
  await user.click(screen.getByRole('button', searchButton))

  expect(await screen.findByRole('alert')).toHaveTextContent('Event search failed')
  expect(screen.queryByText(emptyMessage)).not.toBeInTheDocument()
})
