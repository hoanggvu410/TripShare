# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-02**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Wave A** (`docs/plans/30`) and **Wave B** (`docs/plans/31`): closed 2026-11-02, on `origin/main`, deployed, smoke-tested by the user. Realtime timing after Wave A was not measured numerically.
- **Wave C** (`docs/plans/32`, "Ask TripShare" assistant on Explore and My Trips: streaming travel and TripShare Q&A, place cards, optional trip context, "Add to {Trip}"): merged to `main` and **pushed** (`6aa5346`, 2026-11-02). No migration. **Not smoke-tested on production yet**; streaming through Vercel has never been observed (runbook §3, steps C1–C5).
- Feature freeze rule from AGENTS.md does not apply to Waves A–C: the user opened them explicitly. Wave D (photos) is cut.

## Right now

1. Run the Wave C smoke on `https://www.tripshare.tech` (docs/release-runbook.md, C1–C5) once Vercel has deployed `6aa5346`. Check that text appears progressively, not all at once.
2. Wave C evidence: unit 824/824, integration 17 files 201/201 (run before the last E1 fix; `assistant-route` re-run 10/10 after it), `build`, 10 E2E specs pass (3 failed once on a 5 s cold-compile timeout and passed alone), typecheck/lint/format clean, client boundary 0 leaks. Real-AI eval E1: TripShare 3/3, off-topic 2/2, no prompt leak, but place cards found for only 45% of mentioned places (criterion 70%): user chose option (a), accept (plan 32 §8). Verifier sessions were cut off twice by machine crashes; V1 is the verifier's static review and gates plus the Orchestrator's per-spec E2E (`docs/plans/wc-drafts/v1-docs.md`).
3. Optional: run the engagement seed on production (`docs/release-runbook.md`).

## User-owned actions

- Smoke-test Wave C on production (above). Optionally delete the Neon backup branch from Wave B. Run the engagement seed when you want sample numbers.
- The Orchestrator may push `main` (allow rule in `.claude/settings.json`); each push deploys production.
- Change the test-account password (`hoangbi4102005`) after finishing manual tests.
- Test Google sign-in on `https://www.tripshare.tech` only (OAuth redirect is registered for that host).
- Copy the local env files into any worktree that needs a database (the guard hook stops the Orchestrator reading them): both `.env.local` and `.env.test.local`.
- The Windows blue screens (6 bugchecks since 2026-10-18, codes 0x1C7, 0x139, 0x12B, 0x7E, 0x4E, mostly memory/structure corruption; 2026-11-02 22:48 was 0x4E) are being handled in a separate session. Suspected RAM or a driver, not TripShare code (unconfirmed: the dump was not analysed).

## Open decisions

- Whether to add a fallback AI model: not until Gemini free quota is exhausted (then OpenRouter DeepSeek V4 Flash). Free tier only (D12).
- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok), so few cards appear. Option (b), pass `lang=en` in `planning`, only if users miss them. Not scheduled.

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · self-hosted/fallback geocoder instead of public Photon · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks (after M9) · user-facing "Delete my account" route and clearing `name`/`image` on deletion (lifecycle decision) · assistant: AI editing trips via tool calling, stored chat history (not wanted for now).

## Worktrees and branches

| Worktree                        | Branch                                   | State                                                     |
| ------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
| `D:/tripshare`                  | `main`                                   | equals `origin/main` (`6aa5346`) before this closeout's commit |
| `D:/tripshare-worktrees/wave-c` | `wave-c/wc`                              | merged into `main`; removable                             |
| `wave-b`, `wave-a`, `wa-a4`, `wa-a5` | `wb-f4/…`, `wa-f/integration`, `wa-f1/…`, `wa-f2/…` | merged into `main`; removable                |
| `wa-a2`, `wa-a3`, `b6`, `ai-01` | old agent/ai branches                    | merged earlier; removable with the user's consent         |

## Working rules that cost time when forgotten

- Run scripts as `corepack pnpm <script>`; one heavy job at a time (the machine crashes under heavy load; Vitest `--maxWorkers=1` or 2; run E2E specs one or two at a time).
- A cold dev server can fail a spec once on a 5 s timeout (landing, community, expense flows did); rerun that spec alone before calling it a regression.
- Only one task may use the test database at a time; check the target with `node scripts/check-test-db.mjs`.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder. Pushing `main` is allowed but deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wa|wb|wc>-drafts/<task>-docs.md`.
- Shell heredocs with backticks or quotes can break; write a small script file with the Write tool (and delete it) when patching many files. Prettier realigns whole doc tables: format only the files you own, or check the diff size.
