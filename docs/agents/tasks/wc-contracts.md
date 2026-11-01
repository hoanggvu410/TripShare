# Task Contracts: Wave C (O1, B1, B2, F1, F2, E1, V1, O2)

## Shared header (applies to every task below)

- Milestone: Wave C / AI-02, plan `docs/plans/32-wave-c-ai-assistant-plan.md` (READY 2026-11-02; must be FROZEN by the user, including Appendix A, before O1 starts). Parent: `main`.
- Branch/worktree: one branch `wave-c/wc` in `D:/tripshare-worktrees/wave-c` (create from `main`; run `corepack pnpm install --frozen-lockfile`; the user copies the env files in). Tasks run **sequentially**: O1 → B1 → B2 → F1 → F2 → E1 → V1 → O2. Each starts from the previous task's last commit.
- Frozen contracts (read-only after O1; a needed change stops the task with a decision request): plan 32 §2 (C-D1…C-D18), §4.1 domain (`assistant.ts`, including `AssistantTripContext`), §4.2 rate limits, §4.3 `AiProvider.streamChat` signature, the `assistantSystemPrompt(today, trip)` signature, `startAssistantReply`/`AssistantDependencies` signatures and the NDJSON event shapes (§4.4), the route path `POST /api/v1/assistant/chat`, Appendix A text (as approved by the user). Error codes: `AUTH_REQUIRED` 401, `ACCOUNT_DISABLED` 403, `INVALID_ORIGIN` 403, `FORBIDDEN` 403, `TRIP_NOT_FOUND` 404, `VALIDATION_ERROR` 400, `INVALID_JSON` 400, 413 (body too large, existing), `RATE_LIMITED` 429, `AI_UNAVAILABLE` 503.
- Forbidden for all (unless the block owns it): `package.json`, lockfile, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, `vitest*.mts` (O1 owns `vitest.ai-eval.config.mts`), theme tokens, `src/shared/layout/**`, `src/shared/ui/**`, every `.env*` file, every module other than `community` (exception: none; `trips` and `planning` are imported, never edited).
- No new dependency. No migration. No tool/function calling. `openai` stays imported only in `src/modules/community/server/ai-client.ts`.
- Real AI provider calls only in E1, and only after the user agrees (they spend the free-tier quota).
- Test database: one task at a time (tasks are sequential). `node scripts/check-test-db.mjs` before any integration/E2E run; port 3000 free before E2E. Cap Vitest with `--maxWorkers=2`; one heavy job at a time (the dev machine crashed under parallel suites).
- Start by reading only: `docs/agents/STATUS.md`, `docs/agents/REPO-MAP.md` (after `node scripts/repo-map.mjs --check`), plan 32 TL;DR + §2 + your §4 subsection + your §6 test list, this block. Next.js 16: read `node_modules/next/dist/docs/01-app/02-guides/streaming.md` ("Streaming in Route Handlers") before writing the route.
- Gates before handoff: `gates` skill quick mode (typecheck, lint, format, unit, client boundary, module-exception count 1/1), plus the commands named in the block.
- Shared docs (`docs/0x`, runbooks) are written only by O2; other tasks put doc text + insertion point in `docs/plans/wc-drafts/<id>-docs.md` if needed.
- Stop conditions: new dependency; change to a frozen contract, route, error code or permission; writing outside the allowlist; a product decision not in plan 32; Next.js 16 behaviour that differs from its docs.
- Handoff: `docs/agents/handoff-template.md`, ≤ 40 lines plus one table; long evidence in `docs/plans/wc-drafts/<id>-handoff.md`. Every "PASS" names the command and its observed result. Commits: `feat(wc-<id>): …`, explicit paths only, end with the attribution line from the session's system-reminder. Never push.

## WC-O1 — Frozen contracts (ORCHESTRATOR-owned; may be run by an agent acting for the Orchestrator)

- Dependencies: plan 32 FROZEN with Appendix A approved.
- Allowed files: new `src/modules/community/domain/assistant.ts` + `assistant.test.ts` (§4.1, all exports including `AssistantTripContext`, `ASSISTANT_TRIP_*`, `normalizePlaceName`, `distanceMeters`); `src/shared/http/rate-limit.ts` (§4.2, three entries); `src/modules/community/server/ai-client.ts` (only: `AiChatMessage`, the `streamChat` signature on `AiProvider`, a placeholder implementation throwing `new Error("streamChat: implemented in WC-B1")` with `// WC-B1 replaces this placeholder.`); existing test files that build a fake `AiProvider` (add `streamChat: vi.fn()`; currently `src/app/api/v1/plan-drafts/route.test.ts`, `src/modules/community/server/plan-draft-service.test.ts`, plus any `tsc` reports); `vitest.ai-eval.config.mts` (`include: ["src/test/provider/*-eval.provider.test.ts"]`).
- Acceptance: §4.1 unit tests pass; all existing unit tests pass; typecheck/lint/format clean; client boundary 0 leaks.

## WC-B1 — Streaming chat backend, no trip (BACKEND)

- Dependencies: WC-O1.
- Allowed files: `ai-client.ts` (replace the placeholder: `streamChat` per §4.3, shared retry helper, `ASSISTANT_REQUEST_TIMEOUT_MS`, `ai_stream` log) + `ai-client.test.ts`; new `community/server/assistant-knowledge.ts` (Appendix A verbatim), `assistant-prompt.ts` (+ test; signature `assistantSystemPrompt(today, trip)`, ignore `trip` until B2 except the type), `assistant-service.ts` (+ test; `startAssistantReply`, `toNdjsonStream`, constants); `community/server.ts` (one export line); new `src/app/api/v1/assistant/chat/route.ts`; new `src/test/integration/assistant-route.integration.test.ts`.
- Required: §4.3–§4.4 exactly (order: origin → user + body → provider (503) → user limits → global limit → start; 503 before streaming has no NDJSON body; route re-throws `AI_UNAVAILABLE` with the assistant message; logs metadata only). A request with `tripId` is accepted and the field ignored until B2.
- Acceptance: §6 "B1" tests pass; `generateJson` tests unchanged and passing; `rg "WC-B1 replaces" src` prints nothing; gates quick green.

## WC-B2 — Trip context (BACKEND)

- Dependencies: WC-B1.
- Allowed files: new `community/server/assistant-trip-context.ts` (+ test); `assistant-prompt.ts` (+ test, §4.4 item 7); `assistant-service.ts` (+ test, `alreadyInTrip`, `withTrip` in the log); `community/server.ts` (one export line if chosen); `src/app/api/v1/assistant/chat/route.ts` (the `loadAssistantTripContext` line, before limits); `assistant-route.integration.test.ts` (B2 cases).
- Required: §4.4b exactly; data sent never includes expenses, members, comments, emails or user names; access errors happen before any AI call and before any limit is counted.
- Acceptance: §6 "B2" tests pass (including the "SECRET-EXPENSE" and email absence checks); B1 tests still pass; gates quick green.

## WC-F1 — Chat UI (FRONTEND)

- Dependencies: WC-B2.
- Allowed files: new `src/modules/community/ui/assistant/{assistant-api.ts,assistant-launcher.tsx,assistant-panel.tsx}` + colocated tests; `src/app/discover/page.tsx` and `src/app/trips/page.tsx` (mount only, plus bottom padding if the button would cover content); new `src/test/e2e/assistant-flow.spec.ts`.
- Required: §4.5 (F1 part) exactly: copy, labels, states, NDJSON parsing, Stop, New chat, closing clears, error texts, no browser storage. Use existing `Sheet`, `Button`, `toast`; no new tokens or shared primitives.
- Acceptance: §6 "F1" tests pass; `corepack pnpm exec playwright test src/test/e2e/assistant-flow.spec.ts` passes; `community-flow`, `plan-draft` still pass; screenshots 1440 and 390, light and dark (dark: `localStorage["tripshare-theme"]="dark"`) attached to the drafts handoff.

## WC-F2 — Trip picker and "Add to trip" (FRONTEND)

- Dependencies: WC-F1.
- Allowed files: new `community/ui/assistant/{assistant-trip-picker.tsx,assistant-place-card.tsx}` + tests; `assistant-panel.tsx` (+ test); `assistant-flow.spec.ts` (F2 cases).
- Required: §4.5 "F2" exactly (one `GET /api/v1/trips` per panel open; changing trip = new chat; `canEdit` from `canWritePlan`; `POST /api/v1/trips/:id/places` with the trimmed body; result states and texts).
- Acceptance: §6 "F2" tests pass; the E2E add-to-trip case creates a real place (checked through `GET /api/v1/trips/:id/places`); `trip-flow`, `plan-flow` still pass; screenshots with a trip selected (1440 and 390).

## WC-E1 — Real-AI evaluation (needs the user's consent)

- Dependencies: WC-F2 and the user's explicit go (spends roughly 15–30 free-tier requests).
- Allowed files: new `src/test/provider/assistant-eval.provider.test.ts`; `community/server/assistant-prompt.ts` (prompt wording only, up to 2 tuning rounds); `docs/plans/wc-drafts/e1-results.md`.
- Required: §4.6 questions and pass criteria; record per-question numbers and the final verdict.
- Acceptance: criteria met, or a written decision request listing which criteria fail after 2 rounds.

## WC-V1 — Independent verification (VERIFIER, read-only for source)

- Dependencies: WC-E1.
- Scope: diff `main..wave-c/wc` against plan 32 §2, §4, §6 and this file.
- Required checks: `gates` full + integration; full E2E once; `rg "WC-B1 replaces" src` = 0; `openai` imported only in `ai-client.ts`; logs carry no message or trip content; no browser storage in `community/ui/assistant`; trip data sent to the provider excludes expenses, members, comments, emails; foreign `tripId` blocked before AI call and limits; "Add to trip" uses only the existing route and permission; keyboard path through the panel (open, picker, input, Send/Stop, card button, close); screenshots reviewed.
- Output: PASS/FAIL with findings by severity, each with file:line and the command that showed it.

## WC-O2 — Docs and release (ORCHESTRATOR)

- Dependencies: WC-V1 PASS.
- Work: plan 32 §8 docs; results in plan 32; merge `wave-c/wc` into `main`; push (allowed by `.claude/settings.json`) only after telling the user; smoke per plan 32 §7; `plan-closeout`.
