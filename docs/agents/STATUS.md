# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-07**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Waves A, B, C** (`docs/plans/30`, `31`, `32`): closed, on `origin/main`, deployed, smoke-tested by the user. Wave A realtime timing was not measured numerically. Wave C also has the round TripShare-mark button and the non-modal Messenger-style chat window (`722f007`).
- **Wave D** (`docs/plans/33`, trip photos: up to 10 per Trip, OWNER uploads, flip-through polaroid stack, first photo is the cover, public on publish, Vercel Blob in Singapore, no avatar upload): implemented and **merged into `main`** (`280f1cc`, 2026-11-05). Migration `20261105000000_trip_photo` and the Blob store were done by the user before the merge (user-reported). **Smoke-tested on production 2026-11-06 by the Orchestrator with the test account: 19/19** (sign-in, My Trips, upload of 4 photos to real Vercel Blob, tripId-free random URLs, no EXIF, caption, Make first, covers, share, guest flip by click and arrows, Explore, 390 px, delete takes effect at once, cleanup). Not tested: a real phone photo; D7 (Vercel Usage → Blob) is the user's.
- **Wave E** (`docs/plans/34`, faster and steadier Plan with AI): closed, merged `51b5b2e`, pushed and deployed 2026-11-07. LocationIQ (`eu1`) for draft stops and assistant cards with Photon fallback; free Gemini `gemini-3.5-flash-lite` with `gemini-3.1-flash-lite` as fallback model (same key); `openrouter` provider exists but is **off** (needs prepaid credit, min $5 + fee; user chose option A). Measured: E1 13 drafts median 11.7 s, 0 AI_UNAVAILABLE (was 34.6 s); production logs 11.2 s and 13.5 s, all places kept; assistant cards and the LocationIQ attribution verified on production.
- **Wave F** (`docs/plans/35`, sturdier draft geocoding): incident 2026-11-12 (502 after 69 s: Photon down, English `searchQuery` missed 9/14 on LocationIQ). Now: second LocationIQ query by local name, Photon fallback 3 s + breaker, LocationIQ autocomplete for destination suggestions, any draft with ≥ 1 stop is shown, unplaced stops listed after the itinerary, 503 when the map failed. Real check: 20 pairs 15/20 → 20/20. Unit 1005, integration 255, E2E plan-draft, V1 PASS. Merged to `main` and pushed 2026-11-14. E1 after the follow-up: 13/13 OK, 143/151 stops kept (Hà Giang 7/8, was 2/8), median 14.3 s (10.4 s before the follow-up; Wave E 11.7 s).
- **Wave G** (`docs/plans/36`, user approved G-D1–G-D8 on 2026-11-22): cleaner destination suggestions (one line per place, no wards/airports, islands and bays, name must match), static `/`, `/login`, `/register` and ISR `/plans/[publicPlanId]` with the viewer resolved in the browser (hint cookie `ts_signed_in`), read-only saved plan while realtime connects, NDJSON progress for drafts. Done on `wave-g/wg`, V1 FAIL→fixed (M1 comments), unit 1052/1053 (1 flaky passes alone), integration 258/258, build, 7 E2E. Merged and pushed `1ca63ae` (2026-11-22). Production: static pages served from the CDN (HIT/PRERENDER), TTFB 0.14–0.23 s (first visit was 2.4–2.9 s). Signed-in production check 2026-11-22 (Playwright script, temp trip deleted after): new comment and deleted comment show up or disappear on the next request (`REVALIDATED`); unpublish shows "not found" at once, but with HTTP 200 (soft 404, `noindex`) because of the M7 `loading.tsx`: backlog; suggestions one line each (plan 36 §7).
- Feature freeze rule from AGENTS.md does not apply to Waves A–G: the user opened them explicitly.

## Right now

0. Wave F and its follow-up (F-D8 bare-name lookup, F-D9 widest containing extent) are deployed (`d31d5c7`, 2026-11-15); shared docs updated; the user saw and approved the "Suggested, but not on the map" section. Production logs 2026-11-15: 4 drafts, all 200; typed destination 9/10 kept. Picked suggestions lost 11/12 and 4/10 stops as TOO_FAR (the pick for "Hà Giang" is now a ward, 30 km): fixed by **F-D10, radius floor 30 → 80 km** (user, 2026-11-18; plan 35 §11); picked Hà Giang 1/9 → 4/7. Page speed measured with curl (warm TTFB 0.23–0.35 s, first hit 2.5–2.9 s, every page `no-store`); no plan opened.
1. Wave E is live. Not yet done: p50/p90 on production beyond two drafts (read `plan_draft` `geocodeSources` in Vercel logs); light/dark screenshots of the draft attribution line at 1440/390 px.
2. Destination suggestions now ask Photon for `lang=en` (Tokyo, Shanghai, but also "Hanoi" instead of "Hà Nội": user accepted, 2026-11-07); search-as-you-type for Places and the draft or assistant lookups keep local names. Committed, not yet pushed or measured on production.
3. Wave D evidence and the disk cleanup of 2026-11-05 (`.next` caches removed; 17.7 GB free then) are in LOG.
4. Optional: run the engagement seed on production (`docs/release-runbook.md`).

## User-owned actions

- Optionally delete the Neon backup branches from Waves B and D.
- Watch Vercel Usage → Blob: Hobby gives 1 GB, 2,000 writes and 10 GB transfer a month, and **exceeding it blocks Blob for 30 days**. The app caps itself at 60 uploads/day and 900 MB.
- The Orchestrator may push `main` (allow rule in `.claude/settings.json`); each push deploys production.
- Change the test-account password (`hoangbi4102005`) after finishing manual tests (it is written in this file and in chat). The test account hit the 5 drafts/hour limit during the Wave E smoke.
- OpenRouter (optional, only to switch AI to OpenRouter later): the account balance was about -$0.1; adding credit needs at least $5 plus a fee.
- Test Google sign-in on `https://www.tripshare.tech` only (OAuth redirect is registered for that host).
- Copy the local env files into any worktree that needs a database (the guard hook stops the Orchestrator reading them): both `.env.local` and `.env.test.local`.
- The Windows blue screens (6 bugchecks since 2026-10-18, codes 0x1C7, 0x139, 0x12B, 0x7E, 0x4E, mostly memory/structure corruption) are being handled in a separate session. Suspected RAM or a driver, not TripShare code (unconfirmed: no dump was analysed here).

## Open decisions

- **Member lifecycle bugs (user-reported 2026-11-22, confirmed in code, no plan opened):** (1) `leaveTrip`/`removeTripMember` (`trips/server/member-service.ts`) never check the expense balance, and `getExpenseDisplayNames` shows a former member's real `User.name` with no "left" label; (2) `updateExpense` re-runs `requireCurrentParticipants` on every PATCH, so an Expense touching a former member cannot be edited (even description only), and `updateExpense`/`deleteExpense` allow only `createdBy`, so an Expense whose creator left is undeletable; (3) invite tokens are stateless HMAC (`invite-token.ts`), so a removed member can rejoin with an unexpired link, and `trip.integration.test.ts` asserts that rejoin succeeds. User decisions 2026-11-23: warn + confirm (no block) for both leave and remove when the balance is non-zero; only the OWNER may edit/delete an Expense whose creator left; bar removed members per person (a link issued after the removal still works; members who left may rejoin). The user approved an additive `TripMemberRemoval` table (migration). Plan: **Wave H, `docs/plans/37-wave-h-member-lifecycle-plan.md`, FROZEN 2026-11-23** (H-D1–H-D8 approved); contracts `docs/agents/tasks/wh-contracts.md`. Next: WH-O1 (commit docs, create `wave-h/wh` worktree). No code yet.

- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok), so few cards appear; passing `lang=en` there would also turn Vietnamese names English. Not scheduled.

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · missing public plan returns HTTP 200 soft 404 (`plans/[publicPlanId]/loading.tsx`; plan 36 §7) · self-hosted Photon for search-as-you-type (still Photon only) · LocationIQ for `searchPlaces` if Photon stays unreachable (free plan 2 req/s) · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks (after M9) · user-facing "Delete my account" route and clearing `name`/`image` on deletion (lifecycle decision) · assistant: AI editing trips via tool calling, stored chat history (not wanted for now) · photos: per-photo public toggle, members uploading, a report button, IPTC/COM check, thumbnails if Blob transfer nears its cap.

## Worktrees and branches

| Worktree                               | Branch                                                  | State                                             |
| -------------------------------------- | ------------------------------------------------------- | ------------------------------------------------- |
| `D:/tripshare`                         | `main`                                                  | merged Wave E (`51b5b2e`); pushed                 |
| `wave-e`                               | `wave-e/we`                                             | merged into `main`; removable                     |
| `wave-d`, `wave-c`, `wave-b`, `wave-a` | `wave-d/wd`, `wave-c/wc`, `wb-f4/…`, `wa-f/integration` | merged into `main`; removable                     |
| `wa-a4`, `wa-a5`                       | `wa-f1/…`, `wa-f2/…`                                    | merged into `main`; removable                     |
| `wa-a2`, `wa-a3`, `b6`, `ai-01`        | old agent/ai branches                                   | merged earlier; removable with the user's consent |

## Working rules that cost time when forgotten

- **Apply a migration to the PRODUCTION Neon branch BEFORE the push that deploys code needing it.** On 2026-11-05 My Trips showed "Could not load your trips" for all users until `20261105000000_trip_photo` was applied: the first apply had not reached the production branch. Check with `select to_regclass('"TripPhoto"')` and `_prisma_migrations` in the production branch's SQL editor.
- Run scripts as `corepack pnpm <script>`; one heavy job at a time (the machine crashes under heavy load; Vitest `--maxWorkers=1` or 2; run E2E specs one or two at a time).
- **After a change to a shared DTO, rerun the FULL integration suite**, not only the new suites: allowlist tests elsewhere assert exact keys (it cost a V1 FAIL in Wave D).
- A cold dev server can fail a spec once on a 5 s timeout; rerun that spec alone before calling it a regression.
- Only one task may use the test database at a time; check the target with `node scripts/check-test-db.mjs`. Apply a migration to it with `NODE_ENV=test corepack pnpm exec prisma migrate deploy`.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder. Pushing `main` is allowed but deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wa|wb|wc|wd>-drafts/<task>-docs.md`.
- A shared DTO or log change needs the full integration suite; Photon was unreachable from the dev network on 2026-11-07 (TCP timeout), so geocoder results there say little about Photon. Shell heredocs with backticks or quotes can break, and `python -` waits on stdin: write a small script file with the Write tool (and delete it) when patching many files. Prettier realigns whole doc tables: format only the files you own, or check the diff size.
