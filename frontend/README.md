# Frontend

Use Node.js 24.15 or newer within the Node 24 LTS release line.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Start the Express backend using the repository's setup instructions. In development, Vite forwards requests under `/api` to `API_PROXY_TARGET`, which defaults to `http://127.0.0.1:3000`. Set `VITE_API_URL` to the frontend's API base, including the `/api` prefix. The default is `/api`. In production, serve that path from the same origin or configure a separate API origin and allow it through the backend's CORS policy. Vite substitutes the API URL at build time.

The shared `apiRequest` client takes paths relative to that base, such as `/auth/login` or `/bookings/me`. Pass the login response's `token` in the options for protected requests. API errors carry the HTTP status and the server's message when available. Event deletion returns an empty response. Ticket prices and booking totals arrive as decimal strings.

Run `npm test` for a single Vitest run, `npm run test:coverage` for a V8 coverage report, `npm run test:watch` during development, `npm run lint` for ESLint, and `npm run build` for type checking and a production build.
