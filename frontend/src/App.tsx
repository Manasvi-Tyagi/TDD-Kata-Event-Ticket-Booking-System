import { Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import AuthForm from './auth/AuthForm'
import { useSession } from './auth/session'

function App() {
  const { session, signIn, signOut } = useSession()
  const home = session ? '/events' : '/login'

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <h1 className="text-base font-semibold tracking-tight">
            <Link to={home}>Event Ticket Booking System</Link>
          </h1>
          {session && (
            <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-4 text-sm font-medium">
              <Link to="/events" className="hover:underline">Events</Link>
              {session.isAdmin && <Link to="/admin" className="hover:underline">Admin</Link>}
              <button type="button" onClick={signOut} className="rounded-lg border border-stone-300 px-3 py-2 hover:bg-stone-100">
                Log out
              </button>
            </nav>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-20">
        <Routes>
          <Route path="/login" element={session
            ? <Navigate to="/events" replace />
            : <AuthForm key="login" mode="login" onLogin={signIn} />} />
          <Route path="/register" element={session
            ? <Navigate to="/events" replace />
            : <AuthForm key="register" mode="register" onLogin={signIn} />} />
          <Route element={session ? <Outlet /> : <Navigate to="/login" replace />}>
            <Route path="/events" element={<h2 className="font-serif text-3xl font-semibold">Events</h2>} />
            <Route path="/admin" element={session?.isAdmin
              ? <h2 className="font-serif text-3xl font-semibold">Admin</h2>
              : <Navigate to="/events" replace />} />
          </Route>
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default App
