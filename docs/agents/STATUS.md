# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-12-01**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Waves A–H** (`docs/plans/30`–`37`): closed, on `origin/main`, deployed. Details and open items in each plan's §7. Wave E: LocationIQ (`eu1`) + Photon fallback, free Gemini `gemini-3.5-flash-lite` + `gemini-3.1-flash-lite`, `openrouter` **off**. Wave G: static `/`, `/login`, `/register`, `/plans/[id]` from the CDN. Wave H: member lifecycle, table `TripMemberRemoval`.
- **Wave I** (`docs/plans/38`, closed 2026-12-01): plan stop view + Edit (Place picker, 24h time, Note, Day, Position; Save/Cancel), "Add a new place…" from a day, Add expense inside Group total, Explore filters `people`/`spend` with spend published at publish time ("Show total cost", default on), dark-theme button contrast fixes (`--primary-fill` dark `#3d6aea`, coral destructive, `--control-selected-edge`). Migration `20261201000000_public_plan_spend` applied to production Neon by the user before the push. Merged `8f1ddaa`, CI test fix `66f8940`, pushed; production served the new build from 22:35 (smoke without sign-in: plan 38 §7).
- Feature freeze rule from AGENTS.md does not apply to Waves A–I: the user opened them explicitly.

## Right now

1. No plan is open. `main` = `origin/main` = `66f8940` (before this closeout commit).
2. **Plan 39 (Wave J: EN/VI UI, navbar toggle) is DRAFT.** Before it starts the user must approve the glossary (§4.5) and the `next.config.ts` change for `globalNotFound` (J-D7). First task J0 is a spike on a Vercel preview.
3. Wave I not done: independent verifier V1 (skipped for speed, user agreed); signed-in production smoke (stop Edit/Save, "Add a new place…", Publish with "Show total cost", Budget filter); a real phone.
4. Existing public plans have `spend = null` until their owner republishes; `groupSize` was backfilled (12 plans on production).
5. Wave E: p50/p90 on production beyond two drafts not measured; destination suggestions `lang=en` not measured on production.

## User-owned actions

- **Change the password of both test accounts** after manual tests: `hoangbi4102005@gmail.com` (password `hoangbi4102005`, written in this file and in chat) and `hoangbi4102005+wh@gmail.com` (MEMBER account for smokes, same password). There is no account deletion route.
- Optionally delete Neon backup branches from Waves B, D, H and I.
- Watch Vercel Usage → Blob (Hobby: 1 GB, 2,000 writes, 10 GB transfer a month; **exceeding it blocks Blob for 30 days**). The app caps itself at 60 uploads/day and 900 MB.
- Vercel assigns the production domain only after the GitHub checks pass (observed 2026-12-01: two successful builds stayed unassigned while CI was red). If CI fails only on a known flaky test, the user re-runs the job or promotes the deployment.
- The Orchestrator may push `main` (allow rule in `.claude/settings.json`); each push deploys production.
- Test Google sign-in on `https://www.tripshare.tech` only. Copy both `.env.local` and `.env.test.local` into any worktree that needs a database.
- Windows blue screens are handled in a separate session (suspected RAM or a driver). The user's own dev server often holds port 3000.

## Open decisions

- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok); `lang=en` there would also turn Vietnamese names English. Not scheduled.
- Wave J: glossary §4.5 and `next.config.ts` (`globalNotFound`) need the user.

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · missing public plan returns HTTP 200 soft 404 (plan 36 §7) · self-hosted Photon · LocationIQ for `searchPlaces` · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks · "Delete my account" route · assistant tool calling / stored history (not wanted now) · photos: per-photo public toggle, member uploads, report button, thumbnails · Wave H accepted risks (plan 37 §7) · Wave I (plan 38 §7): chips with near-invisible fill in both themes, "Go to your trips" on `surface-raised` 2.4:1, avatar/assistant launcher border 1.6:1, People/Budget chips scroll sideways at 390 px · CI: `date-change.integration` depends on live Liveblocks and failed 4 tests on 2026-12-01 (local 11/11) · build warning: dynamic fs access in `shared/storage/photo-storage.ts`.

## Worktrees and branches

| Worktree                           | Branch                      | State                                                    |
| ---------------------------------- | --------------------------- | -------------------------------------------------------- |
| `D:/tripshare`                     | `main`                      | `66f8940` + closeout; pushed up to `66f8940`             |
| `D:/tripshare-worktrees/wave-i`    | `wave-i/wi`                 | merged into `main`; removable with the user's consent    |
| `D:/tripshare-worktrees/wave-i-i2` | `wave-i/i2`                 | merged; removable                                        |
| `D:/tripshare-worktrees/wave-i-i3` | `wave-i/i3`                 | merged; removable                                        |
| `D:/tripshare-worktrees/wave-i-i4` | `wave-i/i4`                 | merged; removable                                        |
| (none)                             | `test-code` (`efc9abb`)     | the user's UI experiments; **never merge**               |

## Working rules that cost time when forgotten

- **Apply a migration to the PRODUCTION Neon branch BEFORE the push that deploys code needing it.** Run `prisma migrate deploy` from the worktree that has the migration, with `DATABASE_URL_UNPOOLED` set in the shell; check `migrate status` lists only the new migration first.
- Run scripts as `corepack pnpm <script>`; one heavy job at a time (Vitest `--maxWorkers=2` max; E2E one spec per command). Agents may code in parallel if they run only file-scoped tests with `--maxWorkers=1`; heavy gates run once after merging.
- **After a change to a shared DTO, rerun the FULL integration suite** (allowlist tests assert exact keys).
- A cold dev server fails specs on the 5 s expect timeout: run several specs in one Playwright command, or set `CI=1` for CI timeouts. If port 3000 is busy, copy `playwright.config.ts` to a temp config on port 3100 (specs that hard-code `origin: localhost:3000` then need the same change, temporarily).
- Only one task may use the test database at a time (`node scripts/check-test-db.mjs`; `NODE_ENV=test corepack pnpm exec prisma migrate deploy`). After merging a migration, run `corepack pnpm db:generate` in `D:/tripshare`.
- `git merge -F -` with a heredoc fails in this shell ("could not read file '-'"): use `-m` twice. Do not pipe a gate into `tail` inside an `&&` chain: it hides the exit code.
- Subagents can stall mid-task: check the worktree diff for leftover temporary code before committing their work.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder. Pushing `main` deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wave>-drafts/`. `format:check` does not cover `docs/`.
