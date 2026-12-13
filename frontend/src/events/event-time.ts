import { useEffect, useState } from 'react'

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})
const maxTimeout = 2_147_483_647

export function formatEventTime(dateTime: string) {
  return `${dateFormat.format(new Date(dateTime))} UTC`
}

export function useHasStarted(dateTime: string) {
  const [now, setNow] = useState(Date.now)
  const startsAt = Date.parse(dateTime)
  const hasStarted = startsAt <= now

  useEffect(() => {
    if (hasStarted) return
    const remaining = startsAt - Date.now()
    const timeout = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(remaining, 0), maxTimeout))
    return () => window.clearTimeout(timeout)
  }, [hasStarted, now, startsAt])

  return hasStarted
}
