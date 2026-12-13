import { useEffect, useState } from 'react'
import { unauthorizedEvent } from '../api'

const sessionKey = 'ticket-booking-token'

function readSession(token: unknown) {
  if (typeof token !== 'string' || !token) return null

  const parts = token.split('.')
  if (parts.length !== 3 || parts.some((part) => !part)) return null

  try {
    const claims: { exp?: unknown; role?: unknown } = JSON.parse(
      atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')),
    )
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) return null

    const expiresAt = claims.exp * 1000
    if (expiresAt <= Date.now()) return null

    return { token, expiresAt, isAdmin: claims.role === 'ADMIN' }
  } catch {
    return null
  }
}

export function useSession() {
  const [session, setSession] = useState(() => readSession(sessionStorage.getItem(sessionKey)))

  useEffect(() => {
    if (!session) {
      sessionStorage.removeItem(sessionKey)
      return
    }

    const expire = () => setSession((current) => current?.token === session.token ? null : current)
    const timeout = window.setTimeout(expire, session.expiresAt - Date.now())
    const onUnauthorized = (event: Event) => {
      if (event instanceof CustomEvent && event.detail === session.token) expire()
    }
    window.addEventListener(unauthorizedEvent, onUnauthorized)

    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener(unauthorizedEvent, onUnauthorized)
    }
  }, [session])

  function signIn(token: string) {
    const nextSession = readSession(token)
    if (!nextSession) throw new Error('The login response did not contain a valid session.')

    sessionStorage.setItem(sessionKey, token)
    setSession(nextSession)
  }

  function signOut() {
    sessionStorage.removeItem(sessionKey)
    setSession(null)
  }

  return { session, signIn, signOut }
}
