# TripShare

TripShare is a Next.js App Router application for collaborative trip planning. M0–M2 are complete locally: the repository contains authentication/account lifecycle plus private Trip, membership and generic invitation flows.

The checked-in UI was implemented from the Figma PNG 2x references and approved by the user. It is the approved visual/UI foundation and current visual source of truth. M0.2 validates, cleans and normalizes this foundation without replacing or redesigning it.

## Runtime and package matrix

| Tool | Pinned version | M0 evidence |
| --- | --- | --- |
| Node.js | 24.20.x | Local runtime `v24.20.0`; Node 24 is LTS and satisfies Next.js/Prisma requirements |
| pnpm | 12.6.0 | `packageManager`, engine, lockfile, and CI use the same version |
| Next.js | 16.3.6 | App Router; requires Node.js 20.9 or newer |
| React / React DOM | 19.3.0 | Matches the installed Next.js stack |
| TypeScript | 6.0.3 | Strict mode enabled |
| Prisma / Prisma Client | 7.10.0 | Installed for the M1 PostgreSQL schema; no schema or migration is created in M0 |
| Vitest | 5.0.1 | Unit runner; PostgreSQL integration runner is configured separately |
| Playwright | 1.63.0 | Browser smoke runner |

All manifest versions are exact and `pnpm-lock.yaml` is the only lockfile. Do not use `latest` tags in CI or setup commands.

## Dependency ownership by milestone

- **M0:** Next.js, React, Tailwind CSS, existing Radix/shadcn-style primitives, Zod, Prisma/PostgreSQL client packages, dotenv, Vitest, Playwright, ESLint, and Prettier.
- **M1:** Auth.js, Argon2id, and Resend are added only when authentication implementation starts.
- **M2:** Yjs is added when the canonical empty Trip document is implemented.
- **M3:** Leaflet/OpenStreetMap client dependencies are added with Place/Map implementation.
- **M4:** Liveblocks dependencies are added with realtime authorization and persistence.
- **M5+:** Money/community dependencies are added only with the milestone that uses them.

## Local setup

1. Install the pinned Node.js version from `.nvmrc` (or use an equivalent version manager).
2. Enable Corepack and activate pnpm 12.6.0:

   ```bash
   corepack enable
   corepack prepare pnpm@12.6.0 --activate
   ```

3. Install from the lockfile:

   ```bash
   pnpm install --frozen-lockfile
   ```

4. Create separate development and test PostgreSQL databases. Copy the relevant values from `.env.example` into ignored `.env.local` and `.env.test.local` files. Never point tests at development or production data.
5. Apply migrations 001–002 and generate Prisma Client:

   ```bash
   pnpm exec prisma migrate deploy
   pnpm exec prisma generate
   ```

6. Start the app:

   ```bash
   pnpm dev
   ```

Open `http://localhost:3000`.

## Checks

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:integration
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

`test:integration` uses the dedicated PostgreSQL URL in `DATABASE_URL_TEST`, runs serially, and exercises real Prisma transactions/constraints. Playwright also cleans and uses only a database whose name clearly contains `tripshare_test`. Never point integration/E2E reset or migration commands at development or production data.

## Environment boundaries

- Next.js development reads local values from `.env.local`.
- Browser-visible values must be explicitly added to `src/shared/env/public.ts`; never expose server secrets through `NEXT_PUBLIC_` names.
- Server values are parsed through the server-only module in `src/shared/env/server.ts`.
- M1 requires `DATABASE_URL`, `AUTH_SECRET`, and `APP_URL`. M2 also requires an independent `TRIP_INVITE_SECRET`. Integration/Playwright require `DATABASE_URL_TEST` and must target a separate test database.
- `prisma.config.ts` explicitly loads `.env.local` for development and `.env.test.local` when `NODE_ENV=test`; environment variables supplied by CI take precedence.
- Google is enabled only when both `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are present.
- Production email delivery uses `RESEND_API_KEY` plus `EMAIL_FROM`. Development/test may use `AUTH_EMAIL_CAPTURE_FILE`; captures are scoped under ignored `.tripshare/` and are never exposed through a production/test-login endpoint or public log.

## Database and migrations

Migration 001 contains only the M1 identity/auth domain. Migration 002 adds only `Trip`, `TripMember`, `YjsDocument`, `TripRole`, and `PlanMode`. JWT sessions do not create `Session` rows, custom verification/reset flows do not create an Auth.js `VerificationToken` table, and generic invite tokens are signed rather than persisted. Development and test use separate PostgreSQL databases. Migrations are generated, reviewed, committed, and applied with Prisma migration commands; `prisma db push` is not a substitute for migrations.

## Security boundary

M2 custom cookie-authenticated mutations enforce the same-origin policy documented in [`docs/security-origin-csrf-policy.md`](docs/security-origin-csrf-policy.md). Auth.js-owned endpoints continue to use Auth.js/framework protections.

## Current milestone status

- M0.1: runtime/dependency inventory and reproducible package configuration are implemented locally.
- M0.3: environment boundary and safe HTTP error serialization are implemented.
- M0.4: unit, integration, browser, and CI runners are configured.
- M0.2: passed; the approved repository UI is normalized into one shared component/theme/navigation foundation, unfinished route/navigation exposure is removed, and mock-backed previews are isolated from production.
- M0 overall: **COMPLETE locally as of 2026-09-27**.
- M1 is **COMPLETE locally/automated as of 2026-09-27**: email/password registration and recovery, JWT credentials sessions, optional Google OAuth linking, read-only Profile, transactional DELETED/BANNED lifecycle, real PostgreSQL integration tests, and Playwright auth flows pass their local gates.
- Real Google callback/link and Resend delivery smoke remain external evidence pending provider credentials/domain. Automated tests use provider fixtures and a private local/test email capture transport; those mocks are not claimed as external smoke.
- M2 is **COMPLETE locally/automated as of 2026-09-27**: migration 002, atomic Trip creation with a valid empty Yjs document, current membership authorization, generic reusable invites, real M2 UI, 21 PostgreSQL integration tests and the two-user Playwright flow pass.
- M3 has not started. Place, Comment, map, itinerary read model, collaborative Yjs writes and Liveblocks remain outside the current implementation.
