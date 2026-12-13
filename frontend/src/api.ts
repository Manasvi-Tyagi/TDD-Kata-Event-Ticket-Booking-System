type ApiRequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown
  token?: string
}

export const unauthorizedEvent = 'ticket-booking:unauthorized'

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function apiRequest<T>(
  path: `/${string}`,
  { body, token, headers: initialHeaders, ...options }: ApiRequestOptions = {},
): Promise<T> {
  const baseUrl = (import.meta.env.VITE_API_URL?.trim() || '/api').replace(/\/+$/, '')
  const url = `${baseUrl}/${path.replace(/^\/+/, '')}`
  const headers = new Headers(initialHeaders)
  headers.set('Accept', 'application/json')
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const payload = body === undefined ? undefined : JSON.stringify(body)
  let response: Response
  try {
    response = await fetch(url, { ...options, headers, body: payload })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new ApiError('Could not reach the API')
  }

  if (response.status === 204) return undefined as T

  const contentType = response.headers.get('Content-Type') ?? ''
  const data: unknown = contentType.includes('json')
    ? await response.json().catch(() => undefined)
    : undefined

  if (!response.ok) {
    if (response.status === 401 && token) {
      window.dispatchEvent(new CustomEvent(unauthorizedEvent, { detail: token }))
    }
    const message = typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
      ? data.error
      : `API request failed (HTTP ${response.status})`
    throw new ApiError(message, response.status)
  }
  if (data === undefined) {
    throw new ApiError('The API returned an invalid JSON response', response.status)
  }

  return data as T
}
