# Task Contracts: FEAT-01 (B1, B2, F1, F2, V1)

Shared header for every contract below:

- Milestone: FEAT-01 (pre-release additions; before M9, not M9)
- Baseline: `main` after the FEAT-01 docs commit on top of `e431ff0` (UI-01 P0–P2 merged, E2E 10/10). The Orchestrator writes the SHA here before assigning: `<SHA>`.
- Implementation detail: `docs/plans/24-feat-01-detailed-implementation-plan.md` (B2 §1, B1 §2, F2 §3, F1 §4).
- Branches: `agent/feat-01/<task-id>-<slug>`; B1 and B2 may run in parallel worktrees, F1 and F2 may run in parallel after their backend is merged. Merge order B2 → B1 → F2 → F1.
- Shared docs rule (B1 ∥ B2): `docs/01-overview-final.md`, `docs/03-api-routes.md`, `docs/05-services.md` are **not** edited by B1 or B2. Each writes the exact text and insertion point to its own draft, `docs/plans/feat-01-drafts/b1-docs.md` or `b2-docs.md`; the Orchestrator merges them in O2. Wherever a task below lists one of these three files, read it as "via the draft".
- Frozen contracts for all: `docs/plans/23-feat-01-pre-release-plan.md` (G1–G9, S1–S9, R1–R2, frozen 2026-10-18), `AGENTS.md` module boundaries, existing error envelope in `src/shared/http/`.
- Forbidden for all: `package.json`, lockfile, `eslint.config.mjs`, `.github/**`, `src/shared/layout/**`, migrations 001–006, M9/M10 work, and every file not listed under the task's Allowed files.
- Required for all: `gates` skill mode `full`. Backend tasks also run `corepack pnpm test:integration` against `tripshare_test` (never reset `tripshare_dev`).
- Stop conditions for all: a new dependency; a change to a frozen field, route, error code or permission; writing outside the allowlist; a product decision not recorded in the plan.
- Handoff: `docs/agents/handoff-template.md` (commits, changed files, test evidence with commands and results, deviations, risks, decision requests).

## FEAT-01-B1 — Place search backend (Photon proxy)

- Role: BACKEND
- Dependencies: FEAT-01-O1
- Objective: `GET /api/v1/trips/:tripId/place-search` returns up to 5 normalized place candidates from Photon for ACTIVE trip members (G1–G6).
- Allowed files:
  - new `src/modules/planning/server/place-search-service.ts` (+ colocated `.test.ts`)
  - `src/modules/planning/server.ts` (one re-export line)
  - `src/modules/planning/domain/dto.ts`, `src/modules/planning/domain/validation.ts` (+ `plan-domain.test.ts` for new schema cases)
  - new `src/app/api/v1/trips/[tripId]/place-search/route.ts`
  - `src/shared/env/schema.ts`, `src/shared/env/server.ts`, `src/shared/env/environment.test.ts`, `.env.example` (optional `GEOCODING_BASE_URL`; exclusive env owner in FEAT-01)
  - `src/test/integration/plan.integration.test.ts` (permission cases)
  - new `docs/plans/feat-01-drafts/b1-docs.md` (text for `docs/03` Places section, `docs/05` placeSearchService, `docs/01` §5 Map bullet)
  - `docs/10-deployment.md` (optional `GEOCODING_BASE_URL`; all searches leave from the server IP, so a Photon throttle affects every user at once; remedy: self-hosted Photon or a keyed provider via the env var)
- Frozen: G1–G6 exactly; response shape `{ results: [{ name, address, latitude, longitude, category }] }`; error codes `VALIDATION_ERROR` (400), `GEOCODING_UNAVAILABLE` (503), existing auth/membership errors. `src/shared/http/errors.ts` is not changed.
- Required tests:
  - unit: Photon feature → DTO mapping (address composition, null/missing fields, truncation to 160/500/80, invalid coordinates dropped), timeout and non-2xx → `GEOCODING_UNAVAILABLE`, bias params forwarded only when both present, no upstream call when access is denied; `fetch` mocked, no network.
  - integration: non-member 403, disabled user 403 `ACCOUNT_DISABLED`, MEMBER in `VIEW` allowed, invalid `q` 400.
- Stop conditions (extra): Next's `fetch` caching semantics in Route Handlers differ from the plan's assumption in a way that needs a new decision (read `node_modules/next/dist/docs/` first).
- Acceptance:
  - Browser never calls Photon; the route is the only caller.
  - No raw query is logged together with user identity.
  - `node scripts/check-client-boundary.mjs` reports 0 server leaks.

## FEAT-01-B2 — SettlementPayment schema, service, API, reduction count

- Role: BACKEND
- Dependencies: FEAT-01-O1
- Objective: members can record and remove a full suggested transfer as paid (payer or payee only), settlement reflects payments, and the settlement DTO carries the reduction count (S1–S8, R1).
- Exclusive owner during FEAT-01 of: `prisma/schema.prisma`, the new migration, `src/generated/prisma/**`, the settlement DTO.
- Allowed files:
  - `prisma/schema.prisma`, new `prisma/migrations/20261019000000_settlement_payment/migration.sql`, `src/generated/prisma/**`
  - `src/modules/expenses/domain/{dto,settlement,validation}.ts`, `src/modules/expenses/domain/money-splits-settlement.test.ts`
  - `src/modules/expenses/server/settlement-service.ts`, new `src/modules/expenses/server/settlement-payment-service.ts`, new `src/modules/expenses/server/expense-locks.ts` (move `lockTrip`/`lockActiveActor` out of `expense-service.ts` unchanged), `src/modules/expenses/server/expense-service.ts` (import change only), `src/modules/expenses/server.ts`
  - `src/app/api/v1/trips/[tripId]/settlement/route.ts`, new `src/app/api/v1/trips/[tripId]/settlement/payments/route.ts`, new `src/app/api/v1/trips/[tripId]/settlement/payments/[paymentId]/route.ts`
  - `src/modules/trips/server/trip-currency-guard.ts` (S7 only)
  - `src/test/integration/expense.integration.test.ts`, `trip.integration.test.ts` (currency lock), `clone-plan.integration.test.ts` and `public-plan.integration.test.ts` (assert no payment leaks; assertions only)
  - `prisma/seed*` only if the seed breaks on the new table (no new demo payments)
  - docs edited directly: `docs/02-erd-final.md` (model + replace decision #2), `docs/04-auth-permissions.md` (payment permission row), `docs/06-debt-simplification-revised.md` (§1, payments in §2, new "stable transfer list" section with the property-tested invariant, the worked A–F example (re-run vs replay) and the `clock_timestamp()` rationale, §11 `reduction`, out-of-scope line for partial or custom-amount payments)
  - new `docs/plans/feat-01-drafts/b2-docs.md` (text for `docs/03` settlement section, `docs/05` settlementService, `docs/01` §5 Expense Tracking bullet)
- Frozen: S1–S8, S10 (stable transfer list, plan 24 §1.3) and R1 exactly; new error codes `SETTLEMENT_CHANGED` (409), `SETTLEMENT_PAYMENT_NOT_FOUND` (404); existing `SettlementDto` fields unchanged, only `payments` and `reduction` added.
- Required tests:
  - `corepack pnpm exec prisma format`, `prisma validate`, `prisma generate`; `prisma migrate deploy` on `tripshare_test` from a fresh DB and from the 006 schema.
  - unit, property (required): seeded generator, ≥ 5,000 random balance sets (3–8 people, ties included); tick random displayed transfers one by one until none remain; after each tick the list equals the previous list minus exactly that line, in the same order, and still settles `balances`; a second property: after some ticks, change expenses and the list still settles `balances`; regression case from plan 24 §1.6; undo of a non-latest payment (tick `a`, tick `b`, undo `a` → original list minus `b`, order kept). No new package.
  - schema: `SettlementPayment.createdAt` defaults to `clock_timestamp()` (not `now()`), so replay order follows commit order (plan 24 §1.1).
  - unit: balances with payments sum to 0; payment equal to a transfer removes it; expense added after a payment yields the correct (possibly reversed) transfer; `reduction` counts independent of payments; tie behavior unchanged.
  - integration: undo of a non-latest payment → 204 and the list equals the original minus the other ticked line; payer and payee can create/delete; third member 403; non-member 403; disabled user 403; stale `(from,to,amount)` → 409; two concurrent ticks of the same transfer → exactly one 201 and one 409; payment of another trip → 404; trip delete cascades; currency change blocked when only payments exist; clone/publish contain no payment data; `planMode = VIEW` does not block.
- Stop conditions (extra): any need to change migrations 001–006, to lock rows other than Trip, or to alter the greedy algorithm itself (extracting it into `simplifyBalances` unchanged is allowed); the stability property test fails with the replay design.
- Acceptance:
  - Settlement and payment writes are serialized per Trip; no partial payment is possible.
  - Former members and DELETED/BANNED users keep historical payments; FK Restrict holds.

## FEAT-01-F1 — Place search UI

- Role: FRONTEND
- Dependencies: FEAT-01-B1 merged
- Objective: users find a place by name in the add-Place dialog and the form fills itself (G7–G8).
- Allowed files: `src/modules/planning/ui/plan-place-workspace.tsx`, new `src/modules/planning/ui/place-search.tsx` (+ `.test.tsx`), `src/test/e2e/plan-flow.spec.ts` (new step with the API stubbed via `page.route`). `place-map.tsx` is not changed: bias is the centroid of active Places and the map already flies to the saved Place.
- Required tests: component tests for debounce/min length/abort, keyboard selection, fill-on-select, 503 fallback message; E2E search → select → save Place with stubbed results.
- Acceptance:
  - Combobox is keyboard and screen-reader usable (`role="combobox"`, `aria-expanded`, `aria-activedescendant`).
  - Map click and manual coordinates still work; the dialog only shows search where the user can create Places.
  - Works at 390 and 1440, light and dark (Playwright MCP screenshots).

## FEAT-01-F2 — Settle-up checklist and reduction line

- Role: FRONTEND
- Dependencies: FEAT-01-B2 merged
- Objective: Expenses tab shows tickable suggested transfers for the two parties, a Paid list with undo, and the reduction line (S9, R2).
- Allowed files: `src/modules/expenses/ui/expense-dashboard.tsx` (+ `.test.tsx`), new `src/modules/expenses/ui/settle-up.tsx` (+ `.test.tsx`), `src/app/trips/[tripId]/expenses/page.tsx` (add payment parties and `createdBy` to `referencedIds` for display names), `src/test/e2e/expense-flow.spec.ts`. The Overview does not read settlement and is not touched.
- Required tests: component tests for enabled/disabled tick per viewer, optimistic state rollback on error, 409 refetch message, Paid list undo visibility, reduction line hidden when `directCount <= simplifiedCount`; E2E two users: payer ticks, the other sees it Paid, payee unticks.
- Acceptance:
  - A viewer who is neither party sees the state but cannot change it (no enabled control, not just a hidden click handler).
  - Group balances and transfers refresh after tick/untick without a full reload.
  - Copy in English, consistent with existing Expenses wording; 390 and 1440, light and dark screenshots.

## FEAT-01-V1 — Independent verification

- Role: VERIFIER
- Dependencies: B1, B2, F1, F2 merged into the integration branch
- Objective: PASS/FAIL against plan 23 and these contracts.
- Allowed files: none (read-only); findings in the handoff.
- Required checks: `gates` full, `test:integration`, migration fresh + upgrade, permission matrix for payments and place search, lock order on every write path (`createExpense`, `updateExpense`, `deleteExpense`, payment create/delete, `updateTrip` currency, `changeTripDates` with currency), the stability property test catches a plain re-run of greedy (temporarily swap, observe failure, restore), privacy (no payment in publish/clone, no Photon call from the browser, no server leak), boundary rules and module-exception count unchanged, docs updated per contracts.
- Acceptance: no Critical/Major finding open; Minor findings listed for the Orchestrator.
