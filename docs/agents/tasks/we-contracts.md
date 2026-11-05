# Task Contracts: Wave E (O1, B1, B2, F1, E1, V1, O2)

## Shared header (applies to every task below)

- Milestone: Wave E / PERF-01, plan `docs/plans/34-wave-e-faster-ai-drafts-plan.md` (must be FROZEN by the user before O1 starts). Parent: `main`.
- Branch/worktree: one branch `wave-e/we` in `D:/tripshare-worktrees/wave-e` (create from `main`; `corepack pnpm install --frozen-lockfile`; the user copies **both** `.env.local` and `.env.test.local` in; check with `node scripts/check-test-db.mjs`). Tasks run **sequentially**: O1 → B1 → B2 → F1 → E1 → V1 → O2.
- Frozen contracts (read-only after O1; a needed change stops the task with a decision request): plan 34 §2 (E-D1…E-D11), §4.1 (env names, rate limit), §4.2 (`locationIqCandidates` / `mapLocationIqResult` signatures and request parameters), §4.3 (routing order in `geocodeCandidates`, `withinKm`, pacing 550 ms, log fields), §4.4 (`openrouter` provider row, `models`, headers, `servedModel`).
- Forbidden for all (unless the block owns it): `package.json`, lockfile, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, `vitest*.mts`, `next.config.js`, theme tokens, `src/shared/layout/**`, `src/auth.ts`, shared docs `docs/0x`, runbooks.
- No new dependency; no migration. `openai` stays imported only in `src/modules/community/server/ai-client.ts`. LocationIQ is called only from `src/modules/planning/server/locationiq-client.ts`, through `geocodeCandidates`. `searchPlaces` and `suggestDestinations` keep Photon.
- Never read `.env*` files (the guard hook blocks it). Keys reach code only through `process.env` (Next, or the repo's provider-test config that loads the local env file). Never print a key or a query in a log, a test or a handoff.
- Real LocationIQ / OpenRouter calls only in O1 (3 fixture recordings) and E1, and E1 only after the user agrees.
- Test database: one task at a time; `node scripts/check-test-db.mjs` before integration/E2E; Vitest `--maxWorkers=1` or 2; E2E one or two spec files per command (the dev machine blue-screens under heavy load). After any change to a shared DTO or log shape, rerun the FULL integration suite.
- Start by reading only: `docs/agents/STATUS.md`, `docs/agents/REPO-MAP.md` (after `node scripts/repo-map.mjs --check`), plan 34 TL;DR + §2 + §3 + your §4 subsection + your §6 test list, this block.
- Gates before handoff: `gates` skill quick mode (typecheck, lint, format, unit, client boundary, module-exception count 1/1), plus the commands named in the block.
- Shared docs are written only by O2; other tasks put doc text + insertion point in `docs/plans/we-drafts/<id>-docs.md` if needed.
- Stop conditions: a new dependency; a change to a frozen contract, route, error code or permission; writing outside the allowlist; a product decision not in plan 34; LocationIQ or OpenRouter behaving differently from plan 34 §3.
- Handoff: `docs/agents/handoff-template.md`, ≤ 40 lines plus one table; long evidence in `docs/plans/we-drafts/<id>-handoff.md`. Every "PASS" names the command and its observed result. Commits: `feat(we-<id>): …`, explicit paths only, end with the attribution line from the session's system-reminder.

## WE-O1 — Contracts and real fixtures (ORCHESTRATOR-owned)

- Dependencies: plan 34 FROZEN; the user has renamed the token to `LOCATIONIQ_API_KEY` in `.env.local`.
- Allowed files: `src/shared/env/schema.ts`, `src/shared/env/server.ts` (+ tests), `.env.example`; `src/shared/http/rate-limit.ts` (one entry); `src/modules/community/server/ai-client.ts` (only the `AiProviderName` list if it lives there); new `src/test/provider/locationiq-fixtures.provider.test.ts` (records 3 responses: "Hội An", "Chùa Cầu, Hội An" with bias, one 404) and the saved `src/modules/planning/server/__fixtures__/locationiq-*.json` (no key, no `licence`).
- Acceptance: env tests for `LOCATIONIQ_API_KEY`, `LOCATIONIQ_BASE_URL`, `openrouter`, `AI_FALLBACK_MODELS` (≤ 3, comma list); the bounding-box order confirmed from a real response and written in the handoff; gates quick green.

## WE-B1 — LocationIQ client and routing (BACKEND)

- Dependencies: WE-O1.
- Allowed files: new `src/modules/planning/server/locationiq-client.ts` (+ test); `src/modules/planning/server/place-search-service.ts` (`geocodeCandidates` routing only; `searchPlaces`, `suggestDestinations` unchanged) (+ test); `src/modules/community/server/plan-draft-service.ts` (pacer rename, 550 ms, `withinKm`, error streak, `geocodeSources`) (+ test); existing tests that construct `geocodeCandidates` fakes.
- Required: plan 34 §4.2–§4.3 exactly.
- Acceptance: §6 "B1" tests pass; existing plan-draft, assistant and place-search tests pass; full integration suite once; gates quick green.

## WE-B2 — OpenRouter provider (BACKEND)

- Dependencies: WE-B1.
- Allowed files: `src/modules/community/server/ai-client.ts` (+ test).
- Required: plan 34 §4.4 exactly; `generateJson` and `streamChat` both send `models` when configured; headers; `servedModel` in both logs.
- Acceptance: §6 "B2" tests pass; existing ai-client, plan-draft and assistant tests pass; gates quick green.

## WE-F1 — Attribution and waiting copy (FRONTEND)

- Dependencies: WE-B2.
- Allowed files: `src/modules/community/ui/draft/plan-draft-preview.tsx`, `plan-draft-waiting.tsx` (+ tests); `src/modules/community/ui/assistant/assistant-panel.tsx` (+ test).
- Required: plan 34 §4.5; existing tokens and link styles; no new shared primitive.
- Acceptance: §6 "F1" tests pass; `plan-draft` and `assistant-flow` E2E pass; screenshots of the draft preview and an assistant answer with cards at 1440 and 390 (light and dark).

## WE-E1 — Real-service evaluation (ORCHESTRATOR; needs the user's go)

- Dependencies: WE-F1; the user has OpenRouter credit and the key in the local config (`AI_PROVIDER=openrouter`, `AI_API_KEY`, `AI_MODEL`, `AI_FALLBACK_MODELS`) and `LOCATIONIQ_API_KEY`.
- Allowed files: new `src/test/provider/geocoder-eval.provider.test.ts` + `src/test/provider/fixtures/geocode-reference.json`; `docs/plans/we-drafts/e1-results.md`.
- Required: plan 34 §4.6 measurements and pass criteria; per-case numbers; a forced-fallback run (primary set to an id that errors) proving the fallback chain works with the same request parameters.
- Acceptance: criteria met, or a written decision request to the user (no model or provider change without the user).

## WE-V1 — Independent verification (VERIFIER, read-only for source)

- Dependencies: WE-E1.
- Scope: diff `main..wave-e/we` against plan 34 §2, §4, §6 and this file; plan 34 §6 "V1" list. Run heavy suites one at a time; write notes to `docs/plans/we-drafts/v1-docs.md` as you go.
- Output: PASS/FAIL with findings by severity, each with file:line and the command that showed it.

## WE-O2 — Docs and release (ORCHESTRATOR)

- Dependencies: WE-V1 PASS; the user's env and OpenRouter steps in plan 34 §7.
- Work: plan 34 §8 docs; results in plan 34; merge `wave-e/we` into `main`; push only after telling the user it deploys; smoke per plan 34 §7; `plan-closeout`.
