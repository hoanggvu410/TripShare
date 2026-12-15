# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-12-16**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Waves A–J** (`docs/plans/30`–`39`): closed, deployed. Details and open items in each plan's §7. Wave E: LocationIQ (`eu1`) + Photon fallback, free Gemini, `openrouter` **off**. Wave G: static pages from the CDN. Wave H: member lifecycle. Wave I: plan stop Edit, Explore filters, spend. Wave J: Vietnamese UI; every page lives under `src/app/[lang]/`, `src/proxy.ts` rewrites `/x` to `/{lang}/x`.
- 2026-12-03 follow-ups: language dropdown in profile Settings; Explore spend tier tag, "Trip cost" block, sample plan estimates (seeded on production by the user).
- **2026-12-12 follow-up (no plan file, user requests):**
  - Invite-link QR `b99d4ae`: the owner's invite card shows a QR of the new link (rendered in the browser with `uqr`, new dependency) and a Download QR code (PNG) button. Pushed.
  - VietQR in Settle up `1019326`: profile "Payee account" (bank from a static NAPAS list in `identity/domain/bank-account.ts`, account number, holder name without accents) on `User`; in VND trips a transfer the viewer owes gets "Pay by VietQR" with amount + note and "I have paid". `GET /api/v1/trips/[tripId]/settlement/payee` returns the account only while the viewer has an open transfer to that member (user decision). `SettlementDto` unchanged. QR renderer is `shared/ui/qr-code.tsx`.
  - Migration `20261212000000_user_bank_account` applied to production by the user (`migrate status` listed only it; user reported `migrate deploy` done). Pushed `b99d4ae..1019326`.
  - Gates in worktree `invite-qr`: typecheck, lint, format:check, unit 146 files / 1363, build PASS; integration 279/281 first run (`itinerary-hint` and `plan` timed out), both files 27/27 on rerun; new `vietqr-payee.integration` 4/4.
- **2026-12-13 overnight (user asleep, authorized the Orchestrator to decide and push when every gate is green):**
  - Delete my account: Profile → "Delete account" dialog lists what happens and needs the email typed; `DELETE /api/v1/profile` → `deleteOwnAccount` (identity) inside `withAccountPermissionCutover` (now deletes the rooms of deleted trips). Owned trips with another ACTIVE member go to the member who joined first; owned trips without one are deleted (photos removed after commit); member trips are left; public plans unpublished; public comments soft-deleted with text replaced by `[deleted]` (check constraint forbids blank); likes withdrawn with counters; Google links and auth tokens deleted; User kept as DELETED with name, email, password, avatar and payee account cleared (email freed). User decisions 2026-12-13: auto-transfer ownership, unpublish + erase comments, confirm by typing the email. No migration. Gates: typecheck, lint, format, unit 147/1365, `account-deletion.integration` 3/3, full integration 283/284 (`trip-photo` deleteTrip timeout; 27/27 on rerun), build PASS.
  - Add to calendar (.ics): plan tab button → `GET /api/v1/trips/[tripId]/calendar?lang=` (member only, from the materialized itinerary read model) → RFC 5545 file: one all-day event per day listing every stop, one floating-time event per timed stop (until the next timed stop, else 1 h) with LOCATION/GEO. No migration. Gates: typecheck, lint, format, unit 148/1371, integration 24 files 286/286, build PASS.
  - Scan a receipt: Add expense dialog → "Scan a receipt" (camera on phones) → photo resized in the browser like a trip photo (EXIF dropped, ≤ 1.5 MB) → `POST /api/v1/trips/[tripId]/expenses/receipt-scan` (member only; limits 10/h, 30/day per user, 150/day global) → `scanReceipt` (community) sends it as an image part to the existing AI provider (`generateJson` gained optional `images`), at most 2 calls, never stores it → fills description, amount (only when the receipt currency is the trip currency), date and category; the person reviews before saving. Notice in the dialog: the photo goes to Google Gemini, TripShare keeps nothing. No migration. Not tested with a real AI call or a real receipt (tests stub the provider). Gates: typecheck, lint, format, unit 152/1399, integration 24 files 286/286, build PASS.
  - Export CSV: Expenses list → "Export CSV" (only with at least one expense) builds the file in the browser from the list already shown (`expenses/domain/expense-csv.ts`): UTF-8 BOM, CRLF, oldest first, local date-time, one share column per person, cells starting with = + - @ prefixed with an apostrophe (CSV injection). No route, no migration. File name from the shared `asciiFileName` (also used by .ics now). Gates: typecheck, lint, format, unit 154/1406, integration 24 files 286/286, build PASS.
  - Copy as text: plan page → "Copy as text" / "Sao chép dạng chữ" → `GET /api/v1/trips/[tripId]/itinerary-text?lang=` (member only, `text/plain`, same day/stop loader as .ics) → clipboard (a promise in `ClipboardItem` so Safari keeps the click's permission; `writeText` elsewhere), to paste into Zalo or Messenger. No migration. Gates: typecheck, lint, format, unit 156/1411, integration 24 files 287/287, build PASS.
  - Settle-up summary: "Copy summary" under Suggested transfers copies "Who pays whom · <trip>" with one line per transfer and a reminder to tick payments, for the group chat (client only). Gates: typecheck, lint, format, unit 157/1414, build PASS; integration 286/287 (`realtime-auth` "fast path" timing assertion; 10/10 when the file ran alone).
  - **Trip checklist — pushed to `main` 2026-12-13 after the user applied migration `20261213000000_trip_checklist` to production.** Overview gets a "Checklist" / "Việc cần chuẩn bị" panel: members add things to prepare or bring, tick them, assign them to a member (shown as unassigned once that member leaves); the author or the OWNER edits the text or deletes; cap 100 items. Table `TripChecklistItem`, migration `20261213000000_trip_checklist` Final gates on `main` + checklist: typecheck, lint, format, unit 159 files / 1422, integration 25 files / 291/291, build PASS. Chosen instead of place voting: `PlaceDto` and the realtime plan screen would change in many places at once.
- Feature freeze rule from AGENTS.md does not apply to Waves A–J or these follow-ups: the user opened them explicitly.

## Right now

1. **Plan 40 (Wave K, `docs/plans/40-wave-k-backlog-plan.md`) is OPEN** (user approved K-D1…K-D8, 2026-12-13). Done: K0.4 verifier (FAIL → all 4 findings fixed) and K1.1–K1.7 (`b1995d1`..`811339b`, results in plan §7). K1 is live (production: missing plan 404, real plan 200 MISS→HIT). **K2 place votes pushed to `main` (`bec128c..c6df68f`, 2026-12-13) after the user applied migration `20261214000000_place_vote` to production.** **K3 in-app notifications pushed to `main` (`c6df68f..64eea1c`, then the E2E fix `d9698d6`, 2026-12-15) after the user applied migration `20261215000000_notification`; live (unread-count returns 401 signed out), CI 5/5 green on `d9698d6`.** K2 and K3 CI had failed E2E (`plan-flow`: the K2 like button also matched `/My Khe Beach/` in the Saved places region); locators anchored, not run locally (Docker Desktop was off). **K4 offline itinerary is built on `wave-k/k4` (`3859020`, `2f7b2ae`), NOT pushed (no migration):** manifest + `public/sw.js` + "Save for offline" + static `/offline` page, wiped on sign-out. Checked: typecheck, lint, format, unit 174/1499, build, and a real-browser run on `next start` (offline fallback, saved trip readable, vi). **Not run anywhere: integration `trip-calendar` (new offline route test) and E2E `offline-flow.spec.ts`** (Docker Desktop off); pushing makes CI the first E2E run and Vercel waits for it. Details: plan 40 §7. Next: push K4, K0.2 signed-in smoke, K5. In `D:/tripshare` run `corepack pnpm db:generate` once `test-code` takes in `main` (the client there lacks `TripChecklistItem`).
2. Not verified for `1019326`: GitHub Actions result and whether production serves it (no `gh` CLI on this machine); a VietQR scan with a real banking app; the UI rendered in a browser (invite QR and VietQR were checked by tests only).
3. Like bug (2026-12-13): production like/unlike worked (PUT/DELETE 200, kept after reload, test account restored to Liked 17). Local cause: the E2E reloaded ~200 ms after an unawaited `PUT`, cancelling it when slow. Fix: `keepalive: true` on the like fetch + the spec waits for the `PUT` 200; `engagement-flow` PASS 30.1 s.
4. Not done in Waves I–J: independent verifier V1, signed-in production smoke (incl. Vietnamese), a real phone.
5. The user's report "sometimes sign-in fails": two causes fixed in code; the real cause on Vercel is not confirmed. Ask for the Sentry or Vercel log of the next failure.

## User-owned actions

- **Change the password of both test accounts**: `hoangbi4102005@gmail.com` (password `hoangbi4102005`, written in this file and in chat) and `hoangbi4102005+wh@gmail.com` (same password). Profile → Delete account now exists (do not use it on these two unless you mean it).
- Delete leftover folders (my delete was blocked by the auto-mode check): `D:\tripshare-worktrees\wave-j*` (only `node_modules`/`.next` left), `D:\tripshare-baseline`, `D:\tripshare\test-results`, `D:\tripshare\playwright-report`. Decide on `D:\tripshare-covers-raw`, `D:\tripshare-photos-test`, `D:\tripshare\CLAUDE-HANDOFF.md` (2026-10-17, stale), merged `wave-i/*`, `wave-j/*`, remote `agent/m9/*`.
- Optionally delete Neon backup branches from Waves B, D, H and I.
- Watch Vercel Usage → Blob (Hobby: 1 GB, 2,000 writes, 10 GB transfer a month; **exceeding it blocks Blob for 30 days**) and Edge Requests (`src/proxy.ts` runs on every page request).
- Vercel builds only `main` and assigns the production domain only after the GitHub checks pass. If CI fails on a known flaky test, re-run the job or promote the deployment. Instant Rollback is the undo.
- The Orchestrator may push `main` (allow rule in `.claude/settings.json`); each push deploys production.
- Test Google sign-in on `https://www.tripshare.tech` only. Copy both `.env.local` and `.env.test.local` into any worktree that needs a database.

## Open decisions

- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok); `lang=en` there would also turn Vietnamese names English. Not scheduled.

## Backlog (not scheduled)

Suggested next: verify receipt scan with a real receipt · offline: save the map/photos, background refresh. Older: verify-email waiting tab (plan 30 §7) · missing public plan soft 404 (plan 36 §7) · self-hosted Photon · LocationIQ for `searchPlaces` · "Somewhere new" ticket wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks · assistant tool calling / stored history · photos: per-photo public toggle, member uploads, report, thumbnails · Wave H risks (plan 37 §7) · Wave I contrast items (plan 38 §7) · Wave J (plan 39 §7): email/AI output not translated, map attribution, map accessible name, "Tr" money, Vietnamese suggested questions · VietQR bank list is static (refresh from `api.vietqr.io` when banks change) · CI: `date-change.integration` flakes (Liveblocks) · build warning in `shared/storage/photo-storage.ts` · `public/landing/CREDITS.md` old paths.

## Worktrees and branches

| Worktree       | Branch                    | State                                                     |
| -------------- | ------------------------- | --------------------------------------------------------- |
| `D:/tripshare` | `test-code` (checked out) | the user's UI experiments; **never merge**                |
| `D:/tripshare-worktrees/delete-account` | detached at `wave-k/k4` (`2f7b2ae`) | env files present; used for integration, build and migrations; holds a K4 `.next` build |
| `D:/tripshare-worktrees/wave-k` | `wave-k/k4` | K4 + docs, unpushed; no env files |
| (none)         | `main`                    | overnight features + this STATUS; no worktree has it checked out |
| (none)         | `feat/invite-qr`, `fix/like`, `feat/delete-account`, `feat/ics`, `feat/receipt-scan`, `feat/expense-csv`, `docs/overnight-status`, `feat/trip-checklist`, `docs/wave-k-plan`, `wave-k/k1` | merged into `main` |
| (none)         | `wave-i/*`, `wave-j/*`    | merged; branches kept                                     |

## Working rules that cost time when forgotten

- **Apply a migration to the PRODUCTION Neon branch BEFORE the push that deploys code needing it.** The user runs `prisma migrate deploy` from the worktree that has the migration, with `DATABASE_URL_UNPOOLED` set in the shell; check `migrate status` lists only the new migration first.
- `D:/tripshare` usually sits on `test-code` with the user's dev server: do feature work in a worktree from `main` (`git worktree add -b <branch> D:/tripshare-worktrees/<name> main`), then fast-forward `main` with `git fetch . <branch>:main`.
- The test DB is the Docker container `tripshare-postgres` (`localhost:5432/tripshare_test`). P1001 on localhost means Docker Desktop is off: start it, then `docker start tripshare-postgres`.
- Run scripts as `corepack pnpm <script>`; one heavy job at a time (Vitest `--maxWorkers=2` max; E2E one spec per command). A fresh worktree needs `corepack pnpm install` and `corepack pnpm db:generate` before `typecheck`.
- **After a change to a shared DTO, rerun the FULL integration suite** (allowlist tests assert exact keys).
- A cold dev server fails specs on the 5 s expect timeout: run several specs in one Playwright command with `CI=1`. If port 3000 is busy, use a temp Playwright config on port 3100.
- Only one task may use the test database at a time (`node scripts/check-test-db.mjs`; `NODE_ENV=test corepack pnpm exec prisma migrate deploy`). After merging a migration, run `corepack pnpm db:generate` in `D:/tripshare`.
- Static pages read `lang` from `params` only (never cookies or headers) or they stop being static.
- `git merge -F -` fails in this shell; use `-m` twice. No Python and no `gh` on this machine. The guard hook blocks any Bash command that mentions `.env*` files; the auto-mode check blocks deleting folders outside the repo.
- Commit with explicit paths (a bad path makes `git add` stage nothing); end commits with the attribution line. Pushing `main` deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wave>-drafts/`. `format:check` does not cover `docs/`.
