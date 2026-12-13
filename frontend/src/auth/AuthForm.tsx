import { useState, type SubmitEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { apiRequest } from '../api'

type Field = 'name' | 'email' | 'password'
type FieldErrors = Partial<Record<Field, string>>

type AuthFormProps = {
  mode: 'login' | 'register'
  onLogin: (token: string) => void
  admin?: boolean
}

const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i
const inputStyle = 'w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 aria-invalid:border-red-700'
const linkStyle = 'font-semibold text-teal-800 underline underline-offset-4'

export default function AuthForm({ mode, onLogin, admin = false }: AuthFormProps) {
  const registering = mode === 'register'
  const { state } = useLocation()
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const title = registering ? 'Create an account' : admin ? 'Admin log in' : 'Log in'
  const action = registering ? 'Create account' : 'Log in'

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const formData = new FormData(event.currentTarget)
    const name = String(formData.get('name') ?? '').trim()
    const email = String(formData.get('email') ?? '').trim()
    const password = String(formData.get('password') ?? '')
    const errors: FieldErrors = {}

    if (registering && !name) errors.name = 'Name is required.'
    else if (name.includes('\u0000')) errors.name = 'Enter a valid name.'
    if (email.length > 254 || !emailPattern.test(email)) errors.email = 'Enter a valid email address.'
    if (!password.trim()) errors.password = 'Password is required.'
    else if (registering && password.length < 8) errors.password = 'Use at least 8 characters.'
    else if (new TextEncoder().encode(password).length > 72) errors.password = 'Use a password of 72 bytes or fewer.'

    setFieldErrors(errors)
    setError('')
    const firstInvalid = Object.keys(errors)[0]
    if (firstInvalid) {
      const input = event.currentTarget.elements.namedItem(firstInvalid)
      if (input instanceof HTMLInputElement) input.focus()
      return
    }

    setPending(true)
    try {
      if (registering) {
        await apiRequest('/auth/register', { method: 'POST', body: { name, email, password } })
        navigate('/login', { replace: true, state: { registered: true } })
      } else {
        const { token } = await apiRequest<{ token: string }>('/auth/login', { method: 'POST', body: { email, password } })
        onLogin(token)
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section aria-labelledby="auth-title" className="mx-auto w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-9">
      <h2 id="auth-title" className="font-serif text-3xl font-semibold tracking-tight text-stone-950">{title}</h2>
      {!registering && state?.registered === true && (
        <p role="status" className="mt-4 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">
          Account created. Log in to continue.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </p>
      )}

      <form noValidate onSubmit={submit} aria-busy={pending} className="mt-6">
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          {registering && (
            <div className="space-y-1.5">
              <label htmlFor="name" className="block text-sm font-semibold">Name</label>
              <input id="name" name="name" autoComplete="name" required className={inputStyle}
                aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? 'name-error' : undefined} />
              {fieldErrors.name && <p id="name-error" role="alert" className="text-sm text-red-800">{fieldErrors.name}</p>}
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-sm font-semibold">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required className={inputStyle}
              aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'email-error' : undefined} />
            {fieldErrors.email && <p id="email-error" role="alert" className="text-sm text-red-800">{fieldErrors.email}</p>}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-sm font-semibold">Password</label>
            <div className="flex gap-2">
              <input id="password" name="password" type={showPassword ? 'text' : 'password'} required
                autoComplete={registering ? 'new-password' : 'current-password'} className={`${inputStyle} min-w-0`}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={[registering && 'password-hint', fieldErrors.password && 'password-error'].filter(Boolean).join(' ') || undefined} />
              <button type="button" aria-controls="password" aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(!showPassword)}
                className="shrink-0 rounded-lg border border-stone-300 px-3 text-sm font-medium hover:bg-stone-100">
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {registering && <p id="password-hint" className="text-sm text-stone-600">At least 8 characters.</p>}
            {fieldErrors.password && <p id="password-error" role="alert" className="text-sm text-red-800">{fieldErrors.password}</p>}
          </div>
          <button type="submit" className="w-full rounded-lg bg-teal-800 px-4 py-3 font-semibold text-white hover:bg-teal-900 disabled:cursor-wait disabled:opacity-70">
            {pending ? (registering ? 'Creating account…' : 'Logging in…') : action}
          </button>
        </fieldset>
      </form>

      <div className="mt-6 space-y-2 border-t border-stone-200 pt-5 text-sm text-stone-700">
        {admin ? (
          <p>Not an administrator? <Link to="/login" className={linkStyle}>Customer log in</Link></p>
        ) : registering ? (
          <p>Already have an account? <Link to="/login" className={linkStyle}>Log in</Link></p>
        ) : (
          <>
            <p>New here? <Link to="/register" className={linkStyle}>Create an account</Link></p>
            <p>Managing events? <Link to="/admin/login" className={linkStyle}>Admin log in</Link></p>
          </>
        )}
      </div>
    </section>
  )
}
