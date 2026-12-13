import { Ticket } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import AdminEvents from './admin/AdminEvents'
import AuthForm from './auth/AuthForm'
import { useSession } from './auth/session'
import MyBookings from './bookings/MyBookings'
import EventDiscovery from './events/EventDiscovery'

const navLinkStyle = 'rounded-lg px-3 py-2 text-stone-700 hover:bg-stone-100 aria-[current=page]:bg-teal-50 aria-[current=page]:text-teal-900'

function App() {
  const { session, signIn, signOut } = useSession()
  const home = session ? '/events' : '/login'

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-5 gap-y-3 px-5 py-4 sm:px-8">
          <h1 className="text-base font-semibold tracking-tight">
            <Link to={home} className="inline-flex items-center gap-2.5">
              <span className="rounded-lg bg-teal-900 p-2 text-white"><Ticket size={18} aria-hidden="true" /></span>
              Event Ticket Booking System
            </Link>
          </h1>
          {session && (
            <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <NavLink to="/events" className={navLinkStyle}>Events</NavLink>
              <NavLink to="/bookings" className={navLinkStyle}>My Bookings</NavLink>
              {session.isAdmin && <NavLink to="/admin" className={navLinkStyle}>Admin</NavLink>}
              <button type="button" onClick={signOut} className="rounded-lg border border-stone-300 px-3 py-2 hover:bg-stone-100">
                Log out
              </button>
            </nav>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        <Routes>
          <Route path="/login" element={session
            ? <Navigate to="/events" replace />
            : <AuthForm key="login" mode="login" onLogin={signIn} />} />
          <Route path="/admin/login" element={session
            ? <Navigate to={session.isAdmin ? '/admin' : '/events'} replace />
            : <AuthForm key="admin-login" mode="login" admin onLogin={signIn} />} />
          <Route path="/register" element={session
            ? <Navigate to="/events" replace />
            : <AuthForm key="register" mode="register" onLogin={signIn} />} />
          <Route element={session ? <Outlet /> : <Navigate to="/login" replace />}>
            <Route path="/events" element={session && <EventDiscovery token={session.token} />} />
            <Route path="/bookings" element={session && <MyBookings token={session.token} />} />
            <Route path="/admin" element={session?.isAdmin
              ? <AdminEvents token={session.token} />
              : <Navigate to="/events" replace />} />
          </Route>
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default App
