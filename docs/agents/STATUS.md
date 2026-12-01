# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-23**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Waves A, B, C** (`docs/plans/30`, `31`, `32`): closed, on `origin/main`, deployed, smoke-tested by the user. Wave A realtime timing was not measured numerically.
- **Wave D** (`docs/plans/33`, trip photos, Vercel Blob): merged `280f1cc`, smoke-tested on production 2026-11-06 (19/19). Not tested: a real phone photo.
- **Wave E** (`docs/plans/34`, faster Plan with AI): merged `51b5b2e`, deployed 2026-11-07. LocationIQ (`eu1`) with Photon fallback; free Gemini `gemini-3.5-flash-lite` + `gemini-3.1-flash-lite` fallback; `openrouter` provider exists but is **off**. E1 median 11.7 s.
- **Wave F** (`docs/plans/35`, sturdier draft geocoding): pushed 2026-11-14, follow-up `d31d5c7` (2026-11-15), F-D10 radius floor 80 km (2026-11-18). E1 13/13 OK, 143/151 stops kept, median 14.3 s.
- **Wave G** (`docs/plans/36`, suggestions, static pages, instant Plan, draft progress): merged and pushed `1ca63ae` (2026-11-22). Static pages from the CDN, TTFB 0.14–0.23 s; signed-in production check done (plan 36 §7).
- **Wave H** (`docs/plans/37`, member lifecycle; user approved H-D1–H-D8 2026-11-23): warn + confirm (`?confirmBalance=1`, 409 `OUTSTANDING_BALANCE`) when leaving or removing with a non-zero balance; `"{name} (left)"` label; OWNER edits/deletes an Expense whose creator left; edits check only newly added people; table `TripMemberRemoval` makes old invite links fail for removed members (403 `MEMBER_REMOVED`), members who left may rejoin. Migration `20261123000000_trip_member_removal` applied to production by the user before the push. Merged `53865d3`, pushed and deployed 2026-11-23. Unit 116 files / 1078 tests, integration 271/272 (1 Liveblocks network timeout; file alone 14/14), build, E2E `expense-flow`/`trip-flow`/`plan-flow`. **Production smoke 2026-11-23 by the Orchestrator (Playwright, two accounts): all steps pass** (plan 37 §7).
- Feature freeze rule from AGENTS.md does not apply to Waves A–H: the user opened them explicitly.

## Right now

1. Plans **38 (Wave I**: plan-item Edit/Save, Add expense placement, Explore filters by people + spend tier; 1 migration) and **39 (Wave J**: EN/VI UI, navbar toggle) exist. Plan 38 is **FROZEN 2026-12-01** and runs on `wave-i/wi` in `D:/tripshare-worktrees/wave-i` (contracts `docs/agents/tasks/wi-contracts.md`, I1 first). Plan 39 is DRAFT (glossary §4.5 and the `next.config.ts` change still need the user); it starts after Wave I closes. The user's test edits (`button.tsx`, `settle-up.tsx`, `ui-kit/page.tsx`) live on branch `test-code` (`efc9abb`); never merge it.
2. Wave E: p50/p90 on production beyond two drafts not measured (read `plan_draft` `geocodeSources` in Vercel logs); light/dark screenshots of the draft attribution line at 1440/390 px not taken.
3. Destination suggestions ask Photon for `lang=en` ("Hanoi", not "Hà Nội": user accepted 2026-11-07). Pushed; not measured on production.
4. Optional: run the engagement seed on production (`docs/release-runbook.md`).

## User-owned actions

- **Change the password of both test accounts** after manual tests: `hoangbi4102005@gmail.com` (password `hoangbi4102005`, written in this file and in chat) and `hoangbi4102005+wh@gmail.com` (MEMBER account created for the Wave H smoke, same password). The `+wh` account stays in the database: there is no account deletion route.
- Optionally delete the Neon backup branches from Waves B and D (and any made for Wave H).
- Watch Vercel Usage → Blob: Hobby gives 1 GB, 2,000 writes and 10 GB transfer a month, and **exceeding it blocks Blob for 30 days**. The app caps itself at 60 uploads/day and 900 MB.
- The Orchestrator may push `main` (allow rule in `.claude/settings.json`); each push deploys production.
- OpenRouter (optional): adding credit needs at least $5 plus a fee.
- Test Google sign-in on `https://www.tripshare.tech` only (OAuth redirect is registered for that host).
- Copy the local env files into any worktree that needs a database (the guard hook stops the Orchestrator reading them): both `.env.local` and `.env.test.local`.
- Windows blue screens (6 bugchecks since 2026-10-18) are handled in a separate session; suspected RAM or a driver, unconfirmed. On 2026-11-23 one unit run took 73 min and 4 files failed to start a worker.

## Open decisions

- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok), so few cards appear; passing `lang=en` there would also turn Vietnamese names English. Not scheduled.

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · missing public plan returns HTTP 200 soft 404 (`plans/[publicPlanId]/loading.tsx`; plan 36 §7) · self-hosted Photon for search-as-you-type · LocationIQ for `searchPlaces` if Photon stays unreachable · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks · user-facing "Delete my account" route and clearing `name`/`image` on deletion · assistant: AI editing trips via tool calling, stored chat history (not wanted for now) · photos: per-photo public toggle, members uploading, a report button, IPTC/COM check, thumbnails · Wave H (plan 37 §7, accepted by the user): `acceptTripInvite` reads the removal row outside the create transaction (same-millisecond race), `iat` in whole seconds, Delete Expense has no confirmation step, `(left)` can be truncated in the edit form row at 390 px.

## Worktrees and branches

| Worktree                                         | Branch                                                  | State                                             |
| ------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------- |
| `D:/tripshare`                                   | `main`                                                  | merged Wave H (`53865d3`); pushed                 |
| (removed 2026-11-23)                             | `wave-h/wh`                                             | merged into `main`; worktree deleted, branch kept |
| `wave-e`, `wave-d`, `wave-c`, `wave-b`, `wave-a` | `wave-e/we`, `wave-d/wd`, `wave-c/wc`, `wb-f4/…`, `wa-f/integration` | merged into `main`; removable        |
| `wa-a4`, `wa-a5`                                 | `wa-f1/…`, `wa-f2/…`                                    | merged into `main`; removable                     |
| `wa-a2`, `wa-a3`, `b6`, `ai-01`                  | old agent/ai branches                                   | merged earlier; removable with the user's consent |

Two local branches are named like file paths (`src/test/integration/plan.integration.test.ts`, `…/trip.integration.test.ts`); origin unknown, not touched.

## Working rules that cost time when forgotten

- **Apply a migration to the PRODUCTION Neon branch BEFORE the push that deploys code needing it** (2026-11-05 incident). Run `prisma migrate deploy` from the worktree that has the migration, with `DATABASE_URL_UNPOOLED` set in the shell; check `migrate status` lists only the new migration first.
- Run scripts as `corepack pnpm <script>`; one heavy job at a time (Vitest `--maxWorkers=2` max; E2E one spec per command). If Vitest reports "Failed to start forks worker", rerun those files alone before judging.
- **After a change to a shared DTO, rerun the FULL integration suite** (allowlist tests assert exact keys).
- A cold dev server can fail a spec once on a 5 s timeout; rerun that spec alone before calling it a regression.
- Only one task may use the test database at a time; check with `node scripts/check-test-db.mjs`; migrate it with `NODE_ENV=test corepack pnpm exec prisma migrate deploy`. After merging a migration, run `corepack pnpm db:generate` in `D:/tripshare` (`src/generated` is gitignored).
- Subagents can stall mid-task: check the worktree diff for leftover temporary code (screenshot/measurement blocks in specs) before committing their work.
- Production smoke scripts: wait for the mutation's HTTP response, not for a UI change, before the next step (a false MEMBER_REMOVED failure on 2026-11-23).
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder. Pushing `main` deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wave>-drafts/`. `format:check` does not cover `docs/`; Prettier realigns whole doc tables, so format only files you own. Write a script file (and delete it) instead of shell heredocs with quotes or backticks.
