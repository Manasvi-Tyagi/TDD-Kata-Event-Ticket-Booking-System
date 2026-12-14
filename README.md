# Event Ticket Booking System

A full-stack ticket booking application built for the Incubyte TDD kata. Customers register, log in, discover and search upcoming events, book tickets, review their booking history and cancel eligible bookings. Administrators use the same login page and manage events: create, edit, delete and add seats. The Express API enforces every business rule and permission. The React app only reflects them.

## Features

**Customers**
- Registration and login with JWT sessions that expire after one hour.
- Upcoming events with name, venue, category, date and time (UTC), ticket price and available seats.
- Search by name and venue (case-insensitive partial match), category (case-insensitive exact match), date range and price range. Filters can be combined.
- A booking dialog with ticket quantity, available seats and an estimated total. Booking is disabled when an event is sold out or has started.
- My Bookings lists confirmed and cancelled bookings with the original total. Confirmed bookings can be cancelled before the event starts, after a confirmation step.

**Administrators**
- An admin dashboard that lists all events, including past ones.
- Create and edit events. Duplicate event codes are rejected with a clear error.
- Add seats. Seats cannot be reduced, so confirmed bookings always remain valid.
- Delete events that have no booking history. Events with bookings are kept so that history is preserved.

**Business rules enforced by the API and PostgreSQL**
- Event codes are unique, enforced by a database unique index and mapped to `409`.
- Ticket counts must be whole numbers from 1 to the seats available. Invalid requests change nothing.
- Events that have started cannot be booked, and their bookings cannot be cancelled.
- Every booking stores the user, event, ticket count, total price, booking time and status (`CONFIRMED` or `CANCELLED`).
- Only the booking owner can cancel. A booking can only be cancelled once, and cancellation restores exactly its ticket count.

## Technology

| Layer | Stack |
| --- | --- |
| Backend | Node.js 24, TypeScript (CommonJS), Express 5, Prisma 7 with `@prisma/adapter-pg`, bcrypt, jsonwebtoken |
| Database | PostgreSQL 17 via Docker Compose, with separate development and test databases |
| Frontend | React 19, TypeScript, React Router 7, Tailwind CSS 4, Vite 8 |
| Tests | Jest and Supertest against a real PostgreSQL test database. Vitest and React Testing Library with V8 coverage |

## Project structure

```text
backend/
  prisma/              schema.prisma and SQL migrations (CHECK constraints, foreign keys, unique indexes)
  scripts/             provision-admin.ts: creates a local administrator
  src/auth/            registration, login, credential rules, JWT and auth/admin middleware
  src/events/          event routes, input validation and search filters
  src/bookings/        booking and cancellation transactions, booking history route
  src/database/        Prisma client and test-database guard
  src/http/            JSON body and server error helpers
  tests/               integration tests (one file per feature)
frontend/
  src/auth/            login and registration form, session handling
  src/events/          discovery, filters, event card, booking dialog, price and time helpers
  src/bookings/        My Bookings and cancellation dialog
  src/admin/           admin event table and create/edit/delete/add-seats dialog
  src/*.test.tsx       feature tests
docs/
  screenshots/         screenshots of the running application
  test-reports/        backend, frontend and browser test results
prompts/               AI conversation history
compose.yaml           PostgreSQL development and test services
```
## Live Demo

- **Live Application:** [Event Ticket Booking System](https://event-ticket-booking-web.vercel.app/)
- **Backend API:** [API Health Check](https://event-ticket-booking-api-coral.vercel.app/api/health)

Both the frontend and backend are deployed on Vercel. The backend health endpoint returns `{"status":"ok"}` when the API is running.

## Run locally

### Prerequisites

- Node.js 24 (24.11 or newer). The repository includes `.nvmrc`, so `nvm use` selects it.
- npm, Docker with Docker Compose, and OpenSSL.

### 1. Configure the environment

From the repository root:

```sh
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
openssl rand -hex 32    # JWT signing secret
openssl rand -hex 16    # run twice: development and test database passwords
```

Edit `backend/.env`:

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | The `openssl rand -hex 32` value. The server refuses to start with less than 32 bytes. |
| `POSTGRES_DEV_PASSWORD`, `POSTGRES_TEST_PASSWORD` | Two different passwords that Docker Compose uses to create the databases |
| `DATABASE_URL` | Development database. Put the development password in the URL. |
| `TEST_DATABASE_URL` | Test database. Put the test password in the URL. Tests refuse to run unless it points at the `ticket_booking_test` database and role. |
| `POSTGRES_DEV_PORT`, `POSTGRES_TEST_PORT` | Optional. Host ports, by default 55432 and 55433. If you change them, update both URLs. |
| `PORT` | Optional. Express port, by default 3000. |

URL-encode passwords in the connection URLs if they contain reserved characters. `frontend/.env.local` needs no changes unless the backend port changes. In that case, update `API_PROXY_TARGET`.

### 2. Start PostgreSQL

```sh
docker compose --env-file backend/.env up -d --wait
docker compose --env-file backend/.env ps
```

This starts two PostgreSQL 17 containers, each with its own role, password and volume. The development database listens on `127.0.0.1:55432` and the test database on `127.0.0.1:55433`.

### 3. Install dependencies, generate Prisma Client and run migrations

```sh
cd backend
npm ci
npm run db:generate       # generates the Prisma client into src/generated/prisma
npm run db:migrate        # applies migrations to the development database
npm run db:migrate:test   # applies migrations to the test database
npx --no-install prisma migrate status

cd ../frontend
npm ci
```

### 4. Create an administrator

Public registration only creates normal users and rejects requests for the `ADMIN` role. Create administrators locally from `backend/`. The command prompts for the credentials, so the password stays out of shell history:

```sh
bash -c '
  read -r -p "Admin email: " ADMIN_EMAIL
  read -r -s -p "Admin password (8+ characters): " ADMIN_PASSWORD
  printf "\n"
  export ADMIN_EMAIL ADMIN_PASSWORD
  npm run admin:provision
'
```

The script stores a bcrypt hash in the development database. If the admin already exists, rerunning it changes nothing. It refuses to promote an existing customer account. Administrators use the **Admin log in** link on the login page (`/admin/login`), which opens the dashboard after signing in. They also see an extra **Admin** link.

### 5. Start the applications

Run these in two terminals from the repository root:

| Terminal | Command | Address |
| --- | --- | --- |
| Backend | `cd backend && npm run dev` | `http://localhost:3000/api/health` |
| Frontend | `cd frontend && npm run dev` | `http://localhost:5173` |

Vite forwards `/api` requests to Express, so the browser talks to a single origin. For a production build, run `npm run build && npm start` in `backend/` and `npm run build` in `frontend/`. Then serve `frontend/dist` behind the same origin as `/api`.

## API

All endpoints except registration, login and health require `Authorization: Bearer <token>`. Errors are JSON in the form `{ "error": "..." }`. Prices and totals are returned as decimal strings.

| Method and path | Access | Description |
| --- | --- | --- |
| `POST /api/auth/register` | Public | `{ name, email, password }`. The password needs 8 or more characters. Returns `201`, or `409` if the email is already registered. |
| `POST /api/auth/login` | Public | `{ email, password }` returns `{ token }`. A wrong password and an unknown email both return the same `401`. |
| `GET /api/events` | User | Upcoming events, ordered by date |
| `GET /api/events/search` | User | Query parameters: `name`, `venue`, `category`, `startDate`, `endDate` (`YYYY-MM-DD` or ISO, UTC), `minPrice`, `maxPrice` |
| `POST /api/events` | Admin | `{ eventCode, name, venue, category, eventDateTime, ticketPrice, availableSeats }` |
| `PUT /api/events/:id` | Admin | The same fields without `availableSeats`. Use add-seats to change inventory. |
| `DELETE /api/events/:id` | Admin | Returns `204`, or `409` if the event has bookings |
| `POST /api/events/:id/add-seats` | Admin | `{ "seats": 50 }` |
| `POST /api/events/:id/book` | User | `{ "tickets": 2 }` returns the booking (`201`). Returns `409` if seats are insufficient or the event has started. |
| `GET /api/bookings/me` | User | The caller's bookings with event details, newest first |
| `POST /api/bookings/:id/cancel` | Owner | Returns `403` for another user's booking, and `409` if the booking is already cancelled or the event has started |
| `GET /api/events/admin` | Admin | All events, including past ones, for the dashboard |
| `GET /api/health` | Public | Liveness check |

## Testing

Start PostgreSQL and apply the test migrations first (steps 2 and 3).

| Directory | Tests | Coverage | Static checks and build |
| --- | --- | --- | --- |
| `backend/` | `npm test` | `npm run test:coverage` | `npm run typecheck`, `npm run build` |
| `frontend/` | `npm test` | `npm run test:coverage` | `npm run lint`, `npm run build` (includes `tsc`) |

Backend tests use Supertest against the Express app and the real PostgreSQL test database. They cover constraints, transactions, row-lock contention and rollbacks. Each test creates uniquely named fixtures and removes only those fixtures. Frontend tests render the app with React Testing Library and stub `fetch` at the network boundary.

### Latest results (Node 24.24, 13 December 2026)

| Suite | Result | Coverage (statements / branches / functions / lines) |
| --- | --- | --- |
| Backend: Jest, 10 suites | **152 / 152 passed** | 91.59% / 89.88% / 96.07% / 91.62% |
| Frontend: Vitest, 7 files | **53 / 53 passed** | 89.97% / 86.21% / 91.11% / 94.32% |
| Browser end-to-end checks | **95 / 95 passed** | Not applicable |

Backend typecheck and build, frontend lint and build, and `npm audit` in both packages (0 vulnerabilities) all passed. The full reports are in [`docs/test-reports/`](docs/test-reports/):

- [`backend.txt`](docs/test-reports/backend.txt) lists every backend test and the coverage table.
- [`frontend.txt`](docs/test-reports/frontend.txt) lists every frontend test and the coverage table.
- [`e2e-browser.txt`](docs/test-reports/e2e-browser.txt) records the browser run. It drove Google Chrome through the customer and administrator workflows against Express and PostgreSQL. The run used a fresh copy of the project set up with these instructions, and it checked database rows directly after bookings, cancellations, price changes and concurrent requests.

## Screenshots

Captured in Chrome against the running application with sample data.

| Login | Registration |
| --- | --- |
| ![Login form](docs/screenshots/login.png) | ![Registration form with password guidance](docs/screenshots/register.png) |

| Event discovery and filters | Ticket booking dialog |
| --- | --- |
| ![Upcoming events with search filters](docs/screenshots/events.png) | ![Booking dialog with quantity and estimated total](docs/screenshots/booking-dialog.png) |

| My Bookings | Admin dashboard |
| --- | --- |
| ![Confirmed and cancelled bookings with original totals](docs/screenshots/my-bookings.png) | ![Admin event management table](docs/screenshots/admin.png) |

| Create event (admin) | Booking on mobile | My Bookings on mobile |
| --- | --- | --- |
| ![Create event dialog](docs/screenshots/admin-create-dialog.png) | ![Booking dialog at 390 px](docs/screenshots/booking-mobile.png) | ![Booking history at 390 px; a started event has no cancel action](docs/screenshots/my-bookings-mobile.png) |

## Engineering decisions

**Transactions and concurrency.** Booking, cancellation and adding seats each run in one `READ COMMITTED` transaction. Each one locks the event row with `SELECT … FOR UPDATE` before changing inventory, so competing requests for the same event run one at a time:

- **Booking** checks the seats under the lock. A single `UPDATE` then subtracts the tickets, but only if `eventDateTime > statement_timestamp()`, so a reschedule committed by another request is respected. The booking row is inserted in the same transaction. If any step fails, the whole booking rolls back. Tests cover overbooking races, a booking waiting on a reschedule, and a rejected insert.
- **Cancellation** locks the event and changes the booking with `UPDATE … WHERE status = 'CONFIRMED'`. If two requests race, only one updates a row, so seats are restored exactly once. It restores the seats only if the event has not started. Otherwise the transaction rolls back and the booking stays confirmed.
- **Adding seats** enforces this invariant: `availableSeats + confirmed tickets + new seats ≤ 2,147,483,647` (the maximum PostgreSQL `integer`). Without it, a later cancellation could overflow the seat column and fail.

**Money.** Prices are `NUMERIC(12,2)` and totals `NUMERIC(22,2)`. PostgreSQL computes the total as `ticketPrice * tickets` inside the booking `UPDATE`, so it is exact at the supported limits (9,999,999,999.99 × 2,147,483,647). The API sends money as strings. The frontend estimates totals with `BigInt` cents. The booking stores its total, so later price changes do not alter history.

**Authorisation.** JWTs are HS256 with a pinned algorithm and must have an expiry and a UUID subject. On every request the middleware loads the user's current role from the database. A token's role claim only controls which navigation links the UI shows.

**Database integrity.** CHECK constraints reject negative seats and prices, zero-ticket bookings and negative totals. Foreign keys use `ON DELETE RESTRICT`, so events and users with bookings cannot be deleted. Cancelled bookings are kept.

**Input handling.** Text fields reject NUL characters, which PostgreSQL cannot store. Search escapes `%`, `_` and `\` and uses parameterised Prisma queries. Malformed JSON, IDs and filters return `400`. Server errors return a generic message and log only the operation and Prisma error code, never request data or credentials.

## Known limitations

- Times are entered and displayed in UTC.
- Prices have no currency symbol.
- Login has no rate limiting, and sessions have no refresh tokens. A session lasts one hour and then the user logs in again. The token is kept in `sessionStorage` for the current browser tab.
- Administrators can create or reschedule events into the past. Such events appear only in the admin list and cannot be booked.
- The project includes no production hosting configuration. Local development relies on the Vite proxy for same-origin API access.

## My AI Usage

**Tools.** I used ChatGPT and OpenAI Codex during most of the project. I used Claude Code (Claude Opus 5.5) for the final completion and verification session.

**How I used them.**
- **Codex and ChatGPT:** planning against the assessment, test design (including PostgreSQL contention and rollback tests), implementation, reviewing the backend against the business rules, and reproducing defects. Examples of reproduced defects are booking totals at numeric limits and seat additions that could block a later cancellation.
- **Claude Code:** reviewing the near-finished codebase against the assessment. It then added tests and fixes for:
  - case-insensitive category search
  - JSON 404 responses for unknown API routes
  - a minimum password length at registration and admin provisioning
  - a startup check for `JWT_SECRET`

  It also patched the moderate `glob`/`minimatch` advisories in Jest's dependency tree with npm overrides and made the Docker Compose ports configurable. It verified a fresh setup in an isolated copy, ran the browser checks against PostgreSQL, captured the screenshots and test reports, and updated this README.

**Reflection.** AI helped me turn edge cases into repeatable tests. The backend integration tests and browser checks were important because passing isolated tests alone did not establish that the whole workflow worked. I review the code and test results and keep ownership of implementation and submission decisions.

The `prompts/` directory contains the saved AI conversation history.
