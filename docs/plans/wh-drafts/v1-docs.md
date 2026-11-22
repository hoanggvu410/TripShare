# WH-V1 evidence (Verifier)

Branch `wave-h/wh` @ `dcebb46`, diff `main..wave-h/wh`. Recommendation: **PASS with one Major to decide** (finding M1).

## Commands (worktree `D:/tripshare-worktrees/wave-h`, sequential)

| Command | Result |
| --- | --- |
| `corepack pnpm typecheck` / `lint` / `format:check` | clean (no errors; "All matched files use Prettier code style!") |
| `corepack pnpm test:unit --maxWorkers=2` | 1073/1073 passed, 116 files |
| `node scripts/check-client-boundary.mjs` | 62 client entry files, 0 server leak(s) |
| `rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips` | realtime-service.ts:1, trip-service.ts:1 |
| `rg -n "from \"@/modules/expenses" src/modules/trips` | no output |
| `git diff --check` | exit 0 |
| `corepack pnpm build` | exit 0 |
| `node scripts/check-test-db.mjs` | `host=localhost db=tripshare_test` |
| `NODE_ENV=test corepack pnpm exec prisma migrate status` | 12 migrations, "Database schema is up to date!" |
| `corepack pnpm test:integration --maxWorkers=2` | 271/272; 1 failed: plan.integration "returns PLACE_IN_USE ..." = `ConnectTimeoutError` to a Cloudflare IPv6 address (Liveblocks API), 10 s |
| same file alone (`vitest run --config vitest.integration.config.mts src/test/integration/plan.integration.test.ts`) | 14/14 passed |
| `test:e2e` expense-flow / trip-flow / plan-flow (one each) | 1 passed each (1.1 m, 1.1 m, 1.6 m) |

realtime-auth.integration (H2's flaky :219) passed in the full run. The plan failure is a network timeout, in a test whose only Wave H change is the added options argument (plan.integration.test.ts:159-162, 177-180).

## Contract review

- Migration SQL: CREATE TABLE, one index, two FKs (cascade); additive only. Schema matches the freeze.
- member-service.ts: `assertBalanceConfirmed` is last in `authorize` (remove: after OWNER_CANNOT_BE_REMOVED; leave: after OWNER_CANNOT_LEAVE); texts exact; removal upsert in `applyDatabaseChange` next to the delete; `leaveTrip` writes no row; `acceptTripInvite` order token -> trip -> removal check -> `$transaction([create, deleteMany])`.
- Routes pass the flag and `readMemberBalance`; only two callers of leave/removeTripMember in src (both routes); test callers pass options. 409 without flag / 204 with flag: trip.integration.test.ts:478-530.
- expense-service.ts: `requireMember` returns role; creator-or-OWNER-when-creator-gone via locked TripMember read (lock order unchanged); only added ids checked; `(left)` / `Former member`.
- No forbidden file touched (diff stat: no package.json, lockfile, collaboration, shared, config). No new dependency.
- UI: strings match the contract; dialog `aria-describedby` lists description + warning ids; 409 fallback in `role="alert"`.

## Findings

- M1 (Major, UI): `src/modules/expenses/ui/expense-dashboard.tsx:109-120` `editDraft` keeps only current members as participants and the payer select lists only current members. Editing an Expense that names a former member silently re-splits among current members (EQUAL) or fails validation (CUSTOM/PERCENTAGE); the server (H-D5) would accept keeping them. Reachable by the OWNER on every orphaned Expense (the new H-D4 feature) and by any creator whose participant left. Minimal fix: in `editDraft` keep all `split.userId`; have the page pass former members referenced by the expense (names from `getExpenseDisplayNames`, label `(left)`) as extra non-selectable-to-add rows/options for that edit only; or, smaller, restrict editing of an Expense that names a former member to the description/category fields and disable the amount/split fields. Decide before merge or record as accepted.
- m1 (Minor): member-service.ts acceptTripInvite reads the removal row outside the creating transaction. A remove racing the removed user's own accept can leave the member in and delete the removal row. Needs a millisecond-window race by the removed user themself; owner can remove again. Acceptable; fix if wanted: read the row inside an interactive transaction before create.
- m2 (Minor): invite `iat` is whole seconds; a link issued in the same second after a removal is refused as MEMBER_REMOVED (conservative side). Acceptable.
- n1 (Note): deleting an Expense has no confirmation (pre-existing; docs/13 §39).
- n2 (Note): plan integration run hit a network timeout to Liveblocks; rerun alone passes. Environmental.

## Not verified

Real Liveblocks cutover during remove (provider tests not run); visual check of the H3 screenshots (not opened); production migration; Neon.
