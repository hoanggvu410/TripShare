# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-12-23**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record in plan 25: ask the user before declaring M9 closed.
- UI-02, FEAT-01, AI-01 and **Waves A–J** (`docs/plans/30`–`39`): closed, deployed. Open items in each plan's §7. Wave J: every page under `src/app/[lang]/`, `src/proxy.ts` rewrites `/x` to `/{lang}/x`.
- 2026-12-12/13 follow-ups (no plan file, details in LOG): invite QR, VietQR in Settle up, Delete my account, Add to calendar (.ics), Scan a receipt (AI), Export CSV, Copy as text, Settle-up summary, Trip checklist. All pushed and deployed.
- **Wave K** (`docs/plans/40`): K0.4 verifier fixes, K1.1–K1.7, K2 place votes, K3 in-app notifications, K4 offline itinerary (manifest, `public/sw.js`, IndexedDB copy, `/offline`). All in `main`. K5 and the K0.2 signed-in smoke not done.
- **Wave L** (`docs/plans/41`, user request 2026-12-22: build as many useful features as possible, decisions delegated to the Orchestrator, smoke test later by the user): L0 offline fixes, L1 budget + spending charts, L2 weather (Open-Meteo), L3 distance/travel time + sort a day, L4 polls, L5 bookings (also offline), L6 activity log, L7 duplicate a trip, L8 payment reminder, L9 checklist templates, L11 "More from this author", L12 save public plans, L14 report a plan/comment, L14b admin report queue `/admin/reports` (L-D13: admins = ACTIVE accounts in env `ADMIN_EMAILS`), L14c a plan an admin removed cannot be republished until an admin allows it (L-D15, `466d05a`, migration `20261224000000_public_plan_removed`), L16 web push (L-D14: no email; `web-push` 3.6.7; off without VAPID keys), L18 offline copies refresh in the background when the trip is opened online and show a per-day route sketch with "Open in Maps" links (L-D17, `81a4764`; no tiles, no photos offline), L17b a settle-up transfer paid in another currency (L-D16, `ca7cbc1`/`1153ac0`, migration `20261224010000_settlement_original_currency`: the transfer still settles in full in the trip currency; the foreign amount is kept for the record), L20 the trip place search falls back to LocationIQ when Photon is down, 1,500/day of the shared 4,500 (L-D19, `47c5079`, no migration), L19 the check-your-email tab notices a verification done in another browser via a signed 24 h ticket from register (L-D18, `d45f5cb`, no migration), L17 expenses paid in another currency (L-D12: amount stays in the trip currency; original amount, currency and rate stored beside it; rate from ExchangeRate-API's open endpoint, editable). L10, L13, L15 already existed (L-D6). Results table with commits: plan 41 §3.
  - 7 additive migrations `20261222000000`…`20261222060000` applied to production **by the Orchestrator** with `node scripts/migrate-production.mjs deploy --env-dir D:/tripshare` (status first listed exactly those 7; after: "Database schema is up to date!", 24 migrations).
  - Gates on `834f09e` (worktree `delete-account`): typecheck, lint, format PASS; unit 191 files / 1571; integration 34 files / 322; build 55/55 static pages. E2E run locally one spec at a time: offline, trip, plan, publication, community, expense (after fixes `c53ebba`, `1298c25`), trip-photos, locale PASS. `engagement-flow` not run locally. Full unit/integration not rerun after `c53ebba`/`1298c25` (expense UI tests 7 files / 66 PASS, tsc and lint clean).
  - `main` `4320c23..9334ec2` pushed 2026-12-22. CI: see "Right now".
  - L17 `c80b52a` (2026-12-23), migration `20261223000000_expense_original_currency`. Gates in `delete-account`: typecheck, lint, format PASS; unit 193 files / 1583; integration 325/327 (`date-change` Liveblocks flake, 11/11 alone); build PASS; E2E `expense-flow` PASS.

## Right now

1. No plan is open. Wave L is live: GitHub CI 5/5 success on `9334ec2` (read from the check-runs API 2026-12-23); production returns 401 signed out for `/api/v1/trips/x/{activity,bookings,polls,budget,weather}` and `/api/v1/public-plans/x/save`, `/sw.js` 200. Nothing checked signed in.
2. **User smoke test of Wave L on production** (user said they will test later and send feedback). Suggested path: a trip's Overview (budget, charts, weather, polls, bookings, activity, checklist templates), the plan tab (distance, sort), Settle up "Remind", Manage → Duplicate, a public plan (Save, Report, More from author), Profile → Saved plans, Save for offline then open offline.
3. Not checked: web push on a real phone or browser (needs the VAPID keys on production).
6. **ESLint hangs on this machine since 2026-12-23 ~22:16** (importing `eslint-config-next` never returns; 3 stuck `node` processes cannot be killed). Lint for `0dad7f0` and later ran only in CI; a local build also crashed natively (0xC0000409) after compiling, while CI build passed. On 2026-12-24 only ~1.4 GB of commit memory was free (tsc hit out-of-memory once; Vitest workers failed to spawn); restart Windows before heavy gates. A Windows restart likely clears it.
4. Not verified: a real banking-app VietQR scan; receipt scan with a real receipt and real AI; offline install on a real phone; signed-in production smoke for Waves I–L.
5. The user's report "sometimes sign-in fails": two causes fixed in code; the cause on Vercel is not confirmed. Ask for the Sentry or Vercel log of the next failure.

## User-owned actions

- **Change the password of both test accounts**: `hoangbi4102005@gmail.com` (password `hoangbi4102005`, written in this file and in chat) and `hoangbi4102005+wh@gmail.com` (same password). Do not use Profile → Delete account on them unless meant.
- Delete leftover files/folders (the auto-mode check blocks my deletes): `D:\tripshare-worktrees\*.log` and `wl-g-*.txt`, `D:\tripshare-worktrees\wave-j*`, `D:\tripshare-baseline`, `D:\tripshare\test-results`, `D:\tripshare\playwright-report`, `test-results` in the worktrees. Decide on `D:\tripshare-covers-raw`, `D:\tripshare-photos-test`, `D:\tripshare\CLAUDE-HANDOFF.md` (stale), merged branches (table below), remote `agent/m9/*`, Neon backup branches from Waves B, D, H, I.
- Watch Vercel Usage → Blob (Hobby: 1 GB, 2,000 writes, 10 GB transfer a month; **exceeding it blocks Blob for 30 days**) and Edge Requests (`src/proxy.ts` runs on every page request). Wave L weather calls Open-Meteo from the server (cached 1 h).
- Vercel builds only `main` and assigns the production domain only after the 5 GitHub checks pass. If CI fails on a known flaky test, re-run the job or promote the deployment. Instant Rollback is the undo.
- Test Google sign-in on `https://www.tripshare.tech` only.
- **Web push keys**: run `node scripts/generate-vapid-keys.mjs` once, put `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (mailto:) in Vercel (Production), redeploy. Until then Profile says notifications are not available.
- **Set `ADMIN_EMAILS`** (comma-separated account emails) in Vercel → Settings → Environment Variables (Production), then redeploy, to open `/admin/reports`. Until then nobody is an admin (404).

## Open decisions

- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok); `lang=en` there would also turn Vietnamese names English. Not scheduled.

## Backlog (not scheduled)

email digest (not planned) · offline photos (L-D17: not planned) · self-hosted Photon · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks · assistant tool calling / stored history · photos: per-photo public toggle, member uploads, report, thumbnails · Wave H risks (plan 37 §7) · Wave I contrast (plan 38 §7) · Wave J (plan 39 §7): email/AI output not translated, map attribution, map accessible name, "Tr" money · VietQR bank list is static · CI: `date-change.integration` flakes (Liveblocks) · dev server: cold `/en/verify-email` sometimes throws "Unexpected end of JSON input" (first E2E test fails, rerun passes) · build warning in `shared/storage/photo-storage.ts` · `public/landing/CREDITS.md` old paths.

## Worktrees and branches

| Worktree | Branch | State |
| --- | --- | --- |
| `D:/tripshare` | `test-code` (checked out) | the user's UI experiments; **never merge**; needs `corepack pnpm db:generate` after taking in `main` |
| `D:/tripshare-worktrees/delete-account` | detached | env files present; used for gates, integration, E2E and migrations |
| `D:/tripshare-worktrees/wave-k` | `wave-l` | = `main` + closeout docs; no env files |
| (none) | `main` | Wave L, pushed |
| (none) | `feat/*`, `fix/like`, `docs/overnight-status`, `docs/wave-k-plan`, `wave-k/*`, `wave-i/*`, `wave-j/*` | merged into `main`; branches kept |

## Working rules that cost time when forgotten

- **Apply a migration to the PRODUCTION Neon branch BEFORE the push that deploys code needing it.** Since 2026-12-22 the Orchestrator may do it: `node scripts/migrate-production.mjs status --env-dir D:/tripshare`, check only the new migrations are listed, then `deploy`. Additive migrations only.
- Feature work in a worktree from `main`; fast-forward `main` with `git -C D:/tripshare fetch -q <worktree path> <branch>:main` (a ` . ` in a command trips the guard hook), then push.
- The test DB is the Docker container `tripshare-postgres` (`localhost:5432/tripshare_test`). P1001 means Docker Desktop is off.
- Run scripts as `corepack pnpm <script>`; one heavy job at a time (Vitest `--maxWorkers=2`; E2E one spec per command; `rm -rf .next` after `next build` before E2E on `next dev`).
- **After a change to a shared DTO, rerun the FULL integration suite.** Integration tests that create itinerary items must `prisma.itinerary.deleteMany()` before deleting trips (`ItineraryItem_placeId_fkey`).
- Only one task may use the test database at a time (`node scripts/check-test-db.mjs`; `NODE_ENV=test corepack pnpm exec prisma migrate deploy`).
- Static pages read `lang` from `params` only. User ids are never public (comments use a hashed seed).
- No Python and no `gh`; read CI from `https://api.github.com/repos/hoanggvu410/TripShare/commits/<sha>/check-runs` (no auth). The guard hook blocks Bash commands mentioning `.env*`.
- Commit with explicit paths; end commits with the attribution line. Pushing `main` deploys: say so first.
