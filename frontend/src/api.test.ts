import { afterEach, expect, test, vi } from 'vitest'
import { apiRequest } from './api'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

test('uses the configured API URL and sends a bearer token with the JSON payload', async () => {
  vi.stubEnv('VITE_API_URL', '/api/')
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'booking-id' }, { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)

  await expect(apiRequest('/events/event-id/book', {
    method: 'POST',
    token: 'test-token',
    body: { tickets: 2 },
  })).resolves.toEqual({ id: 'booking-id' })

  const [url, options] = fetchMock.mock.calls[0]
  expect(url).toBe('/api/events/event-id/book')
  expect(options?.method).toBe('POST')
  expect(options?.body).toBe('{"tickets":2}')
  expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer test-token')
  expect(new Headers(options?.headers).get('Content-Type')).toBe('application/json')
})

test('includes the HTTP status and Express error message', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(
    { error: 'Authentication required' },
    { status: 401 },
  )))

  await expect(apiRequest('/bookings/me')).rejects.toMatchObject({
    name: 'ApiError',
    status: 401,
    message: 'Authentication required',
  })
})

test('accepts an empty 204 response from event deletion', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))

  await expect(apiRequest<void>('/events/event-id', { method: 'DELETE' })).resolves.toBeUndefined()
})
