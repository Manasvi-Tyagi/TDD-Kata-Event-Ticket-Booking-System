# Event Ticket Booking System

A full-stack event ticket booking application

## Planned Features

- User registration and authentication
- Role-based access control
- Event management
- Event search and filtering
- Ticket booking and cancellation
- Personal booking history

## Technology Stack

### Backend
- Node.js
- TypeScript
- Express.js
- PostgreSQL
- Prisma ORM

### Frontend
- React
- TypeScript
- Tailwind CSS

### Testing
- Jest
- Supertest

### Development Tools
- Docker
- Git

## Local PostgreSQL setup

Use Node.js 24 LTS and Docker Compose. From the repository root, copy the environment template and replace both password placeholders in `backend/.env`, including in the connection URLs. URL-encode the passwords in the URLs if they contain reserved characters.

```sh
cp backend/.env.example backend/.env
docker compose --env-file backend/.env up -d
docker compose --env-file backend/.env ps
```

Wait for both services to be healthy. The development database uses `127.0.0.1:55432` and the test database uses `127.0.0.1:55433`. Each has its own database user and storage volume.

```sh
cd backend
npm ci
npm run db:generate
npm run db:migrate
npm run db:migrate:test
npx --no-install prisma migrate status
npx --no-install prisma migrate status --config prisma.test.config.ts
```

The status commands verify the connection and migration history for each database. Prisma uses `TEST_DATABASE_URL` in Jest or when `NODE_ENV=test`, and `DATABASE_URL` otherwise. Test migrations and the test client require the `ticket_booking_test` database and role. Prisma Client is generated as part of the backend build. Run `npm run db:generate` after schema changes when working without a build.

Run `npm test` from `backend/` after generating Prisma Client and migrating the test database. The test script enables Node's VM modules for Prisma's dynamic imports in Jest. The integration suite verifies the connected database and role before writing, and its fixture transactions roll back. Keep using `--env-file backend/.env` with Compose commands run from the repository root.

## Create a local admin

After migrating the development database and generating Prisma Client, run this from `backend/`. The prompt reads `ADMIN_EMAIL` and `ADMIN_PASSWORD` into a temporary shell environment and hides the password as you type.

```sh
bash -c '
  read -r -p "Admin email: " ADMIN_EMAIL
  read -r -s -p "Admin password: " ADMIN_PASSWORD
  printf "\n"
  export ADMIN_EMAIL ADMIN_PASSWORD
  npm run admin:provision
'
```

The command uses the configured database connection. With the local environment above, that is the development database. Rerunning it for an existing admin preserves that account and its password. If the email belongs to a normal user, the command exits with an error and leaves the user unchanged.

## Development Approach

The application will be developed incrementally using
Test-Driven Development and the Red-Green-Refactor cycle.

## My AI Usage

I use AI tools as development assistants while retaining ownership of
the project's architecture, implementation decisions and code quality.

### How I Use AI
- Reviewing project structure and technical decisions.
- Identifying edge cases and potential implementation issues.
- Assisting with development environment configuration.
- Reviewing code for readability and maintainability.
- Clarifying technical concepts and development practices.

### Impact on My Workflow

AI has helped me identify gaps in my initial project setup and evaluate
technical decisions before implementation. I review its suggestions
rather than accepting them blindly.

I aim to use AI within a disciplined Test-Driven Development workflow,
while independently reviewing changes, verifying test results and
maintaining ownership of the implementation.

All AI conversations are maintained in the
`prompts/` directory, and AI-assisted commits include the appropriate
co-author trailers.
