# Task Contract: UI-01-T1 — Shared date and money formatters

- Task ID: UI-01-T1
- Milestone: UI-01 (post-REF-01 maintenance; not M9)
- Role: FRONTEND
- Baseline: branch `ui/ui-01-p0` at the commit that adds this contract
- Objective: Every date and money value in the UI is rendered by one shared module, following decisions D1–D3 of `docs/plans/22-ui-01-consistency-plan.md`.
- Dependencies: UI-01 plan approval (2026-10-17), UI-01-T0
- Parallel group: sequential (T0 → T1 → T2 → T3 → T4)

## Allowed files

- `src/shared/format/**` (new: `date.ts` and its colocated test)
- `src/shared/money/format-money.ts`, `src/shared/money/format-money.test.ts`
- Formatter call sites only (replace local formatters, keep JSX/copy/styles unchanged):
  - `src/modules/trips/ui/directory/trip-directory.tsx` and `trip-directory.test.ts`
  - `src/modules/expenses/ui/expense-dashboard.tsx` and `expense-dashboard.test.tsx`
  - `src/modules/community/ui/publication/publication-management.tsx` and its test
  - `src/modules/community/ui/explore/discover.tsx` and `discover.test.tsx`
  - `src/modules/community/ui/detail/public-plan-detail.tsx` and its test
  - `src/app/trips/[tripId]/_components/overview/trip-overview-data.ts`, `trip-overview-bento.tsx` and their tests
  - `src/app/trips/[tripId]/plan/page.tsx`, `src/app/trips/[tripId]/expenses/page.tsx`, `src/app/trips/[tripId]/members/page.tsx`, `src/app/trips/page.tsx`
- `src/test/e2e/expense-flow.spec.ts` (expected strings only)
- A new small client component for viewer-timezone timestamps, if needed, under `src/shared/format/`

- Amendment (Orchestrator, during T1): `src/modules/expenses/ui/expense-item.tsx` (`date` prop accepts a node so `LocalTime` can render without a nested `<time>`); `src/modules/planning/ui/collaborative-plan-workspace.tsx` (a local `dd/mm` day formatter missed by the original inventory).

## Forbidden files

- `prisma/**`, `src/generated/**`, `src/modules/*/server/**`, `src/modules/*/domain/**`
- `package.json`, `pnpm-lock.yaml`, `eslint.config.mjs`, `src/app/globals.css`, `src/shared/layout/**`, `src/shared/ui/**`
- all files not listed under Allowed files

## Frozen contracts

- D1 dates: trip range `12–16 Nov 2026`; cross-month `30 Oct – 2 Nov 2026`; cross-year shows both years; single day `15 Nov 2026`; timestamp `17 Oct 2026, 19:15`. No numeric `dd/mm` or `mm/dd` output anywhere.
- Calendar dates arrive as `YYYY-MM-DD` and must never be converted through a UTC-midnight `Date` that can shift the day.
- D2 money: `en-US` digit grouping, currency precision unchanged, `₫` label for VND, other currencies keep the code suffix (`90,400 JPY`, `10,760,000 ₫`). Arithmetic stays decimal-safe; formatting only.
- D3: `expenseDate` (timestamptz) is shown in the viewer's time zone, formatted on the client so server HTML cannot mismatch hydration.
- API/DTO shapes unchanged.

## Required tests

- New unit tests for `src/shared/format/date.ts`: same-month, cross-month, cross-year range, single day, timestamp, and a `YYYY-MM-DD` value that would shift under UTC conversion.
- Updated assertions in the listed tests; do not delete assertions to make them pass.
- `gates` skill, mode `full` (includes `node scripts/check-client-boundary.mjs`).
- `rg -n "Intl.DateTimeFormat" src --glob '!src/shared/format/**' --glob '!**/*.test.*'` returns nothing.
- Do not run `test:e2e`; report the updated E2E expectations for the Orchestrator.

## Stop conditions

- A value cannot be formatted per D1–D3 without changing an API/DTO or domain file.
- A call site needs JSX/layout changes beyond swapping the formatted string.
- Any listed test can only pass by weakening its assertion.

## Acceptance criteria

- Overview, Plan, Expenses, Members, My Trips, Explore, public plan detail and the publication panel all show D1 dates and D2 money.
- The seeded Kyoto expense "Machiya guesthouse" (08:00 JST, 12 Nov) shows 12 Nov 2026 for a viewer in Asia/Tokyo or Asia/Ho_Chi_Minh.
- No hydration warning from the expense list.

## Handoff format

- Use `docs/agents/handoff-template.md`. Include the list of replaced formatters (file:line before/after), commands run with results, and the E2E strings changed.
