# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-12-02**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Waves A–H** (`docs/plans/30`–`37`): closed, deployed. Details and open items in each plan's §7. Wave E: LocationIQ (`eu1`) + Photon fallback, free Gemini `gemini-3.5-flash-lite` + `gemini-3.1-flash-lite`, `openrouter` **off**. Wave G: static `/`, `/login`, `/register`, `/plans/[id]` from the CDN. Wave H: member lifecycle, table `TripMemberRemoval`.
- **Wave I** (`docs/plans/38`, closed 2026-12-01): plan stop Edit with Save/Cancel, "Add a new place…", Add expense inside Group total, Explore filters `people`/`spend` (spend published at publish time, "Show total cost"), dark-theme button fixes. Migration `20261201000000_public_plan_spend` applied to production by the user. Production since 22:35.
- **Wave J** (`docs/plans/39`, closed 2026-12-02): Vietnamese UI with an EN | VI toggle in the navbar. Every page lives under `src/app/[lang]/`; `src/proxy.ts` rewrites `/x` to `/{lang}/x` (cookie `tripshare-locale`, then `Accept-Language`), so the URL never shows the locale and each locale is its own static page. `experimental.globalNotFound` is on (user approved). Same push: Explore "Filters" menu beside Sort, a labelled Sign in / Đăng nhập button in the navbar, two sign-in fixes (a failed query no longer sends a signed-in person to `/login`; the form says "incorrect" only for a real credentials failure). Merged `912394c`, pushed 21:55, live 22:22; static pages HIT from the CDN in both locales, 0.21–0.48 s (plan 39 §7).
- **2026-12-03 follow-up** (user request): the navbar EN | VI toggle is replaced by a language dropdown in profile Settings; visitors not signed in keep the dropdown in the navbar. Unit 1346, lint, format, build PASS; `locale-flow` E2E updated but not run locally (the user's dev server held the directory).
- **2026-12-03 follow-up 2** (user request): Explore cards show only the spend tier tag; the plan page has a "Trip cost" block; filters show ranges; the 10 sample plans get made-up estimates labelled as such. The user ran the `--spend-only` seed on production; checked there as a visitor: 10 of 12 plans have spend (filters low 2, medium 4, high 4), card tag and cost block render in en and vi. Unit 1345, lint, format, tsc, build, sample-plans integration PASS; `publication-flow` E2E updated, not run locally.
- Feature freeze rule from AGENTS.md does not apply to Waves A–J: the user opened them explicitly.

## Right now

1. No plan is open.
2. **`engagement-flow` E2E fails on this machine, also on Wave I's `main`**: the like `PUT` is sent and never answered, so a like vanishes after reload. Cause unknown; production not checked. GitHub Actions for `912394c` not yet seen by the Orchestrator.
3. Not done in Wave J and Wave I: independent verifier V1 (skipped for speed), signed-in production smoke (including Vietnamese), a real phone.
4. The user's report "sometimes sign-in fails / asked to sign in again": two causes fixed in code; the real cause on Vercel is not confirmed (no logs). Ask for the Sentry or Vercel log of the next failure.
5. Wave E: p50/p90 on production beyond two drafts not measured; destination suggestions `lang=en` not measured on production.

## User-owned actions

- **Change the password of both test accounts**: `hoangbi4102005@gmail.com` (password `hoangbi4102005`, written in this file and in chat) and `hoangbi4102005+wh@gmail.com` (same password). There is no account deletion route.
- Optionally delete Neon backup branches from Waves B, D, H and I.
- Watch Vercel Usage → Blob (Hobby: 1 GB, 2,000 writes, 10 GB transfer a month; **exceeding it blocks Blob for 30 days**) and Edge Requests (`src/proxy.ts` now runs on every page request).
- Vercel builds only `main` (Ignored Build Step skips other branches, so no previews) and assigns the production domain only after the GitHub checks pass. If CI fails on a known flaky test, re-run the job or promote the deployment. Instant Rollback is the undo.
- The Orchestrator may push `main` (allow rule in `.claude/settings.json`); each push deploys production.
- Test Google sign-in on `https://www.tripshare.tech` only. Copy both `.env.local` and `.env.test.local` into any worktree that needs a database.
- Windows blue screens are handled in a separate session (suspected RAM or a driver). The user's own dev server usually holds port 3000 and must be restarted after the Wave J route move.

## Open decisions

- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok); `lang=en` there would also turn Vietnamese names English. Not scheduled.

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · missing public plan returns HTTP 200 soft 404 (plan 36 §7) · self-hosted Photon · LocationIQ for `searchPlaces` · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks · "Delete my account" route · assistant tool calling / stored history · photos: per-photo public toggle, member uploads, report button, thumbnails · Wave H accepted risks (plan 37 §7) · Wave I (plan 38 §7): chip/avatar/launcher contrast, "Go to your trips" 2.4:1 · Wave J (plan 39 §7): email and AI output not translated, map tile attribution and cover captions English, the map has no accessible name, Vietnamese compact money shows "Tr", assistant suggested questions are Vietnamese · CI: `date-change.integration` depends on live Liveblocks and flakes · build warning: dynamic fs access in `shared/storage/photo-storage.ts` · `public/landing/CREDITS.md` mentions old paths.

## Worktrees and branches

| Worktree                                                               | Branch                          | State                                                |
| ---------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------- |
| `D:/tripshare`                                                       | `main`                          | language dropdown follow-up                          |
| (none)                                                                 | `wave-j/*`                      | merged; worktrees removed 2026-12-03, branches kept  |
| (none)                                                                 | `wave-i/*`                      | merged; worktrees already removed, branches kept     |
| (none)                                                                 | `test-code` (`efc9abb`)         | the user's UI experiments; **never merge**           |

## Working rules that cost time when forgotten

- **Apply a migration to the PRODUCTION Neon branch BEFORE the push that deploys code needing it.** Run `prisma migrate deploy` from the worktree that has the migration, with `DATABASE_URL_UNPOOLED` set in the shell; check `migrate status` lists only the new migration first.
- Run scripts as `corepack pnpm <script>`; one heavy job at a time (Vitest `--maxWorkers=2` max; E2E one spec per command). Agents may code in parallel if they run only file-scoped tests with `--maxWorkers=1`; heavy gates run once after merging. Parallel agents can be cut by API errors: tell them to commit early.
- **After a change to a shared DTO, rerun the FULL integration suite** (allowlist tests assert exact keys).
- A cold dev server fails specs on the 5 s expect timeout: run several specs in one Playwright command with `CI=1`. If port 3000 is busy, copy `playwright.config.ts` to a temp config on port 3100 (specs that hard-code `localhost:3000` need the same change, temporarily). `next start` does not capture auth emails: register users on a dev server first.
- Only one task may use the test database at a time (`node scripts/check-test-db.mjs`; `NODE_ENV=test corepack pnpm exec prisma migrate deploy`). After merging a migration, run `corepack pnpm db:generate` in `D:/tripshare`.
- Static pages read `lang` from `params` only (never cookies or headers) or they stop being static. A click right after a reload can land before hydration: wait for an effect (the toggle's cookie) before asserting.
- `git merge -F -` fails in this shell; use `-m` twice. Do not pipe a gate into `tail` inside an `&&` chain. No Python on this machine. The guard hook blocks any Bash command that mentions `.env*` files; a Playwright spec already receives the test env.
- Subagents can stall or be cut mid-task: check the worktree diff, and for temp files, before committing their work.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder. Pushing `main` deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wave>-drafts/`. `format:check` does not cover `docs/`.
