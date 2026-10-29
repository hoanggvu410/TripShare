# Task Contracts: Wave A (A2, A3, A4, A5, V1)

Shared header for every contract below:

- Milestone: Wave A (plan `docs/plans/30-wave-a-ux-reliability-plan.md`, FROZEN 2026-10-29). Branch `wave-a/wa`.
- Baseline: `wave-a/wa` @ `82ae465` (O1: frozen shared contracts). Parent: `main` @ `b3d94ec`.
- Branches: `agent/wa/<task-id>-<slug>`, each in its own worktree `D:/tripshare-worktrees/wa-<task-id>`. A2, A3, A4, A5 run in parallel (group WA-P1). Merge order into `wave-a/wa`: A5 → A2 → A4 → A3.
- Frozen contracts for all (read-only; a needed change stops the task with a decision request):
  - `src/modules/community/domain/plan-draft.ts` @ `82ae465`: `PLAN_DRAFT_NOTE_MAX = 200`, `PLAN_DRAFT_STOPS_PER_DAY.packed = 4–5`, `planDraftDestinationPlaceSchema` / `destinationPlace?` in `planDraftRequestSchema`, `PLAN_DRAFT_BUDGET_RANGES_VND`, `planDraftBudgetScope`, `PLAN_DRAFT_HOME_COUNTRY`.
  - `src/modules/planning/domain/dto.ts`: `DestinationSuggestionDto`, `DestinationSuggestResponseDto`; `src/modules/planning/domain/validation.ts`: `destinationSuggestQuerySchema` (q 2–80).
  - `src/shared/http/rate-limit.ts`: `RATE_LIMITS.destinationSuggest` (60/min/user); `src/shared/http/errors.ts` unchanged.
  - Plan 30 §2 decisions A-D1…A-D12 and §4.
  - New registration field (A4 implements, A3 relies on it in `plan-draft.spec.ts`): the label is exactly **"Confirm password"** and the request field is `confirmPassword`.
- Forbidden for all: `package.json`, lockfile, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, theme tokens, `src/shared/layout/**`, every `.env*` file, and every file not in the task's Allowed files.
- No real AI provider calls; no new dependency.
- Test database: only **A5** may run `test:integration` / `test:provider:liveblocks` / `test:e2e` during WA-P1 (confirm the target with `node scripts/check-test-db.mjs` first). A2, A3, A4 run unit/component tests only; the Orchestrator runs integration and full E2E after merge.
- Gates: `gates` skill (typecheck, lint, format, unit, client boundary, module-exception count; `build` with the CI placeholder env from `.github/workflows/ci.yml` if the worktree has no env).
- Shared docs (`docs/03`, `04`, `05`, `09`, `10`, `13`): not edited by tasks; each writes text + insertion point to `docs/plans/wa-drafts/<task-id>-docs.md`.
- Stop conditions: a new dependency; a change to a frozen contract, route, error code or permission; writing outside the allowlist; a product decision not in plan 30; a Next.js 16 behaviour that differs (read `node_modules/next/dist/docs/` first).
- Handoff: `docs/agents/handoff-template.md`. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; explicit staging only.

## WA-A2 — Destination suggestions and a sturdier AI draft (backend)

- Role: BACKEND. Dependencies: WA-O1.
- Allowed files:
  - `src/modules/planning/server/place-search-service.ts` (+ `.test.ts`): map Photon `countrycode` (upper case), `state`, `country` into candidates; new `suggestDestinations(query)` → up to 5 `DestinationSuggestionDto` of kind `region`/`city` (country counts as `region`), `label` = name + state/country; same Photon request style and Data Cache.
  - new `src/app/api/v1/destinations/suggest/route.ts` (+ `route.test.ts`): `GET`, `requireApiUser`, `enforceRateLimits` with `destinationSuggest` (subject user id), `destinationSuggestQuerySchema`, 200 `{ results }`, Photon failure → 503 `GEOCODING_UNAVAILABLE`.
  - `src/modules/community/server/plan-draft-service.ts` (+ `.test.ts`): use `input.destinationPlace` when present (no destination lookup; `name` = user text as today); one Photon lookup per stop (drop the `name` fallback, A-D10); a Photon error on a **stop** → that stop `NOT_FOUND` (A-D9), keep pacing, deadline and the 50% threshold; log the count of stops lost to Photon errors (counts only).
  - `src/modules/community/server/plan-draft-prompt.ts` (+ `.test.ts`): send the budget range for the request's scope (`planDraftBudgetScope(input.destinationPlace?.countryCode)`, VND/person/day) to the model; update the pinned prompt hash on purpose.
  - new `docs/plans/wa-drafts/a2-docs.md`.
- Required tests: suggestion mapping (Photon fixtures incl. `countrycode`), kinds filter, label; route 401/429/400/503/200; service with `destinationPlace` makes no destination lookup; Photon error on a stop → kept draft with that stop dropped; Photon error on the destination without `destinationPlace` → 503; one lookup per stop; prompt contains the right range for VN vs JP.
- Acceptance: drafts no longer fail as a whole when Photon fails on some stops; the browser never calls Photon.

## WA-A3 — Destination combobox, budget, entry points (frontend)

- Role: FRONTEND. Dependencies: WA-O1 (works against the frozen DTO with fixtures; the real route arrives with A2).
- Allowed files:
  - new `src/modules/planning/ui/destination-combobox.tsx` (+ test): ≥ 2 characters, ~300 ms debounce, aborts stale requests, keyboard + screen reader like `place-search.tsx`, shows `label`, free text still allowed; calls `GET /api/v1/destinations/suggest`; 503 → quiet "Suggestions unavailable" hint, typing still works.
  - `src/modules/community/ui/draft/**`: use the combobox in the form, send `destinationPlace` when a suggestion is picked (clear it when the text is edited); budget labels **"Low budget" / "Medium" / "Premium"** with the range from `PLAN_DRAFT_BUDGET_RANGES_VND` for `planDraftBudgetScope(countryCode)` (formatted VND, "/person/day", "estimate, flights excluded"); note counter /200.
  - `src/modules/trips/ui/management/trip-form.tsx` (+ test): an optional render slot for the destination input (trips must not import planning); `src/app/trips/new/page.tsx` passes the planning combobox through it.
  - "Plan with AI" entry points: `src/modules/community/ui/explore/discover.tsx` (+ test) and `src/app/discover/page.tsx` (signed-in and feature on; otherwise hidden), `src/modules/trips/ui/directory/trip-directory.tsx` (+ test) and `src/app/trips/page.tsx` (header link when the list is not empty; boolean prop only).
  - `src/test/e2e/plan-draft.spec.ts`: stub `GET /api/v1/destinations/suggest` with `page.route`, pick a suggestion, assert the budget range text; its registration helper also fills **"Confirm password"** (A4 field).
  - new `docs/plans/wa-drafts/a3-docs.md` (text for `docs/13`).
- Required tests: combobox debounce/abort/keyboard/free text/503; budget text switches VN ↔ foreign on pick; `destinationPlace` sent only after a pick; entry links present/absent by flag; existing tests pass.
- Acceptance: no layout regressions at 1440/390 light/dark (Orchestrator screenshots after merge).

## WA-A4 — Sign-in / create-account forms (frontend + registration schema)

- Role: FRONTEND (with the registration schema change). Exclusive owner during WA of `src/modules/identity/**` and the auth pages.
- Allowed files:
  - `src/modules/identity/ui/auth-forms.tsx` (+ tests), `src/modules/identity/ui/auth-shell.tsx`, `src/app/(landing)/_components/auth-modal.tsx`, `src/app/(landing)/@modal/(.)register/page.tsx`, `src/app/(landing)/@modal/(.)login/page.tsx`, `src/app/(auth)/register/page.tsx`, `src/app/(auth)/login/page.tsx`.
  - `src/modules/identity/domain/validation.ts` (+ test): `registerSchema` gains required `confirmPassword`, must equal `password` (refine; error on `confirmPassword`); the service ignores it.
  - Registration bodies in tests only: `src/test/integration/**` (add `confirmPassword` where a test registers through the route/schema) and the registration helpers of `src/test/e2e/{auth-flow,community-flow,expense-flow,landing-flow,plan-flow,publication-flow,trip-flow}.spec.ts` (fill "Confirm password"). Not `plan-draft.spec.ts` (A3).
  - new `docs/plans/wa-drafts/a4-docs.md` (text for `docs/03` register route, `docs/13`).
- Required changes (A-D11, A-D12): "Continue with Google" on the create-account form exactly like sign-in (same flag source `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET`); "Confirm password" field with a client-side match error (no request until it matches); popup sign-in and create-account share one width and one height (the taller form), no internal scrollbar at 1440×900 and 390×844, scroll only below that; same on the full `/login` and `/register` pages.
- Required tests: unit/component for the field, mismatch, Google button both forms, schema refine; do **not** run integration/E2E (Orchestrator after merge).
- Acceptance: switching between sign-in and create account does not change the frame size (Orchestrator measures after merge).

## WA-A5 — Fast realtime connect (backend, realtime)

- Role: BACKEND. Exclusive owner during WA of `src/modules/collaboration/server/realtime-service.ts` and `src/modules/planning/server/itinerary-sync-service.ts`.
- Allowed files: those two (+ their tests), `src/modules/planning/server/date-intent-service.ts` only if needed to ask "is a date operation pending?", `src/app/api/v1/trips/[tripId]/realtime-auth/route.ts`, `src/test/integration/**` (new or extended realtime/date-change tests), `src/test/provider/**` (Liveblocks provider checks), new `docs/plans/wa-drafts/a5-docs.md`.
- Objective: `POST /realtime-auth` measured at 4–10 s on production (plan 30 §8). Add timing logs per step (DB transaction, each Liveblocks call; metadata only), then a fast path: run `syncItinerary` only when the DB says a date operation is pending (or the room/Yjs state is missing), otherwise go straight to `identifyUser`. Keep every M4/M6 correctness guarantee (pending date repair, ban/permission cutovers, missing room creation). The dynamic `import("@/modules/planning…")` in `realtime-service.ts` stays exactly one.
- Required tests: integration — no pending intent → no Liveblocks sync call (spy/mocked client) and credentials issued; pending intent → repaired before credentials (existing date-change tests unchanged and green); missing room → created; full `test:integration`; `test:provider:liveblocks` if the worktree has the env; `test:e2e plan-flow.spec.ts`.
- Stop conditions (extra): the fast path would weaken a documented realtime guarantee (`docs/07-realtime-sync.md`) — stop and report.
- Acceptance: on production (Orchestrator, user's test account) Plan "Connected" < 2 s warm.

## WA-V1 — Verification

- Role: VERIFIER, read-only. Review `82ae465..wave-a/wa` against these contracts and plan 30; gates full, integration, E2E; realtime guarantees; auth form behaviour; no user content in logs.
