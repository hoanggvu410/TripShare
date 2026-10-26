# Task Contracts: AI-01 (B1, B2, F1, E1, V1)

Shared header for every contract below:

- Milestone: AI-01 (AI plan draft). Started before M9 R1 by user decision (2026-10-25) on branch `ai/ai-01`; nothing merges into `main` before R1.
- Baseline: the `ai/ai-01` commit that adds this file (`git log -1 --format=%h -- docs/agents/tasks/ai-01-contracts.md`), on top of `91444c5` (frozen domain contract + `openai@7.32.0`). Parent: `main` @ `883b593`.
- Plan: `docs/plans/29-ai-01-plan-draft-plan.md` (FROZEN 2026-10-25). Section references below (§) point there.
- Branches: `agent/ai-01/<task-id>-<slug>` from the baseline, each in its own worktree under `D:/tripshare-worktrees/`. B1, B2 and F1 run in parallel (group AI-01-P1). Merge order into `ai/ai-01`: B1 → B2 → F1.
- Frozen contracts for all:
  - `src/modules/community/domain/plan-draft.ts` @ `91444c5` (request schema, provider schema, `parseAiPlanDraft`, `buildPlanDraft`, `isPlanDraftUsable`, `regionRadiusKm`, `PlanDraftDto`, `createTripFromDraftSchema`, `planDraftSnapshotSchema`). Read-only for every task; a needed change stops the task (decision request to the Orchestrator).
  - Shared contracts added by the Orchestrator at O1, read-only for every task: `RATE_LIMITS.planDraftHour` (5/hour/user), `planDraftDay` (15/day/user), `planDraftGlobalDay` (100/day, subject `"global"`), `planDraftCreate` (20/hour/user) in `src/shared/http/rate-limit.ts`; `502` in `HttpErrorStatus` (`src/shared/http/errors.ts`).
  - Plan §2 decisions (D2 limits, D3 days, D4 language, D5 no storage, D6 module, D7 entry points, D9 notice text, D12 free tier), §5.2 retry rule, §6.2 `PROVIDER_OPTIONS`, §6.3 routes and error codes.
  - `AGENTS.md` module boundaries; the error envelope in `src/shared/http/errors.ts` (no task edits it).
- Shared docs rule: `docs/01`, `docs/03`, `docs/04`, `docs/05`, `docs/09`, `docs/10`, `docs/13`, `.env.example`, `AGENTS.md` are **not** edited by B1, B2 or F1. Each task writes the exact text and insertion point to its own draft, `docs/plans/ai-01-drafts/<task-id>-docs.md`; the Orchestrator merges them in O2.
- Barrel exception (Orchestrator-approved): B1 and B2 may each add exactly one `export * from "./server/<file>"` line to `src/modules/community/server.ts`. The Orchestrator resolves the one-line merge conflict. Nobody else edits the barrel.
- Forbidden for all: `package.json`, `pnpm-lock.yaml`, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `src/shared/layout/**`, theme tokens, every `.env*` file, M9/M10 work, and every file not listed under the task's Allowed files.
- No task calls a real AI provider. Unit, integration and E2E tests mock `AiProvider` (or the `openai` client inside `ai-client.ts` tests only). Real calls happen only in E1, run by the Orchestrator with the user's key.
- Required for all: `gates` skill mode `full`. Backend tasks also run `corepack pnpm test:integration` against `tripshare_test` (confirm the target first with `node scripts/check-test-db.mjs`; never reset `tripshare_dev`).
- Stop conditions for all: a new dependency; a change to the frozen domain file, a frozen route, error code, permission or limit; writing outside the allowlist; a product decision not recorded in plan 29; a Next.js 16 behavior that differs from the plan (read `node_modules/next/dist/docs/` first).
- Handoff: `docs/agents/handoff-template.md` (commits, changed files, test evidence with commands and results, deviations, risks, decision requests).

## AI-01-B1 — Create a Trip from a snapshot (backend)

- Role: BACKEND
- Dependencies: AI-01-O1
- Parallel group: AI-01-P1
- Objective: one shared function creates a Trip from a `PublicPlanSnapshotV1`; clone uses it unchanged in behavior, and `POST /api/v1/plan-drafts/trips` creates a Trip from a draft snapshot (plan §4, §6.2 rows B1, §6.3 row 2).
- Allowed files:
  - new `src/modules/community/server/snapshot-trip.ts`: `createTripFromSnapshot(transaction, { userId, snapshot, startDate, name, description, destination, currency, coverKey, attribution | null })`, moved verbatim from `clonePublicPlan` (Trip, OWNER `TripMember`, `Place`, `Itinerary` + items, `YjsDocument`)
  - `src/modules/community/server/clone-plan-service.ts` (call the shared function; locking, validation, errors and the returned DTO unchanged)
  - new `src/modules/community/server/plan-draft-trip-service.ts`: `createTripFromDraft(userId, input: CreateTripFromDraftInput)` — actor must be `ACTIVE` (`AUTH_REQUIRED` 401 / `ACCOUNT_DISABLED` 403 as in clone), no attribution, `coverKey` null, `planMode` EDIT, `description` null, `name` = `input.name ?? input.title`
  - `src/modules/community/server.ts` (one export line, barrel exception above)
  - new `src/app/api/v1/plan-drafts/trips/route.ts`: `POST`, `assertSameOrigin`, `requireApiUser`, `enforceRateLimits` with `RATE_LIMITS.planDraftCreate` (subject: user id), `parseJsonBody(request, createTripFromDraftSchema)`, 201 with the same response shape as `POST /api/v1/trips`
  - new `src/test/integration/plan-draft-trip.integration.test.ts`
  - new `docs/plans/ai-01-drafts/b1-docs.md` (text for `docs/03` route, `docs/05` service)
- Frozen: `createTripFromDraftSchema` and `planDraftSnapshotSchema` from the domain file; existing clone route, DTO and errors.
- Required tests:
  - integration (PostgreSQL): a draft creates Trip + OWNER + Places + Itineraries with items + `YjsDocument` whose decoded plan matches the snapshot (days, order, startTime, notes, trip notes); a day with empty `items` is created; no `sourcePublicPlanId`/attribution; `endDate = startDate + days − 1`; unknown place key / bad order / 8 days → 400 `VALIDATION_ERROR` and nothing written; disabled user 403; unauthenticated 401; cross-origin POST 403 `INVALID_ORIGIN`.
  - regression: every existing test in `src/test/integration/clone-plan.integration.test.ts` and `public-plan.integration.test.ts` passes **without edits**.
- Stop conditions (extra): the move cannot stay verbatim (e.g. clone's lock order would change).
- Acceptance:
  - Clone behavior, SQL lock order and responses are unchanged (diff of `clone-plan-service.ts` is a call into `snapshot-trip.ts`).
  - A draft Trip is indistinguishable from a manually created Trip except for its content; it opens in `/trips/[id]/plan` and is editable in realtime.

## AI-01-B2 — Generate a draft (backend)

- Role: BACKEND
- Dependencies: AI-01-O1
- Parallel group: AI-01-P1
- Objective: `POST /api/v1/plan-drafts` turns a `planDraftRequestSchema` body into a `PlanDraftDto` through `AiProvider` + Photon, with limits, retry and error mapping exactly as plan §4, §5.2–§5.4, §6.2, §6.3.
- Exclusive owner during AI-01 of: `src/shared/env/schema.ts`, `src/shared/env/server.ts`.
- Allowed files:
  - new `src/modules/community/server/ai-client.ts`: `AiJsonSchema`, `AiProvider`, `PROVIDER_OPTIONS` (rows of plan §6.2 table, all 5 `AI_PROVIDER` values), `createOpenAiCompatibleProvider(config)`, `getAiProvider()`; the only file that imports `openai`
  - new `src/modules/community/server/plan-draft-prompt.ts`: fixed system prompt (§5.3 rules 1–10, few-shot from the Đà Lạt sample in `scripts/sample-plans-data.mjs` converted to the §5.2 schema) and the user-message builder (validated request as JSON)
  - new `src/modules/community/server/plan-draft-service.ts`: `generatePlanDraft(userId, input, provider = getAiProvider())`; uses only `AiProvider`, `parseAiPlanDraft`, `buildPlanDraft`, `isPlanDraftUsable` and `geocodeQuery`
  - `src/modules/community/server.ts` (one export line, barrel exception above)
  - `src/modules/planning/server/place-search-service.ts`: add `geocodeQuery(query, bias?)` without Trip access and return the feature `extent` mapped to `GeoExtent` when present (verify Photon's extent element order against a real response fixture); `searchPlaces` and its DTO unchanged
  - `src/shared/env/schema.ts`, `src/shared/env/server.ts`, `src/shared/env/environment.test.ts`: `aiEnvironmentSchema` with `AI_API_KEY`, `AI_PROVIDER` (default `gemini`), `AI_BASE_URL`, `AI_MODEL` (`custom` requires both URL and model), `getAiEnvironment()`, `isPlanDraftEnabled()`
  - new `src/app/api/v1/plan-drafts/route.ts` (`POST`, `maxDuration = 300`, same-origin, `requireApiUser`, `enforceRateLimits` with `planDraftHour` + `planDraftDay` (subject: user id) and `planDraftGlobalDay` (subject `"global"`) before any upstream call)
  - colocated unit tests: `ai-client.test.ts`, `plan-draft-prompt.test.ts`, `plan-draft-service.test.ts`, additions to `place-search-service.test.ts` (trimmed Photon fixtures inline), new `src/app/api/v1/plan-drafts/route.test.ts` (unit with mocks, pattern of `src/app/api/health/route.test.ts`; amendment 1)
  - new `docs/plans/ai-01-drafts/b2-docs.md` (text for `docs/03`, `docs/04` provider data flow, `docs/05`, `docs/09`, `docs/10` four `AI_*` variables + free-tier limits, `.env.example`)
- Frozen: request/response shapes; error codes `VALIDATION_ERROR` 400, `DESTINATION_NOT_FOUND` 422, `RATE_LIMITED` 429 (existing), `AI_DRAFT_FAILED` 502, `AI_UNAVAILABLE` 503, `GEOCODING_UNAVAILABLE` 503; retry at most once on JSON/zod failure (the `issue` from `parseAiPlanDraft` goes into the retry message), one rate-limit count per request; `finish_reason === "length"` is not retried.
- Required tests (no network):
  - `plan-draft-service`: success; `DESTINATION_NOT_FOUND` without any provider call; `NOT_FOUND`/`TOO_FAR` dropped; radius with/without extent; emptied day → `emptyDays`, still 200; below 50% → 502; JSON/zod error then success → 200 with exactly 2 provider calls and 1 rate-limit count; two failures → 502; limits consumed before Photon/AI; logs never contain `note` or `destination`.
  - `ai-client` (fake `openai` client): `length` → 502; refusal / `content_filter` → 502; `RateLimitError`, `APIConnectionError` (incl. timeout), status ≥ 500 → 503; missing key → 503 and `isPlanDraftEnabled()` false; per `AI_PROVIDER`: `response_format` (`json_schema` vs `json_object`), parameters (`max_tokens` vs `max_completion_tokens`, `temperature` sent or not, reasoning value), default base URL, `AI_BASE_URL` override; empty `content` treated as a JSON error.
  - prompt: system text is identical across calls (snapshot), contains the "JSON only" rule and the word "json", and the few-shot example passes `aiPlanDraftSchema`.
  - route (integration or unit with mocks): 401, 403 `ACCOUNT_DISABLED`, 403 `INVALID_ORIGIN`, 400, 429 with `Retry-After`.
- Stop conditions (extra): a provider row of §6.2 turns out wrong in a way that changes the interface.
- Amendments (Orchestrator, 2026-10-25, after the first B2 handoff):
  1. `src/app/api/v1/plan-drafts/route.test.ts` added to Allowed files.
  2. Resolved stop condition "Photon has no `extent`": Photon returned Đà Lạt as an OSM node (`osm_type: "N"`, `place=city`) without `extent`. Plan §5.4 already covers this (no `extent` → `regionRadiusKm(null)` → 30 km floor; values tuned in E1), so B2 implements §5.4 as written; the domain file stays frozen. B2 may make up to 3 more manual Photon requests (e.g. `Lam Dong`, `Ha Giang`, `Hakone`) to find a feature with `extent` and confirm its element order for the fixture; if none has one, map the README order `[minLon, maxLat, maxLon, minLat]` and mark it unverified in the handoff.
  3. `test:integration` is not run by B2 (B1 owns the test database during AI-01-P1); the Orchestrator runs it after merge.
- Acceptance:
  - `plan-draft-service.ts` does not import `openai`; switching provider is env-only.
  - Missing `AI_API_KEY` hides the feature completely (`isPlanDraftEnabled()` false, route 503).
  - The browser never calls the AI provider or Photon.

## AI-01-F1 — Plan draft UI (frontend)

- Role: FRONTEND
- Dependencies: AI-01-O1 (works against the frozen DTO with typed fixtures; real routes arrive with B1/B2)
- Parallel group: AI-01-P1
- Objective: users fill the request form, wait, review the draft on a day list and map, regenerate or edit the request, and create a Trip from it (plan §4, §6.4).
- Allowed files:
  - new `src/app/trips/new/draft/page.tsx` (+ `loading.tsx` if needed): `requireCurrentUser`; `isPlanDraftEnabled()` from `@/shared/env/server` false → `notFound()`. That function lands with B2, so F1 builds and tests the `community/ui/draft/**` components first, then rebases onto `ai/ai-01` after B2 merges and wires the page and the entry links (F1 merges last); no stub, no edit to `src/shared/env/**`
  - new `src/modules/community/ui/draft/**` (form, preview, create dialog, client adapter, colocated tests)
  - new `src/modules/community/ui/detail/plan-snapshot-view.tsx`; `src/modules/community/ui/detail/public-plan-detail.tsx` (render through the new view, output unchanged) and its tests
  - `src/app/trips/new/page.tsx` and `src/modules/trips/ui/management/trip-form.tsx` (a "Plan with AI" link, shown only when the page passes `planDraftEnabled`)
  - `src/app/trips/page.tsx` and `src/modules/trips/ui/directory/trip-directory.tsx` (+ test): the same link in the empty state; `trips/ui` receives a boolean prop only, no `community` import
  - new `src/test/e2e/plan-draft.spec.ts` (`page.route` returns a `PlanDraftDto` fixture for `POST /api/v1/plan-drafts`; the Trip is created through the real B1 route once merged)
  - new `docs/plans/ai-01-drafts/f1-docs.md` (text for `docs/13`)
- Frozen: `PlanDraftDto`, request schema limits (1–7 days, 1–5 interests, note ≤ 500), route paths and error codes, D9 notice text verbatim: "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note."; UI-02 theme tokens and shared primitives (use, do not change).
- Required tests: form validation; waiting state with cancel (AbortController); errors 422 (destination field), 429 (wait time from `Retry-After`), 502 ("Try again"), 503; preview shows dropped places, empty days and uncovered interests; create dialog posts and redirects; `PublicPlanDetail` renders as before; E2E above; screenshots of form, waiting, preview and errors at 1440 and 390, light and dark (Playwright MCP).
- Stop conditions (extra): a shared primitive or theme token must change; the preview needs data not in `PlanDraftDto`.
- Acceptance:
  - Form and preview are keyboard and screen-reader usable; the D9 notice sits directly under the note field.
  - The draft survives a reload through `sessionStorage` (every access in try/catch) and is never sent anywhere except `POST /api/v1/plan-drafts/trips`.
  - No entry point is visible when the feature is disabled.

## AI-01-E1 — Prompt evaluation (Orchestrator, after B1, B2, F1 merge)

- Run plan §5.5 with 13 fixed requests on at least two models from D1, free-tier key only (D12); stop for the day when the quota runs out, never enable paid.
- Requires the user's key, provided in a way the user approves (not by reading a local env file without consent).
- Records per model in plan §10: day-count accuracy, JSON valid first try / after retry, 7-day case not cut, geocode hit rate, `TOO_FAR` rate, interest coverage, latency, token usage; final D1, radius and 50% threshold.

## AI-01-B2-R1 — Geocoding and provider remediation after E1 run 2

- Role: BACKEND. Dependencies: E1 run 2 (plan 29 §10, commit `2867773`). User approved 2026-10-26.
- Baseline: `ai/ai-01` @ `2867773`. Branch: `agent/ai-01/b2-draft-generation` fast-forwarded to it.
- Objective: fix the three `TOO_FAR` root causes and the fast Gemini 503s found in E1 run 2, inside plan §5.4 tuning; the frozen domain file stays unchanged (use `buildPlanDraft`'s optional `radius` argument, `regionRadiusKm`, `distanceKm`).
- Allowed files: `src/modules/planning/server/place-search-service.ts` (+ `.test.ts`), `src/modules/community/server/plan-draft-service.ts` (+ `.test.ts`), `src/modules/community/server/ai-client.ts` (+ `.test.ts`), `docs/plans/ai-01-drafts/b2-docs.md`.
- Required changes:
  1. **Candidates, not the first hit.** Planning exposes the up-to-5 usable Photon features (same request and Data Cache as today), each with `extent` (mapped to `GeoExtent` shape) and a coarse place kind derived from `osm_key`/`osm_value`/`type`: `region` (state, province, region, county, boundary relations), `city` (city, town, municipality, village-level settlements count as `locality`), `locality`, or `other`. `searchPlaces` and its DTO stay unchanged.
  2. **Destination choice.** From the candidates pick, in order: the first `region`/`city` with `extent`; else the first `region`/`city`; else the first candidate. (Fixes "Bangkok" → Indonesian village.)
  3. **Radius by kind when there is no extent.** Pass `radius` to `buildPlanDraft`: `DEFAULT_REGION_RADIUS` normally; when the chosen destination has no `extent` and is a `region`, use `{ ...DEFAULT_REGION_RADIUS, floorKm: 150 }`. Keep the numbers as named constants. (Fixes Hà Giang.)
  4. **Stop choice.** For each stop, take the first candidate within the destination radius (`distanceKm`); only if none is inside, return the first candidate so `buildPlanDraft` still reports `TOO_FAR`. Same for the `name` fallback, which runs only when `searchQuery` returns no candidate at all or none inside the radius. Pacing (`GEOCODE_PACING`) unchanged: one request at a time. (Fixes "Đại Nội Huế".)
  5. **Displayed destination** = the user's trimmed `destination` text, not the geocoder's local name (no more "東京都").
  6. **Provider 5xx retry.** In `ai-client.ts`, an `APIError` with `status` ≥ 500 (not a timeout, not 429, not a connection error) is retried once after 2 s; still failing → 503 `AI_UNAVAILABLE`. Log each attempt as today. Timeouts and 429 are not retried, so the worst case stays inside `maxDuration`.
- Required tests (no network): Bangkok-like fixture (village first, city with extent third) picks the city; region without extent gets the 150 km floor; a stop whose first candidate is far but third is inside picks the third; all far → `TOO_FAR`; name fallback only after no in-radius candidate; displayed destination equals input; 503 then success → one retry and success; 503 twice → 503; 429 and timeout → no retry. Existing tests keep passing (update only those that asserted first-hit behavior, and say which).
- Do not run `test:integration`/`test:e2e`; no real AI or Photon calls. Gates: typecheck, lint, format, unit, client boundary, exception count.
- Stop conditions: the frozen domain file would need a change; Photon features lack the fields needed for the place kind.

## AI-01-V1 — Verification

- Role: VERIFIER, read-only.
- Review `91444c5..ai/ai-01` against these contracts and plan 29: gates `full`, integration, E2E; no user content in logs; feature hidden without `AI_API_KEY`; `plan-draft-service.ts` free of `openai`; clone regression; module-exception count still 1 per file; no new dependency beyond `openai@7.32.0`.
