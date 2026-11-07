# TripShare status (single source for "where are we")

Rewritten, not appended, by the `plan-closeout` skill at the end of every plan or wave. Last update: **2026-11-07**, by the Orchestrator, from observed git/test evidence. History lives in `docs/agents/LOG.md`; code navigation in `docs/agents/REPO-MAP.md`.

## Milestones

- M0–M8 complete. M9 (release): V1 PASS 2026-10-25; the app is live at `https://www.tripshare.tech` (Vercel sin1, Neon Singapore). No R1 closing record is written in plan 25: ask the user before declaring M9 closed.
- UI-02 (Travel ticket theme), FEAT-01, AI-01 (Plan with AI): merged to `main`, deployed.
- **Waves A, B, C** (`docs/plans/30`, `31`, `32`): closed, on `origin/main`, deployed, smoke-tested by the user. Wave A realtime timing was not measured numerically. Wave C also has the round TripShare-mark button and the non-modal Messenger-style chat window (`722f007`).
- **Wave D** (`docs/plans/33`, trip photos: up to 10 per Trip, OWNER uploads, flip-through polaroid stack, first photo is the cover, public on publish, Vercel Blob in Singapore, no avatar upload): implemented and **merged into `main`** (`280f1cc`, 2026-11-05). Migration `20261105000000_trip_photo` and the Blob store were done by the user before the merge (user-reported). **Smoke-tested on production 2026-11-06 by the Orchestrator with the test account: 19/19** (sign-in, My Trips, upload of 4 photos to real Vercel Blob, tripId-free random URLs, no EXIF, caption, Make first, covers, share, guest flip by click and arrows, Explore, 390 px, delete takes effect at once, cleanup). Not tested: a real phone photo; D7 (Vercel Usage → Blob) is the user's.
- **Wave E** (`docs/plans/34`, faster and steadier Plan with AI): closed, merged `51b5b2e`, pushed and deployed 2026-11-07. LocationIQ (`eu1`) for draft stops and assistant cards with Photon fallback; free Gemini `gemini-3.5-flash-lite` with `gemini-3.1-flash-lite` as fallback model (same key); `openrouter` provider exists but is **off** (needs prepaid credit, min $5 + fee; user chose option A). Measured: E1 13 drafts median 11.7 s, 0 AI_UNAVAILABLE (was 34.6 s); production logs 11.2 s and 13.5 s, all places kept; assistant cards and the LocationIQ attribution verified on production.
- Feature freeze rule from AGENTS.md does not apply to Waves A–E: the user opened them explicitly.

## Right now

1. Wave E is live. Not yet done: p50/p90 on production beyond two drafts (read `plan_draft` `geocodeSources` in Vercel logs); light/dark screenshots of the draft attribution line at 1440/390 px.
2. Destination suggestions show local-script names (Tokyo → 東京都, Shanghai) because `suggestDestinations` calls Photon without `lang`. The user asked (2026-11-07) for Latin names; Photon supports `lang=en` (not `vi`). Proposed: keep the default name for Vietnam, use the English name elsewhere (two parallel requests matched by `osm_id`, or `lang=en` only). Awaiting the user's go; touches `planning/server/place-search-service.ts` and its tests.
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

- Latin names for destination suggestions (Right now, item 2).
- Place cards abroad: Photon returns local-script names (Tokyo, Bangkok), so few cards appear; the same `lang` change would help. Not scheduled.

## Backlog (not scheduled)

verify-email waiting tab does not detect verification (plan 30 §7) · self-hosted Photon for search-as-you-type (still Photon only) · LocationIQ for `searchPlaces` if Photon stays unreachable (free plan 2 req/s) · "Somewhere new" ticket text wraps at 390 px · "Nhà thờ đá Sa Pa" TOO_FAR · move NextAuth config into identity · replace the 2 dynamic upward imports with callbacks (after M9) · user-facing "Delete my account" route and clearing `name`/`image` on deletion (lifecycle decision) · assistant: AI editing trips via tool calling, stored chat history (not wanted for now) · photos: per-photo public toggle, members uploading, a report button, IPTC/COM check, thumbnails if Blob transfer nears its cap.

## Worktrees and branches

| Worktree                               | Branch                                                  | State                                                          |
| -------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| `D:/tripshare`                         | `main`                                                  | merged Wave E (`51b5b2e`); pushed                              |
| `wave-e`                               | `wave-e/we`                                             | merged into `main`; removable                                  |
| `wave-d`, `wave-c`, `wave-b`, `wave-a` | `wave-d/wd`, `wave-c/wc`, `wb-f4/…`, `wa-f/integration` | merged into `main`; removable                                  |
| `wa-a4`, `wa-a5`                       | `wa-f1/…`, `wa-f2/…`                                    | merged into `main`; removable                                  |
| `wa-a2`, `wa-a3`, `b6`, `ai-01`        | old agent/ai branches                                   | merged earlier; removable with the user's consent              |

## Working rules that cost time when forgotten

- **Apply a migration to the PRODUCTION Neon branch BEFORE the push that deploys code needing it.** On 2026-11-05 My Trips showed "Could not load your trips" for all users until `20261105000000_trip_photo` was applied: the first apply had not reached the production branch. Check with `select to_regclass('"TripPhoto"')` and `_prisma_migrations` in the production branch's SQL editor.
- Run scripts as `corepack pnpm <script>`; one heavy job at a time (the machine crashes under heavy load; Vitest `--maxWorkers=1` or 2; run E2E specs one or two at a time).
- **After a change to a shared DTO, rerun the FULL integration suite**, not only the new suites: allowlist tests elsewhere assert exact keys (it cost a V1 FAIL in Wave D).
- A cold dev server can fail a spec once on a 5 s timeout; rerun that spec alone before calling it a regression.
- Only one task may use the test database at a time; check the target with `node scripts/check-test-db.mjs`. Apply a migration to it with `NODE_ENV=test corepack pnpm exec prisma migrate deploy`.
- Commit with explicit paths; end commits with the attribution line from the session's system-reminder. Pushing `main` is allowed but deploys: say so first.
- Handoffs: ≤ 40 lines plus a table; details go to `docs/plans/<wa|wb|wc|wd>-drafts/<task>-docs.md`.
- A shared DTO or log change needs the full integration suite; Photon was unreachable from the dev network on 2026-11-07 (TCP timeout), so geocoder results there say little about Photon. Shell heredocs with backticks or quotes can break, and `python -` waits on stdin: write a small script file with the Write tool (and delete it) when patching many files. Prettier realigns whole doc tables: format only the files you own, or check the diff size.
