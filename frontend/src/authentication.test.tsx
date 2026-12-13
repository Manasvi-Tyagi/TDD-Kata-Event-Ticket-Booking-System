import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'
import { apiRequest } from './api'

const credentials = { email: 'ada@example.com', password: 'fixture-password' }
const registration = { name: 'Ada Lovelace', ...credentials }
const fetchMock = vi.fn<typeof fetch>()
const loginButton = /log ?in|sign ?in/i
const emailLabel = /^email(?: address)?$/i
const sessionKey = 'ticket-booking-token'

function token(role: 'USER' | 'ADMIN' = 'USER', expiresIn = 3600) {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  const header = encode({ alg: 'HS256', typ: 'JWT' })
  const claims = encode({
    sub: 'b036a14c-b2a1-45dc-a369-9ee15420d22d',
    exp: Math.floor(Date.now() / 1000) + expiresIn,
    role,
  })
  return `${header}.${claims}.fixture-signature`
}

beforeEach(() => {
  fetchMock.mockReset().mockRejectedValue(new Error('Unexpected API request'))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_URL', '/api')
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function CurrentLocation() {
  return <output aria-label="Current route">{useLocation().pathname}</output>
}

function renderAt(path: string) {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <CurrentLocation />
    </MemoryRouter>,
  )
  return user
}

async function enterCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(emailLabel), credentials.email)
  await user.type(screen.getByLabelText(/^password$/i), credentials.password)
}

function expectPost(path: string, body: object) {
  const call = fetchMock.mock.calls.find(([url]) => url === path)
  expect(call).toBeDefined()
  const options = call?.[1]
  expect(options?.method).toBe('POST')
  expect(JSON.parse(String(options?.body))).toEqual(body)
}

test('registers with a name, email and password', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({
    id: 'b036a14c-b2a1-45dc-a369-9ee15420d22d',
    name: registration.name,
    email: registration.email,
    role: 'USER',
  }, { status: 201 }))
  const user = renderAt('/register')

  await user.type(screen.getByLabelText(/^(?:full )?name$/i), registration.name)
  await enterCredentials(user)
  await user.click(screen.getByRole('button', { name: /register|create account/i }))

  await waitFor(() => expectPost('/api/auth/register', registration))
  expect(await screen.findByText('Account created. Log in to continue.')).toBeVisible()
  expect(screen.getByLabelText('Current route')).toHaveTextContent('/login')
})

test('shows the server error when the registration email is already in use', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: 'Email is already registered' }, { status: 409 }))
  const user = renderAt('/register')

  await user.type(screen.getByLabelText(/^(?:full )?name$/i), registration.name)
  await enterCredentials(user)
  await user.click(screen.getByRole('button', { name: /register|create account/i }))

  expect(await screen.findByText('Email is already registered')).toBeVisible()
  expect(screen.getByLabelText('Current route')).toHaveTextContent('/register')
})

test('shows a pending login state and opens events after login succeeds', async () => {
  let completeLogin!: (response: Response) => void
  fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => {
    completeLogin = resolve
  }))
  const user = renderAt('/login')

  await enterCredentials(user)
  const submit = screen.getByRole('button', { name: loginButton })
  await user.click(submit)

  try {
    await waitFor(() => expectPost('/api/auth/login', credentials))
    expect(submit).toBeDisabled()
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/login')
  } finally {
    completeLogin?.(Response.json({ token: token() }))
  }

  await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent('/events'))
})

test('shows the generic invalid credentials error and keeps the login form usable', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: 'Invalid email or password' }, { status: 401 }))
  const user = renderAt('/login')

  await enterCredentials(user)
  await user.click(screen.getByRole('button', { name: loginButton }))

  expect(await screen.findByText('Invalid email or password')).toBeVisible()
  expect(screen.getByLabelText('Current route')).toHaveTextContent('/login')
  expect(screen.getByRole('button', { name: loginButton })).toBeEnabled()
})

test('explains that a registration name is required without sending a request', async () => {
  const user = renderAt('/register')

  await enterCredentials(user)
  await user.click(screen.getByRole('button', { name: /register|create account/i }))

  expect(await screen.findByText(/name.*required|enter.*name/i)).toBeVisible()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('requires a registration password of at least eight characters without sending a request', async () => {
  const user = renderAt('/register')

  await user.type(screen.getByLabelText(/^(?:full )?name$/i), registration.name)
  await user.type(screen.getByLabelText(emailLabel), credentials.email)
  await user.type(screen.getByLabelText(/^password$/i), 'Short!7')
  await user.click(screen.getByRole('button', { name: /register|create account/i }))

  expect(await screen.findByText('Use at least 8 characters.')).toBeVisible()
  expect(screen.getByLabelText(/^password$/i)).toHaveFocus()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('accepts an existing short password at login', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ error: 'Invalid email or password' }, { status: 401 }))
  const user = renderAt('/login')

  await user.type(screen.getByLabelText(emailLabel), credentials.email)
  await user.type(screen.getByLabelText(/^password$/i), 'Short!7')
  await user.click(screen.getByRole('button', { name: loginButton }))

  await waitFor(() => expectPost('/api/auth/login', { email: credentials.email, password: 'Short!7' }))
})

test('explains that a valid login email is required without sending a request', async () => {
  const user = renderAt('/login')

  await user.type(screen.getByLabelText(emailLabel), 'not-an-email')
  await user.type(screen.getByLabelText(/^password$/i), credentials.password)
  await user.click(screen.getByRole('button', { name: loginButton }))

  expect(await screen.findByText(/valid email|email.*invalid/i)).toBeVisible()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('redirects a signed-out visitor from events to the login form', async () => {
  renderAt('/events')

  await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent('/login'))
  expect(screen.getByRole('button', { name: loginButton })).toBeVisible()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('toggles password visibility without clearing the password', async () => {
  const user = renderAt('/login')
  const password = screen.getByLabelText(/^password$/i)
  await user.type(password, credentials.password)

  expect(password).toHaveAttribute('type', 'password')
  await user.click(screen.getByRole('button', { name: /show password/i }))
  expect(password).toHaveAttribute('type', 'text')
  await user.click(screen.getByRole('button', { name: /hide password/i }))

  expect(password).toHaveAttribute('type', 'password')
  expect(password).toHaveValue(credentials.password)
})

test('shows admin navigation to an admin and clears the tab session on logout', async () => {
  sessionStorage.setItem(sessionKey, token('ADMIN'))
  const user = renderAt('/events')

  await user.click(screen.getByRole('link', { name: 'Admin' }))
  expect(screen.getByLabelText('Current route')).toHaveTextContent('/admin')
  await user.click(screen.getByRole('button', { name: /log out|sign out/i }))

  expect(screen.getByLabelText('Current route')).toHaveTextContent('/login')
  expect(sessionStorage.getItem(sessionKey)).toBeNull()
})

test('keeps admin navigation and the admin route unavailable to a regular user', async () => {
  sessionStorage.setItem(sessionKey, token())
  renderAt('/admin')

  await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent('/events'))
  expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
})

test('clears an expired token and redirects to login', async () => {
  sessionStorage.setItem(sessionKey, token('ADMIN', -1))
  renderAt('/events')

  await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent('/login'))
  expect(sessionStorage.getItem(sessionKey)).toBeNull()
})

test('expires an open session without waiting for an API response', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    sessionStorage.setItem(sessionKey, token('USER', 10))
    renderAt('/events')
    expect(screen.getByRole('heading', { name: 'Events' })).toBeVisible()

    await act(() => vi.advanceTimersByTimeAsync(10_000))

    expect(screen.getByLabelText('Current route')).toHaveTextContent('/login')
    expect(sessionStorage.getItem(sessionKey)).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

test('clears the session when a request with its token receives a 401', async () => {
  const currentToken = token()
  sessionStorage.setItem(sessionKey, currentToken)
  renderAt('/events')
  fetchMock.mockResolvedValueOnce(Response.json({ error: 'Authentication required' }, { status: 401 }))

  await act(async () => {
    await expect(apiRequest('/events', { token: currentToken })).rejects.toMatchObject({ status: 401 })
  })

  expect(screen.getByLabelText('Current route')).toHaveTextContent('/login')
  expect(sessionStorage.getItem(sessionKey)).toBeNull()
})

test('switches from the home page to the admin login and back', async () => {
  const user = renderAt('/')

  await user.click(screen.getByRole('link', { name: 'Admin log in' }))
  expect(screen.getByLabelText('Current route')).toHaveTextContent('/admin/login')
  expect(screen.getByRole('heading', { name: 'Admin log in' })).toBeVisible()
  expect(screen.queryByRole('link', { name: 'Create an account' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('link', { name: 'Customer log in' }))
  expect(screen.getByRole('heading', { name: 'Log in' })).toBeVisible()
})

test('takes an administrator to the dashboard after the admin login', async () => {
  const adminToken = token('ADMIN')
  fetchMock.mockImplementation(async (url) => url === '/api/auth/login'
    ? Response.json({ token: adminToken })
    : Response.json([]))
  const user = renderAt('/admin/login')

  await enterCredentials(user)
  await user.click(screen.getByRole('button', { name: loginButton }))

  await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent(/^\/admin$/))
  expectPost('/api/auth/login', credentials)
})
