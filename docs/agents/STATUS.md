# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-01**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Wave A** (`docs/plans/30`): A2–A5 merged to `main` @ `78cf780` and deployed. Follow-ups F1 (auth popup/forms) and F2 (lock-free itinerary-sync hint and realtime connect) are merged on branch `wa-f/integration`, **not on `main`, not pushed**.
- **Wave B** (`docs/plans/31`, likes/views/comments for public plans): plan READY, **no contracts yet**. Starts after Wave A closes and the user answers B-D3 (report button; default keep threshold 3). B-D5 decided.
- Feature freeze rule from AGENTS.md no longer applies to Waves A/B: the user opened them explicitly. Wave D (photos) is cut; Wave C (minimal chat) undecided.

## Right now

1. `wa-f/integration` @ `32dd69a` + uncommitted token-economy files (this folder, `scripts/repo-map.mjs`, `.claude/skills/plan-closeout`).
2. Still to run before telling the user to push: `gates` full + integration + full E2E in worktree `D:/tripshare-worktrees/wave-a` (needs the user's env files copied there; `node scripts/check-test-db.mjs` first). Full E2E includes the popup-size check in `landing-flow.spec.ts`.
3. F2 handoff decision taken: keep the lock-free connect check. Liveblocks provider gate now excludes `plan-draft-eval` (it calls real AI/Photon).
4. After the user pushes and Vercel deploys: re-measure production — two browser contexts opening the same Plan; success = no `db.lock` step > ~200 ms in `realtime_auth`/`realtime_hint` logs, single user "Connected" ≤ ~3 s, no SSL-mode warning in logs.

## User-owned actions

- Push `wa-f/integration` (the Orchestrator never pushes; the auto-mode classifier blocks it).
- Change the test-account password (`hoangbi4102005`) after finishing manual tests.
- Test Google sign-in on `https://www.tripshare.tech` only (OAuth redirect is registered for that host, not for per-deployment URLs).
- Copy `.env.local` / `.env.test.local` into any worktree that needs a database (the guard hook stops me reading them).
- Investigate the Windows blue screens (bugcheck 0x7E, dumps in `C:\WINDOWS\Minidump`).

## Open decisions

- B-D3 report button for comments (Wave B).
- Whether to add a fallback AI model: not until Gemini free quota is exhausted (then OpenRouter DeepSeek V4 Flash). Free tier only (D12).

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · self-hosted/fallback geocoder instead of public Photon · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks (after M9).

## Worktrees and branches

| Worktree                        | Branch                | State                                             |
| ------------------------------- | --------------------- | ------------------------------------------------- |
| `D:/tripshare`                  | `main` @ `78cf780`    | clean, deployed                                   |
| `D:/tripshare-worktrees/wave-a` | `wa-f/integration`    | working branch; F1, F2, plan 31 merged            |
| `wa-a4`                         | `wa-f1/auth-polish`   | merged into integration; removable                |
| `wa-a5`                         | `wa-f2/sync-lock`     | merged into integration; removable                |
| `wa-a2`, `wa-a3`, `b6`, `ai-01` | old agent/ai branches | merged earlier; removable with the user's consent |

## Working rules that cost time when forgotten

- Run scripts as `corepack pnpm <script>`; one heavy job at a time (the machine crashed under parallel Vitest/Playwright; cap workers with `--maxWorkers=2`).
- Only one task may use the test database at a time; check the target with `node scripts/check-test-db.mjs`.
- Commit with explicit paths; end commits with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; never push.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/wa-drafts/<task>-docs.md`.
