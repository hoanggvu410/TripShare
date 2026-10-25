# TripShare

TripShare lets a group plan a trip together: a shared day-by-day plan with places on a map, live collaborative editing, shared expenses with settle-up, and public itineraries others can copy (Explore).

Production: https://www.tripshare.tech (the bare `tripshare.tech` redirects there).

## Status

- M0–M8 are complete; M9 (release) is in progress — see `docs/plans/25-m9-release-plan.md`.
- The "Travel ticket" theme, landing page and sign-in popup (UI-02, `docs/plans/28-ui-02-travel-ticket-theme-plan.md`) shipped with M9.
- Milestone history and decisions live in `docs/plans/`; the AI-assisted development protocol is in `AGENTS.md`.

## Stack

| Area | Choice |
| --- | --- |
| Runtime | Node.js 24.20.x, pnpm 12.6.0 (via Corepack) |
| App | Next.js 16.3.6 App Router, React 19.3.0, TypeScript 6.0.3, Tailwind CSS 4 |
| Database | PostgreSQL with Prisma 7.10.0 (`@prisma/adapter-pg`); Neon in production |
| Auth | Auth.js (`next-auth` 5 beta): email + password (Argon2id) and optional Google |
| Realtime | Liveblocks + Yjs for the shared plan |
| Maps and search | Leaflet with CARTO tiles (OpenStreetMap fallback); Photon geocoding, called only from the server |
| Email | Resend in production; a local capture file in development and tests |
| Errors | Sentry (production only, when the DSN is set) |
| Tests | Vitest (unit and PostgreSQL integration), Playwright (E2E) |
| Hosting and CI | Vercel (Fluid compute); GitHub Actions |

All versions are exact in `package.json`; `pnpm-lock.yaml` is the only lockfile.

The code is a modular monolith: `src/app` (routes and composition), `src/modules/<module>/{domain,server,ui}`, `src/shared`. The boundary rules are in `AGENTS.md` and enforced by ESLint.

## Local setup

1. Use Node 24.20 (`.nvmrc`) and enable pnpm through Corepack:

   ```bash
   corepack enable
   corepack prepare pnpm@12.6.0 --activate
   corepack pnpm install --frozen-lockfile
   ```

2. Create two local PostgreSQL databases, `tripshare_dev` and `tripshare_test`. Copy `.env.example` into the ignored `.env.local` (development) and `.env.test.local` (tests), and fill in your own values. Never point tests at development or production data.
3. Apply migrations (Prisma Client is generated on install and on build):

   ```bash
   corepack pnpm exec prisma migrate deploy
   NODE_ENV=test corepack pnpm exec prisma migrate deploy   # the test database
   ```

4. Optional demo data for `tripshare_dev`:

   ```bash
   node scripts/seed-sample-plans.mjs --confirm=tripshare_dev   # ten public plans on Explore
   node scripts/seed-ui-demo.mjs --confirm=tripshare_dev --owner=<your account email>
   ```

   `seed-ui-demo.mjs` refuses any database other than local `tripshare_dev` and only uses existing accounts. Its trips are dated relative to today (one happening now, upcoming, past settled and unsettled), so re-run it to keep "Happening now" current.

5. Start the app and open http://localhost:3000:

   ```bash
   corepack pnpm dev
   ```

   Next.js reads `.env.local` only at start-up: restart `dev` after changing it.

## Checks

```bash
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm format:check
corepack pnpm test:unit
node scripts/check-client-boundary.mjs        # no server code in browser bundles
corepack pnpm build
node scripts/check-test-db.mjs                # must print db=tripshare_test
corepack pnpm test:integration
corepack pnpm test:e2e                        # truncates User in tripshare_test only
```

- Integration and E2E use `DATABASE_URL_TEST` and refuse a database that is not the dedicated test database.
- E2E starts its own `next dev` on port 3000 (stop any running dev server first) and warms up every page and route before the first test.
- `test:provider:liveblocks` calls the real Liveblocks API; run it only on purpose.
- CI runs the same gates on every push and pull request to `main`. Vercel builds and deploys `main` on its own; it waits for CI only if the project has Deployment Checks enabled (see `docs/release-runbook.md`).

## Environment

`.env.example` lists every variable with comments. In short:

- Required: `DATABASE_URL`, `AUTH_SECRET`, `TRIP_INVITE_SECRET` (different from `AUTH_SECRET`), `APP_URL`; tests also need `DATABASE_URL_TEST`.
- Realtime: `LIVEBLOCKS_SECRET_KEY`, and `LIVEBLOCKS_WEBHOOK_SECRET` for the recovery webhook.
- Optional: `AUTH_GOOGLE_ID` + `AUTH_GOOGLE_SECRET` (both or neither), `RESEND_API_KEY` + `EMAIL_FROM` (production email), `GEOCODING_BASE_URL`, `NEXT_PUBLIC_CARTO_BASEMAPS_KEY`, `NEXT_PUBLIC_SENTRY_DSN` and `SENTRY_AUTH_TOKEN`.
- Production only: `DATABASE_URL_UNPOOLED` (Neon direct URL) for `prisma migrate`; the app uses the pooled `DATABASE_URL`.
- Local and test only: `AUTH_EMAIL_CAPTURE_FILE` (sign-up and reset links go to a file instead of email), `RATE_LIMIT_DISABLED=1` (ignored in production).
- Browser-visible values must start with `NEXT_PUBLIC_` and be listed in `src/shared/env/public.ts`; server values are parsed in `src/shared/env/server.ts`.

## Documentation

- Product and architecture: `docs/01-overview-final.md`, `docs/02-erd-final.md`, `docs/03-api-routes.md`, `docs/04-auth-permissions.md`, `docs/05-services.md`, `docs/07-realtime-sync.md`
- UI and theme: `docs/13-ui-ux-spec.md`
- Testing: `docs/09-testing-strategy.md`
- Deployment, environment and operations: `docs/10-deployment.md`, `docs/release-runbook.md`, `docs/auth-account-lifecycle-runbook.md`
- Security: `docs/security-origin-csrf-policy.md`
