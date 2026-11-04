# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-05**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Waves A, B, C** (`docs/plans/30`, `31`, `32`): closed, on `origin/main`, deployed, smoke-tested by the user. Wave A realtime timing was not measured numerically. Wave C also has the round TripShare-mark button and the non-modal Messenger-style chat window (`722f007`).
- **Wave D** (`docs/plans/33`, trip photos: up to 10 per Trip, OWNER uploads, flip-through polaroid stack, first photo is the cover, public on publish, Vercel Blob in Singapore, no avatar upload): implemented and **merged into `main`** (`280f1cc`, 2026-11-05). Migration `20261105000000_trip_photo` and the Blob store were done by the user before the merge (user-reported). **Not smoke-tested on production yet**; real Vercel Blob behaviour has never been observed (runbook §3, D1–D7).
- Feature freeze rule from AGENTS.md does not apply to Waves A–D: the user opened them explicitly.

## Right now

1. Run the Wave D smoke on `https://www.tripshare.tech` (docs/release-runbook.md, D1–D7) once Vercel has deployed the push of `280f1cc`; check Vercel Usage → Blob afterwards.
2. Wave D evidence (on `wave-d/wd` after the V1 fixes): unit 938/938, integration 20 files 247/247, typecheck/lint/format/boundary clean, build compiled (verifier), `trip-photos-flow` E2E passed in two separate runs, other E2E specs green (some failed once on a 5 s cold-compile timeout and passed alone). V1 recommended FAIL on one blocker caused by the Orchestrator (`public-plan.integration` did not know `coverPhoto`/`photos`); fixed; the verifier was not run a second time (`docs/plans/wd-drafts/v1-docs.md`).
3. **Disk: drive D: had 0.9 GB free (98% full)** on 2026-11-05, mostly `.next` caches (about 2.4 GB each) in old worktrees. Needs the user's consent to delete (see Open decisions).
4. Optional: run the engagement seed on production (`docs/release-runbook.md`).

## User-owned actions

- Smoke-test Wave D on production (above). Optionally delete the Neon backup branches from Waves B and D once the smoke passes.
- Watch Vercel Usage → Blob: Hobby gives 1 GB, 2,000 writes and 10 GB transfer a month, and **exceeding it blocks Blob for 30 days**. The app caps itself at 60 uploads/day and 900 MB.
- The Orchestrator may push `main` (allow rule in `.claude/settings.json`); each push deploys production.
- Change the test-account password (`hoangbi4102005`) after finishing manual tests.
- Test Google sign-in on `https://www.tripshare.tech` only (OAuth redirect is registered for that host).
- Copy the local env files into any worktree that needs a database (the guard hook stops the Orchestrator reading them): both `.env.local` and `.env.test.local`.
- The Windows blue screens (6 bugchecks since 2026-10-18, codes 0x1C7, 0x139, 0x12B, 0x7E, 0x4E, mostly memory/structure corruption) are being handled in a separate session. Suspected RAM or a driver, not TripShare code (unconfirmed: no dump was analysed here).

## Open decisions

- Delete the `.next` folders of the merged worktrees (`ai-01`, `wa-a5`, `wave-a`, `wave-b`, `wave-c`, `wave-d`, `wa-a2/a3/a4`) to free about 14 GB? They are regenerable caches; asked 2026-11-05, no answer yet.
- Whether to add a fallback AI model: not until Gemini free quota is exhausted (then OpenRouter DeepSeek V4 Flash). Free tier only (D12).
- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok), so few cards appear. Option (b), pass `lang=en` in `planning`, only if users miss them. Not scheduled.

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · self-hosted/fallback geocoder instead of public Photon · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks (after M9) · user-facing "Delete my account" route and clearing `name`/`image` on deletion (lifecycle decision) · assistant: AI editing trips via tool calling, stored chat history (not wanted for now) · photos: per-photo public toggle, members uploading, a report button, IPTC/COM check, thumbnails if Blob transfer nears its cap.

## Worktrees and branches

| Worktree                                  | Branch                                   | State                                                  |
| ----------------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
| `D:/tripshare`                            | `main`                                   | merged Wave D (`280f1cc`); equals `origin/main` after the push |
| `wave-d`, `wave-c`, `wave-b`, `wave-a`    | `wave-d/wd`, `wave-c/wc`, `wb-f4/…`, `wa-f/integration` | merged into `main`; removable                |
| `wa-a4`, `wa-a5`                          | `wa-f1/…`, `wa-f2/…`                     | merged into `main`; removable                          |
| `wa-a2`, `wa-a3`, `b6`, `ai-01`           | old agent/ai branches                    | merged earlier; removable with the user's consent      |

## Working rules that cost time when forgotten

- Run scripts as `corepack pnpm <script>`; one heavy job at a time (the machine crashes under heavy load; Vitest `--maxWorkers=1` or 2; run E2E specs one or two at a time).
- **After a change to a shared DTO, rerun the FULL integration suite**, not only the new suites: allowlist tests elsewhere assert exact keys (it cost a V1 FAIL in Wave D).
- A cold dev server can fail a spec once on a 5 s timeout; rerun that spec alone before calling it a regression.
- Only one task may use the test database at a time; check the target with `node scripts/check-test-db.mjs`. Apply a migration to it with `NODE_ENV=test corepack pnpm exec prisma migrate deploy`.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder. Pushing `main` is allowed but deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wa|wb|wc|wd>-drafts/<task>-docs.md`.
- Shell heredocs with backticks or quotes can break, and `python -` waits on stdin: write a small script file with the Write tool (and delete it) when patching many files. Prettier realigns whole doc tables: format only the files you own, or check the diff size.
