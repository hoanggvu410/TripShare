# Task Contract: M9-V1 — Independent verification of the M9 + UI-02 release

- Task ID: M9-V1
- Milestone: M9
- Role: VERIFIER
- Baseline: `main` @ `246619a` (M9-B6 done; UI-02 merged at `c6c00e0`; CI green on `3901bdc`)
- Review range: `1a0d839..246619a` (M9 baseline in plan 25 to the release candidate)
- Objective: Independently review everything that ships in the M9 release, M9 tasks and UI-02, against the frozen plans and the M9 exit criteria, and report PASS/FAIL with evidence.
- Dependencies: M9-O3, C1, B1, F1–F7, B2, B3, B4, B6, B7; UI-02 (plan 28)
- Parallel group: sequential (no other task runs while V1 runs)

## Allowed files

- no production or test edits
- verification commands and read-only inspection only
- scratch output outside the repository (system temp) when a command needs a file

## Forbidden files

- all repository writes; a needed fix becomes a remediation contract from the Orchestrator
- `.env*` secret files (the hook blocks them; use `.env.example`)
- M10 or any post-M9 scope

## Frozen contracts

- `docs/plans/25-m9-release-plan.md` (frozen 2026-10-22, with the progress notes at the top)
- `docs/plans/26-*` (M9-F5 covers), `docs/plans/27-*` (M9-F6/F7), `docs/plans/28-ui-02-travel-ticket-theme-plan.md` (UI-02, frozen 2026-10-23, user decisions recorded in its progress notes)
- Task Contracts in `docs/agents/tasks/m9-*.md`
- Canonical docs: `docs/03-api-routes.md`, `docs/04-auth-permissions.md`, `docs/02-erd-final.md`, `docs/10-deployment.md`, `docs/13-ui-ux-spec.md`, `AGENTS.md` (module boundaries, known exceptions)
- User decisions after the freeze (recorded in plan 25/28 notes): UI-02 merged before V1; `/` always shows the landing page; sign-out returns to `/`; light theme by default, dark only when chosen (no "Match device"); "Planned by N friends" and the rating aggregate are not built; KRW removed from the new-trip currency list.

## Required checks

Gates (Orchestrator ran them on `3901bdc`/`246619a`; reproduce them independently):

- `corepack pnpm typecheck`, `corepack pnpm lint`, `corepack pnpm format:check`
- `corepack pnpm test:unit` (expect 65 files / 413 tests or explain differences)
- `node scripts/check-client-boundary.mjs` (0 server leaks)
- module-exception count: `import("@/modules/planning` must stay 1 in `src/modules/collaboration` and 1 in `src/modules/trips`
- `corepack pnpm build`
- `node scripts/check-test-db.mjs` must print `db=tripshare_test` before each of:
  - `corepack pnpm test:integration` (9 files / 115 tests at baseline)
  - `corepack pnpm test:e2e` (12 tests; it truncates `User` in `tripshare_test` only)
- `git diff --check 1a0d839..246619a`
- credential-pattern scan of the review range (keys, tokens, connection strings with passwords, CARTO keys `cb1_`)
- Do not run `test:provider:liveblocks` (calls the real Liveblocks API).

Review focus:

- Security and privacy: auth redirect allowlist (now also exactly `/`), rate limit (B2) thresholds and keys, security headers (B4), Sentry `beforeSend` scrubbing (B3), health endpoint output, public plan DTO allowlists, invite and clone flows, no secrets in client bundles or logs.
- Database: `20261022000000_rate_limit` migration only adds a table and index; no existing migration edited; `prisma.config.ts` direct-URL fallback (B6) never points the CLI at production by default.
- Liveblocks routes: `maxDuration = 300` on the ten routes that wait on Liveblocks; transaction timeouts versus that limit.
- UI-02: landing page and sign-in popup (intercepted and direct `/login`, `/register`, notices after verify/reset, provider errors), theme tokens and contrast test, keyboard/focus in dialogs, responsive at 390 px, no hydration errors; `(landing)/default.tsx` behaviour.
- Tests: no weakened assertions. Several E2E expectations changed with UI-02 (popup dialog instead of `main`, 4:3 cover, light default, longer waits for plan-mode PATCH, E2E warm-up in global setup). Judge whether each change follows a real product change and still proves the behavior.
- Scripts: `scripts/seed-ui-demo.mjs` and `scripts/seed-sample-plans.mjs` refuse non-local or wrong databases and never invent login-capable accounts.
- Scope: no M10 work, no new dependencies beyond `@sentry/nextjs` (B3), module boundary rules in `AGENTS.md`.

## Stop conditions

- any production or test fix is required (report it; do not edit)
- `check-test-db.mjs` does not print `db=tripshare_test`
- an environment problem prevents a required gate (report the exact error)
- a frozen-contract conflict or post-M9 scope is found

## Acceptance criteria

- Findings ordered Blocker / Major / Minor, each with file:line and evidence.
- Every gate listed with the exact command, exit code and counts.
- PASS only when there are 0 Blocker and 0 Major findings (M9 exit criterion 7) and all required gates pass.
- Unverified areas listed explicitly (for example production-only behavior: Neon, Resend, Google OAuth, Vercel limits).

## Handoff format

- Use `docs/agents/handoff-template.md` with a PASS/FAIL recommendation, commands and results, findings, unverified areas and required remediation.
- The Verifier never marks M9 complete.
