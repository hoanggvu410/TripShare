# Task Contracts: Wave I (O1, I1, I4, I2, I3, V1, O2)

## Shared header (applies to every task below)

- Milestone: Wave I. Plan `docs/plans/38-wave-i-plan-editing-explore-filters-plan.md`, **FROZEN 2026-12-01**; the user approved I-D1…I-D12 that day. Parent: `main` @ `d5f56c8` plus the plan/contract docs commit.
- Branch and worktree: one branch `wave-i/wi` in `D:/tripshare-worktrees/wave-i`, created from `main` and set up with `corepack pnpm install --frozen-lockfile`. The user copies **both** `.env.local` and `.env.test.local` into it; check with `node scripts/check-test-db.mjs`. Tasks run **sequentially**: O1 → I1 → I4 → I2 → I3 → V1 → O2.
- Frozen contracts are read-only. If a task needs to change one, it stops with a decision request. Frozen: plan 38 §2 and the "Frozen contract" section below (enum, columns, migration name, validation keys, DTO shapes, UI texts quoted in plan 38 §4).
- Forbidden for all, unless the task block owns the path:
  - `package.json`, lockfile, `prisma/**`, `src/generated/**`
  - `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, `vitest*.mts`, `next.config.*`
  - theme tokens, `src/shared/**`, `src/auth.ts`, `src/modules/collaboration/**`
  - shared docs `docs/0x`, runbooks
  - the user's uncommitted files in `D:/tripshare`: `src/shared/ui/button.tsx`, `src/modules/expenses/ui/settle-up.tsx`, `src/app/ui-kit/page.tsx`. Do not touch them in the worktree either.
- No new dependency. No new dynamic `import()`; the module-exception count stays 1/1. Module ranks from AGENTS.md apply; `community` may import `@/modules/expenses/domain/*`.
- Migration: only I1's `20261201000000_public_plan_spend`.
  - Apply it to `tripshare_test` with `NODE_ENV=test corepack pnpm exec prisma migrate deploy`, and to dev with the normal dev deploy.
  - **Never apply it to Neon.** The user does that before the push.
- Test database and machine load:
  - One task at a time on the test DB. Run `node scripts/check-test-db.mjs` before any integration or E2E run; port 3000 must be free before E2E.
  - Vitest `--maxWorkers=2` at most; one heavy job at a time; E2E one spec file per command. The machine blue-screens under heavy load.
  - Write partial results to the handoff file as you go.
- Start by reading only:
  - `docs/agents/STATUS.md`
  - `docs/agents/REPO-MAP.md`, after `node scripts/repo-map.mjs --check`
  - plan 38: TL;DR, §2, §3, and your §4 subsection
  - the frozen contract below, and your task block
  - Next.js 16: read the relevant guide in `node_modules/next/dist/docs/01-app/` before editing a route or page.
- Gates before handoff: the `gates` skill in quick mode (typecheck, lint, format, unit, client boundary, module-exception count 1/1), plus the commands named in your block.
- Shared docs are written only by O2. Other tasks put doc text and its insertion point in `docs/plans/wi-drafts/<id>-docs.md`.
- Stop conditions:
  - a new dependency
  - a change to a frozen contract, route, error code or permission
  - writing outside the allowlist
  - a product decision not in plan 38
  - Next.js 16 behaviour that differs from its docs
  - a contrast failure in I4 that needs a token or `Button` change
- Handoff:
  - Use `docs/agents/handoff-template.md`: ≤ 40 lines plus one table. Long evidence goes to `docs/plans/wi-drafts/<id>-handoff.md`.
  - Every "PASS" names the command and its observed result.
  - Commit messages: `feat(wi-<id>): …` / `fix(wi-<id>): …`. Stage explicit paths only, and end with the attribution line from the session's system-reminder.

## Frozen contract (WI-O1)

**Prisma** (`prisma/schema.prisma`). New enum `PublicPlanSpendTier { LOW MEDIUM HIGH }`. New fields on `PublicPlan`:

| Field | Type |
| ----- | ---- |
| `groupSize` | `Int?` |
| `showSpend` | `Boolean @default(false)` |
| `spendCurrency` | `String? @db.VarChar(3)` |
| `spendTotalMinor` | `BigInt?` |
| `spendPerPersonDayMinor` | `BigInt?` |
| `spendTier` | `PublicPlanSpendTier?` |

- Indexes: `@@index([status, spendTier, publishedAt(sort: Desc), id(sort: Desc)])` and `@@index([status, groupSize, publishedAt(sort: Desc), id(sort: Desc)])`.
- Migration `prisma/migrations/20261201000000_public_plan_spend/migration.sql`: the generated DDL, plus the `groupSize` backfill `UPDATE` in plan 38 §4.1 (I-D12).

**Domain** (`src/modules/community/domain/spend.ts`):
- `SPEND_TIER_THRESHOLDS_VND = { lowBelow: 800_000, highAbove: 2_500_000 }`. MEDIUM includes both bounds.
- `SPEND_RATES_TO_VND`: the 14 currencies and values in plan 38 §4.1, with a dated comment.
- `perPersonPerDayMinor(totalMinor: bigint, groupSize: number, days: number): bigint | null`: floor division; returns `null` if `groupSize < 1` or `days < 1`.
- `spendTierFor(currency: string, perPersonPerDayMinor: bigint): PublicPlanSpendTier | null`
- `PEOPLE_FILTERS = ["1", "2", "3-5", "6+"] as const`
- `SPEND_FILTERS = ["low", "medium", "high"] as const`

**Validation** (`community/domain/validation.ts`):
- `publishPlanSchema` gains `showSpend: z.boolean().default(true)`. It stays `.strict()`; an old body without the key stays valid.
- `publicPlanListQuerySchema` gains `people: z.enum(PEOPLE_FILTERS).optional()` and `spend: z.enum(SPEND_FILTERS).optional()`.

**DTO** (`community/domain/dto.ts`):

```ts
export type PublicPlanSpendTier = "LOW" | "MEDIUM" | "HIGH";
export interface PublicPlanSpendDto {
  tier: PublicPlanSpendTier | null; // null: currency has no rate (I-D2)
  currency: string; // Trip currency at publish time
  total: string; // canonical decimal string
  perPersonPerDay: string; // canonical decimal string, rounded down
}
// PublicPlanListItemDto (so also PublicPlanDetailDto) gains:
//   groupSize: number | null;
//   spend: PublicPlanSpendDto | null;  // null when hidden, no expenses, or published before Wave I
// PublicPlanManagementDto gains:
//   groupSize: number | null;
//   showSpend: boolean;
//   spend: PublicPlanSpendDto | null;
```

Canonical decimal strings use the existing money helpers (`minorUnitsToDecimalString` with `currencyPrecision`), the same as Expense DTOs.

## I1 — Spend and group size on public plans (BACKEND)

- Role and dependencies: backend; depends on O1.
- Goal:
  - Publishing stores the group size, and, if `showSpend`, the trip's spend and tier.
  - The public list filters by `people` and `spend`.
  - Every public-plan DTO exposes the frozen fields.
- Allowed files (with their tests):
  - `prisma/schema.prisma`, `prisma/migrations/20261201000000_public_plan_spend/migration.sql`
  - `src/modules/community/domain/{spend.ts,spend.test.ts,validation.ts,dto.ts}`, and `validation.test.ts` if present
  - `src/modules/community/server/public-plan-service.ts`, plus colocated unit tests
  - `src/app/api/v1/public-plans/route.ts`, `src/app/api/v1/trips/[tripId]/publication/route.ts` (only if parsing needs it)
  - `src/app/discover/page.tsx`: only pass `people` and `spend` into the schema parse and `listPublicPlans`. No UI changes; I3 owns those.
  - `src/test/integration/*.integration.test.ts`: only the assertions on public-plan DTO keys and values, plus new cases in `public-plan.integration.test.ts`
  - TypeScript fixtures that must gain the new DTO keys to keep typecheck green, e.g. `community/ui/**/*.test.tsx` and `*.fixture.ts`. Change the data only; do not change UI code.
- Required behaviour (plan 38 §4.1):
  - Inside the `publishPlan` transaction: `groupSize = tripMember.count`.
  - If `showSpend`, sum `Expense.amount` for the trip (exclude `SettlementPayment`). A sum of 0 means all spend columns are `null`; otherwise store currency, total, per-person-per-day (`days = snapshot.days.length`) and tier.
  - If `!showSpend`, the spend columns are `null`. Always store `showSpend`. A republish recomputes everything.
  - The list SQL adds the `people` and `spend` conditions; `null` rows are excluded. The cursor format does not change.
  - `getTripPublication`, `listPublicPlans` and `getPublicPlan` map the new fields. The DTOs are frozen above.
  - Run `corepack pnpm db:generate` after the schema edit, then apply the migration to the test DB (see header).
- Acceptance:
  - `spend.test.ts` covers: thresholds at 799,999 / 800,000 / 2,500,000 / 2,500,001 VND; a USD trip; a currency missing from the table (`tier` `null`); groupSize 0 or days 0 (`null`).
  - Integration covers: publish with and without expenses; `showSpend: false` stores no spend; old body without `showSpend`; republish after a new expense changes the total; `people=3-5`; `spend=medium`; both filters with `sort=likes`; an invalid `people=4` returns 400.
  - Commands, run sequentially:
    - `gates` quick
    - `corepack pnpm build`
    - the **full** integration suite: `corepack pnpm test:integration`, `--maxWorkers=2` if the script allows it. A shared DTO changed, so every allowlist test must pass. A Liveblocks network timeout is rerun alone before it is judged.
- Out of scope: any UI change (I3), seeds, Neon production, `clonePublicPlan`.

## I4 — Add expense inside Group total (FRONTEND)

- Depends on I1 committed (sequential branch only; there is no code dependency).
- Allowed files: `src/modules/expenses/ui/expense-dashboard.tsx` (+ `.test.tsx`); `src/test/e2e/expense-flow.spec.ts` only if a selector must change.
- Behaviour: plan 38 §4.4 and I-D11. Accessible name stays "Add expense". The empty state gets "Add the first expense". No floating button.
- Acceptance:
  - `gates` quick.
  - E2E `expense-flow` (one command).
  - Screenshots at 1440 and 390 px, light and dark, in `docs/plans/wi-drafts/i4-*.png`, with the text and boundary contrast ratios measured.

## I2 — Plan item view/Edit, place picker, 24h time (FRONTEND)

- Depends on I4 committed.
- Allowed files: the "File của I2" list in plan 38 §4.2. Use the `impeccable` skill for the visual pass.
- Behaviour: plan 38 §4.2 and I-D6, I-D7, I-D9, I-D10. Save writes once with `updatePlanItem` in one `transact`; Cancel/Esc discard; one item in Edit at a time; "Add a new place…" adds to the requesting day after the place is created.
- Acceptance:
  - Unit tests: `parsePlanTime` (`7`, `730`, `7:5`, `1930`, `2400` rejected, empty); `updatePlanItem` (place + time + notes + day + index in one transaction, missing item returns a result the UI reports); keyboard behaviour of the picker.
  - `gates` quick.
  - E2E `plan-flow` and `community-flow`, one command each.
  - Screenshots at 1440 and 390 px, light and dark: view row, Edit open, picker open.

## I3 — Explore filters, card/detail spend, Publish checkbox (FRONTEND)

- Depends on I1 (DTO) and I2 committed.
- Allowed files: the "File của I3" list in plan 38 §4.3. The UI part of `src/app/discover/page.tsx` is now I3's.
- Behaviour: plan 38 §4.3. Labels: "People", "Budget", "Solo", "Budget / Mid-range / Premium", "Show total cost" and its description, exactly as written in §4.3.
- Acceptance:
  - `gates` quick.
  - E2E `publication-flow` and `community-flow`.
  - Screenshots of `/discover` with filters, a card, the plan detail and the Publish form, at 1440 and 390 px, light and dark.

## V1 — Independent verification (VERIFIER)

- Depends on I1–I4 committed. Read-only for source code.
- Scope: everything in plan 38 §5 under "Kiểm tra của V1":
  - full gates, build, the full integration suite
  - E2E `plan-flow`, `community-flow`, `publication-flow`, `expense-flow`, one per command
  - the manual Playwright checks, the screenshot set, and the visual alignment measurements
- Output: PASS/FAIL with findings by severity in `docs/plans/wi-drafts/v1-handoff.md`.

## O2 — Close (ORCHESTRATOR)

The user applies the migration to Neon production and confirms that `migrate status` is up to date. Then O2:
1. Merges `wave-i/wi` into `main` without touching the user's three uncommitted files.
2. Announces that the push deploys production, then pushes.
3. Runs a production smoke.
4. Runs `plan-closeout`.
