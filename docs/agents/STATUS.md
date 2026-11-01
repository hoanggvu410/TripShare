# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-02**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Wave A** (`docs/plans/30`): closed 2026-11-02. A2–A5, F1 and F2 are on `origin/main` and deployed. Realtime timing after F2 was **not measured numerically**; the user smoke-tested production and reports it fine.
- **Wave B** (`docs/plans/31`): closed 2026-11-02. On `origin/main`, Neon migration applied (user-reported), smoke-tested on production (user-reported fine). Follow-ups pushed: sort filter-icon menu, Create account one field per row, Plan with AI keeps no draft, `scripts/seed-engagement.mjs`.
- **Wave C** (`docs/plans/32`, AI assistant on Explore and My Trips: travel Q&A, TripShare how-to, place cards; reads one picked trip and offers "Add to trip"): plan READY 2026-11-02 + contracts `docs/agents/tasks/wc-contracts.md`. No code yet. Implementer: Sonnet 5 high, sequential O1 → B1 → B2 → F1 → F2 → E1 → V1 → O2 on `wave-c/wc`.
- Feature freeze rule from AGENTS.md does not apply to Waves A–C: the user opened them explicitly. Wave D (photos) is cut.

## Right now

1. Wave C: the user reviews plan 32 Appendix A (the TripShare guide given to the AI) and freezes the plan; then O1 starts in a new worktree `D:/tripshare-worktrees/wave-c` (user copies env files). Optional meanwhile: run the engagement seed on production (see `docs/release-runbook.md`).
2. Last verification evidence: Wave B V1 PASS (plan 31 §10); follow-ups re-ran `landing-flow`, `auth-flow`, `plan-draft`, `engagement-flow` E2E (11/11), unit 738/738 and seed integration 8/8. A full integration + E2E run has not been repeated since the follow-ups.

## User-owned actions

- Optionally delete the Neon backup branch (smoke test passed). Run the engagement seed on production when you want sample numbers. The Orchestrator may push `main` (allow rule in `.claude/settings.json`).
- Optional: to measure realtime numerically, copy 2–3 Vercel Runtime Log lines containing `realtime_auth` or `realtime_hint` (they carry `totalMs` and `steps`).
- Change the test-account password (`hoangbi4102005`) after finishing manual tests.
- Test Google sign-in on `https://www.tripshare.tech` only (OAuth redirect is registered for that host, not for per-deployment URLs).
- Copy the local env files into any worktree that needs a database (the guard hook stops the Orchestrator reading them).
- Investigate the Windows blue screens (bugcheck 0x7E, dumps in `C:\WINDOWS\Minidump`).

## Open decisions

- Whether to add a fallback AI model: not until Gemini free quota is exhausted (then OpenRouter DeepSeek V4 Flash). Free tier only (D12).

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · self-hosted/fallback geocoder instead of public Photon · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks (after M9) · user-facing "Delete my account" route and clearing `name`/`image` on deletion (lifecycle decision) · Wave C minimal chat (undecided).

## Worktrees and branches

| Worktree                        | Branch                                   | State                                             |
| ------------------------------- | ---------------------------------------- | ------------------------------------------------- |
| `D:/tripshare`                  | `main`                                   | equals `origin/main` after the push of this closeout |
| `D:/tripshare-worktrees/wave-b` | `wave-b/wb`                              | merged into `main`; removable                     |
| `wave-a`, `wa-a4`, `wa-a5`      | `wa-f/integration`, `wa-f1/…`, `wa-f2/…` | merged into `main`; removable                     |
| `wa-a2`, `wa-a3`, `b6`, `ai-01` | old agent/ai branches                    | merged earlier; removable with the user's consent |

## Working rules that cost time when forgotten

- Run scripts as `corepack pnpm <script>`; one heavy job at a time (the machine crashed under parallel Vitest/Playwright; cap workers with `--maxWorkers=2`).
- Only one task may use the test database at a time; check the target with `node scripts/check-test-db.mjs`.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder; never push.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wa|wb>-drafts/<task>-docs.md`.
- Shell heredocs with backticks or quotes can break; write a small script file (and delete it) when patching many files.
