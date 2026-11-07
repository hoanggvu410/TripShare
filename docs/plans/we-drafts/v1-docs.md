# WE-V1 notes (verifier, 2026-11-07)

Diff: main (8566ed8)..wave-e/we (2a153a4), 29 files. package.json / lockfile / prisma untouched.

## Commands
- typecheck exit 0; lint exit 0; format:check exit 0 (all files Prettier style)
- vitest run --maxWorkers=2 exit 0: 106 files, 976/976
- check-client-boundary exit 0: 59 client entries, 0 server leak(s)
- git diff --check main..wave-e/we exit 0
- check-test-db: host=localhost db=tripshare_test

## Static checks
- openai imported only in community/server/ai-client.ts (+ its test).
- locationIqCandidates called only in place-search-service.ts:401 (geocodeCandidates) and provider eval test.
- searchPlaces / suggestDestinations unchanged (Photon).
- Dynamic import("@/modules/planning: realtime-service.ts:316 = 1, trip-service.ts:129 = 1 (AGENTS.md line numbers 191/171 stale, pre-existing).
- No-key test: geocode-routing.test.ts:92.

## Findings so far (minor)
- pacing 550 ms value not asserted by a test (tests override GEOCODE_PACING).
- bad LOCATIONIQ_BASE_URL makes getLocationIqEnvironment throw inside geocodeCandidates even without a key -> draft 500 (same pattern as GEOCODING_BASE_URL).

## Integration / E2E (BLOCKED, environment)
- check-test-db exit 0 (config only), but `corepack pnpm test:integration` exit 1: 21/21 files, 236 failed / 19 skipped of 255, every failure `connect ECONNREFUSED 127.0.0.1:5432` / `::1:5432`. Node TCP probe to 127.0.0.1:5432: ECONNREFUSED; `docker ps`: Docker Desktop engine not running. Not code-caused; not rerun.
- E2E plan-draft.spec / assistant-flow.spec not run (need the DB).
- `corepack pnpm build` exit 0, "Compiled successfully in 21.0s".

## Review notes
- Fallback timing: falls back only when the failure came back <= 10 s (AI_SERVER_ERROR_RETRY.maxFailedAfterMs); timeouts (90 s) never fall back (test ai-client.test.ts:778). Worst case per generateJson with 1 fallback: 10 + 10 + 2 + 90 = 112 s; draft worst (dest lookup ~11 s + 2 calls) ~ 235 s < 300. With the env max of 3 fallbacks: ~132 s per call, ~275-285 s: inside 300 s but thin margin.
- Assistant (maxDuration 120, 60 s timeout): 1 fallback adds up to 10 s before the stream opens (82 s worst vs 72 s before).

## Orchestrator follow-up (2026-11-07)

- m1 fixed: `locationIqEnabled()` in `place-search-service.ts` treats a broken `LOCATIONIQ_*` setting as off (Photon) and logs `env:locationiq`; test in `geocode-routing.test.ts`.
- m2 fixed: `plan-draft-service.test.ts` asserts the production `GEOCODE_PACING.intervalMs` of 550 ms on a fresh module.
- m3 accepted, documented: production uses one fallback (≈112 s worst case per AI call); with the env maximum of 3 the worst case is ≈280 s per draft, still under maxDuration 300 s. Keep `AI_FALLBACK_MODELS` to one or two ids.
- Integration and E2E: rerun after the user starts Docker (results below).
- 2026-11-07, after the user started Docker: `corepack pnpm test:integration` 21 files, 253/255 (2 failures in `itinerary-hint.integration.test.ts`, WA-F2 lock tests, first run after the database started; no Wave E code involved); that file alone: 13/13 passed. `corepack pnpm test:e2e src/test/e2e/plan-draft.spec.ts` 1 passed; `corepack pnpm test:e2e src/test/e2e/assistant-flow.spec.ts` 2 passed. With the verifier's clean static review and gates, V1 is PASS (Orchestrator, from these observed runs).
