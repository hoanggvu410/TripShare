# WI-I1 handoff evidence

Worktree `D:/tripshare-worktrees/wave-i`, branch `wave-i/wi`. The short handoff goes to the Orchestrator; this file holds the evidence.

## Steps and results

- Schema: enum `PublicPlanSpendTier`, 6 `PublicPlan` columns, 2 indexes (`prisma format` realigned the whole model block).
- Migration `20261201000000_public_plan_spend`: DDL from `prisma migrate diff --from-schema <HEAD schema> --to-schema prisma/schema.prisma --script`, plus the I-D12 backfill `UPDATE`. The schema engine will not diff without a datasource, so a throwaway config with a dummy URL (`127.0.0.1:1`) was used and deleted. Nothing connected.
- `corepack pnpm db:generate`: Generated Prisma Client (7.10.0).
- `node scripts/check-test-db.mjs`: the first two runs printed "DATABASE_URL_TEST is not set" (env files not copied yet); later runs printed `host=localhost db=tripshare_test`.
- `NODE_ENV=test corepack pnpm exec prisma migrate deploy`: applied to `tripshare_test` (localhost).
- `corepack pnpm exec prisma migrate deploy`: applied to `tripshare_dev` (Prisma printed `localhost:5432` before applying). Neon was not touched.
- Backfill check on dev: `prisma db execute` ran a read-only DO block that raises its counts. Result: `total=15 missing=0 wrong=0`. All 15 plans with a source Trip got `groupSize` equal to the current TripMember count.

## Gates (run sequentially)

| Command | Result |
| ------- | ------ |
| `corepack pnpm typecheck` | exit 0 |
| `corepack pnpm lint` | exit 0 |
| `corepack pnpm format:check` | All matched files use Prettier code style |
| `corepack pnpm test:unit --maxWorkers=2` | 117 files / 1088 tests passed (197 s) |
| `node scripts/check-client-boundary.mjs` | 62 client entry files, 0 server leak(s) |
| `rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips` | 1 / 1 |
| `corepack pnpm build` | Compiled successfully. 2 Turbopack warnings "Dynamic filesystem access", both in photo storage code (`readFile(target)`, `localRoot()`); this task did not touch those files |
| `corepack pnpm test:integration` (run 1) | 20/21 files, 275/276. One failure: the detail-route `toEqual` allowlist at `public-plan.integration.test.ts:1044` lacked `groupSize`/`spend`. This was an expected allowlist update; the assertion was updated |
| `vitest run --config vitest.integration.config.mts src/test/integration/public-plan.integration.test.ts` | 24/24 |
| `corepack pnpm test:integration` (run 2) | 21/21 files, 276/276 passed (522 s) |
| `git diff --check` | clean |

The integration config already runs files one at a time (`fileParallelism: false`), so `--maxWorkers` was not passed.

## New tests

- `spend.test.ts` (unit), all from the acceptance list:
  - thresholds at 799,999 / 800,000 / 2,500,000 / 2,500,001 VND
  - USD cents at the boundaries
  - JPY, and IDR with its fractional rate
  - a currency missing from the table (CHF and `constructor`) gives `null`
  - group size 0, days 0, negative or fractional input gives `null`
  - the 14 rates and the filter lists
  - `showSpend` defaults to true; strict schema; `people=4` and `spend=LOW` are rejected
- `public-plan.integration.test.ts`, new describe "Wave I public plan spend and group size":
  - publish without Expenses: the SettlementPayment is ignored and spend is null
  - an old body without the key publishes spend (`showSpend: true`)
  - publish with an Expense gives MEDIUM
  - republish after a new member and a new Expense recomputes: HIGH, values checked in the DB and in the list route
  - `showSpend: false` stores all four spend columns as null; `spend=medium` does not return the plan; a republish shows spend again
  - a USD Trip: `"250.50"` total, `"62.62"` per person per day
  - filters `people` = `1`, `2`, `3-5`, `6+`; `spend` = `low`, `medium`, `high`
  - `people=3-5&spend=medium&sort=likes`, including its likes cursor across 2 pages
  - `people=4`, `people=3-6`, `spend=LOW` and `spend=cheap` return 400 `VALIDATION_ERROR`

## Notes for I3

- `buildDiscoverHref` (UI, I3) does not carry `people`/`spend` yet. The page applies both filters, but the "next page" and sort links drop them until I3 adds them.
- Domain `spend.ts` is client-safe (no Prisma), so client components can import `PEOPLE_FILTERS`/`SPEND_FILTERS`.
