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

## Follow-up after Wave A deploy (2026-11-01, plan 30 §10)

Baseline: `main` @ `78cf780` plus the commit that adds this section. Same shared header as above (forbidden files, no new dependency, no `.env*` access, explicit staging, `Co-Authored-By` trailer from the commit hook text, handoff template). Branches `wa-f1/auth-polish` and `wa-f2/sync-lock`, merge order F2 → F1, no file overlap.

### WA-F1 — Sign-in / create-account popup: one stable frame, no scrolling (frontend)

- Role: FRONTEND. Exclusive owner of `src/modules/identity/**` and the auth pages in this task.
- User request (2026-11-01): the two forms must look like the same card. The left photo must not change size or position when switching. Create account is longer than sign-in and scrolls; rearrange it so everything shows without a scrollbar. Switching should change only a few fields. Shorten copy: drop "Plan your next trip / Make an account, then send the link to your group." and use **"Create account"** as the heading; drop "Sign in to pick up where your group left off." (sign-in keeps the heading "Welcome back").
- Root cause found: `AuthTicket` (`src/modules/identity/ui/auth-shell.tsx`) gives the left photo column `min-h-[40rem]` (640 px) and the frame `min-h-[min(50rem,…)]`, while `AuthModal` (`src/app/(landing)/_components/auth-modal.tsx`) has `max-h-[calc(100dvh-2rem)] overflow-y-auto`. On a laptop-height viewport the whole card (photo included) scrolls and the photo follows the content height.
- Allowed files: `src/modules/identity/ui/{auth-forms,auth-shell}.tsx` (+ tests), `src/app/(landing)/_components/auth-modal.tsx` (+ test), `src/app/(landing)/@modal/(.)login/page.tsx`, `src/app/(landing)/@modal/(.)register/page.tsx`, `src/app/(auth)/login/page.tsx`, `src/app/(auth)/register/page.tsx`, `src/test/e2e/landing-flow.spec.ts`, and any other `src/test/e2e/*.spec.ts` only where a test asserts a text this task removes. New `docs/plans/wa-drafts/f1-docs.md`.
- Required behaviour:
  1. **Fixed frame:** one explicit frame height for both modes (not `min-h`), e.g. `h-[min(36rem,calc(100dvh-2rem))]`, and the left photo column `min-h-0` filling the frame with `object-cover` — identical box, crop and text position in both modes and at every state (errors, loading). The photo never scrolls or resizes.
  2. **Same skeleton:** tabs, heading and the first field row at the same y in both modes; the primary button and "Continue with Google" at the same y too. Create account uses two-column rows from `sm` up (`Your name | Email`, `Password | Confirm password`), sign-in keeps single full-width rows in the same slots; the password-length hint goes into the field's placeholder or `aria-describedby` text without taking its own row; the "Forgot password?" link of sign-in sits where register has nothing that moves the layout.
  3. **Copy:** headings "Welcome back" and "Create account"; no visible subtitle. Keep a screen-reader-only description so Radix `Dialog` does not warn about a missing description.
  4. **No scrolling:** no scrollbar in the popup (or on the full `/login`, `/register` pages) at 1280×680, 1366×657, 1440×900, 1920×950, 390×844, light and dark. Below the height where it cannot fit, the form column (not the photo) may scroll.
  5. Everything from A-D11/A-D12 stays: Google button on both, Confirm password with its client check, the server schema.
- Required tests: component tests for the new structure and copy; a Playwright check in `landing-flow.spec.ts` that, at 1280×680 and 390×844, sign-in and create-account have identical popup box size, identical photo box size, no vertical scrollbar (`scrollHeight <= clientHeight` on the dialog and the form column) — run only that spec yourself (`corepack pnpm exec playwright test src/test/e2e/landing-flow.spec.ts`; the worktree needs env files, otherwise write and typecheck it and say so), plus the measurements table (viewport × mode → frame size, photo size, scrolls?) in the handoff.
- Stop conditions: the form cannot fit 1280×680 without removing a field; a shared primitive or theme token must change.

### WA-F2 — Stop the routine sync from blocking Plan connects (backend, realtime)

- Role: BACKEND. Exclusive owner of `src/modules/planning/server/itinerary-sync-service.ts`, `src/modules/collaboration/server/realtime-service.ts`, `src/app/api/v1/trips/[tripId]/itinerary-sync/route.ts` and `src/app/api/v1/liveblocks/webhook/route.ts` in this task.
- Evidence (plan 30 §10): `SyncHintController` (`src/modules/planning/ui/sync-hint-controller.tsx`) POSTs `/itinerary-sync` right after every Plan connect; that route runs the full `syncItinerary` (~4–5 s measured on production), holding the per-Trip advisory lock, so the next `realtime-auth` of the same Trip waited 2.5–3.7 s in `db.lock`. A group opening Plan together serializes.
- Objective: a Plan connect and a routine hint must not wait on, or hold, the advisory lock unless there is real work to do.
- Required changes:
  1. **Lock-free "nothing to persist" shortcut for the hint** (`POST /itinerary-sync`, and the webhook for no-op events): keep the plan-access check for the caller (`requirePlanAccess`, no lock), then run the same read-only evidence as `connectFallbackReason` without taking the lock (quarantine, room, Yjs state, pending/forged date intent, ACL, Yjs calendar vs SQL, stored snapshot == current Yjs). No reason found → respond 200 as a successful sync without taking the lock; any reason or a failed check → the unchanged full `syncItinerary` (same lock, retries). The webhook has no caller user: same shortcut without the access check.
  2. **Shorter lock hold in the full sync:** in `syncOnce`, run independent Liveblocks reads in parallel (quarantine/canonical room reads, Yjs read, date-intent read) where that cannot change behaviour; keep every write ordered as now.
  3. **Observability:** one metadata-only log line per hint (`realtime_hint`: path `fast|full`, reason, totalMs, steps), like `realtime_auth`; no ids or content.
  4. Keep every guarantee in `docs/07-realtime-sync.md` and plan 30 A5: pending date repair, quarantine recovery, missing-room creation, ACL repair, fail-closed calendar mismatch, forged intent rejection. The dynamic `import("@/modules/planning…")` count stays 1 in each of `collaboration` and `trips`.
- Required tests: integration — hint with nothing to do takes no advisory lock and writes nothing to Liveblocks; hint with each reason (pending intent, ACL drift, stale read model, missing room, quarantine) falls back to the full sync and repairs; while a (mocked-slow) full sync holds the lock, a concurrent `realtime-auth` for a Trip that needs no repair is not blocked on the shortcut path of the hint; webhook no-op event answers 204 without the lock; the existing realtime/date-change/permission-cutover tests unchanged and green. Run `test:integration`, `test:provider:liveblocks` and `playwright test src/test/e2e/plan-flow.spec.ts` (this worktree has env files; confirm with `node scripts/check-test-db.mjs`; port 3000 free).
- Acceptance (Orchestrator, production, user's test account after deploy): two browser contexts opening the same Trip's Plan within a second reach "Connected" without `db.lock` waits above ~200 ms in the logs; single-user "Connected" ≤ ~3 s.
- Stop conditions: the shortcut would skip a repair that the full sync does today.

## WA-V1 — Verification

- Role: VERIFIER, read-only. Review `82ae465..wave-a/wa` against these contracts and plan 30; gates full, integration, E2E; realtime guarantees; auth form behaviour; no user content in logs.
