# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-02**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Wave A** (`docs/plans/30`): A2–A5, F1 (auth popup/forms) and F2 (lock-free itinerary-sync hint and realtime connect) are on `origin/main` (user pushed 2026-11-01, `b4b8a58`). **Production not re-measured yet.**
- **Wave B** (`docs/plans/31`, likes/views/comments for public plans): code complete, V1 PASS, Neon migration applied (user-reported), on `origin/main`; the user smoke-tested it on production on 2026-11-02 and reports everything fine. Follow-ups pushed (`ce8a559`): sort filter-icon menu, Create account one field per row with buttons at the bottom (frame 50rem; the form column scrolls under ~830px of window height), "Plan with AI" no longer keeps the draft (starts empty every visit), `scripts/seed-engagement.mjs`. **Sample engagement not seeded on production yet.** Not closed with `plan-closeout`.
- Feature freeze rule from AGENTS.md no longer applies to Waves A/B: the user opened them explicitly. Wave D (photos) is cut; Wave C (minimal chat) undecided.

## Right now

1. **Wave B:** run the engagement seed on production if wanted (`node scripts/seed-engagement.mjs --dry-run`, then `--confirm=<db>`; steps in `docs/release-runbook.md`), then `plan-closeout` for Wave B.
2. Wave B evidence (2026-11-02): V1 PASS, 0 Blocker/Major; unit 738/738, integration 183/183 + seed 8/8 (before the follow-ups), E2E 16/16 before them; follow-ups re-run only `landing-flow`, `auth-flow`, `plan-draft`, `engagement-flow` (11/11), community and identity unit. Details: plan 31 §10.
3. Wave A re-measure after the deploy: two browser contexts opening the same Plan; success = no `db.lock` step > ~200 ms in `realtime_auth`/`realtime_hint` logs, single user "Connected" ≤ ~3 s, no SSL-mode warning in logs. Then run `plan-closeout` for Wave A.

## User-owned actions

- Optionally delete the Neon backup branch (smoke test passed). Run the engagement seed on production when you want sample numbers. The Orchestrator may push `main` (allow rule in `.claude/settings.json`).
- For the Wave A re-measure (item 3) send the Vercel log lines containing `realtime_auth` / `realtime_hint` (they carry `totalMs` and `steps`); plain request lists show no timing.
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
| `D:/tripshare`                  | `main` (Wave B merged, 9+ commits ahead) | ahead of `origin/main`, unpushed                  |
| `D:/tripshare-worktrees/wave-b` | `wave-b/wb`                              | merged into `main`; removable                     |
| `wave-a`, `wa-a4`, `wa-a5`      | `wa-f/integration`, `wa-f1/…`, `wa-f2/…` | merged into `main`; removable                     |
| `wa-a2`, `wa-a3`, `b6`, `ai-01` | old agent/ai branches                    | merged earlier; removable with the user's consent |

## Working rules that cost time when forgotten

- Run scripts as `corepack pnpm <script>`; one heavy job at a time (the machine crashed under parallel Vitest/Playwright; cap workers with `--maxWorkers=2`).
- Only one task may use the test database at a time; check the target with `node scripts/check-test-db.mjs`.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder; never push.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wa|wb>-drafts/<task>-docs.md`.
- Shell heredocs with backticks or quotes can break; write a small script file (and delete it) when patching many files.
