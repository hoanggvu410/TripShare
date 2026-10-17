# Task Contract: UI-01-T3 — Global nav state inside a trip

- Task ID: UI-01-T3
- Milestone: UI-01 (post-REF-01 maintenance; not M9)
- Role: FRONTEND (exclusive owner of `src/shared/layout/**` for UI-01 P0)
- Baseline: `ui/ui-01-p0` after UI-01-T2
- Objective: Inside any `/trips/[tripId]/**` route the global nav highlights "My Trips" (D4); the Expenses picker remains a shortcut that opens the trip picker.
- Dependencies: UI-01-T2
- Parallel group: sequential

## Allowed files

- `src/shared/layout/global-navbar.tsx`, `src/shared/layout/global-navbar.test.tsx`
- `src/shared/layout/expense-trip-picker.tsx`, `src/shared/layout/expense-trip-picker.test.tsx`

## Forbidden files

- everything outside Allowed files

## Frozen contracts

- D4: "My Trips" is active on `/trips`, `/trips/new` and every `/trips/[tripId]/**` route, including `/expenses`. "Explore" is active on `/discover` and `/plans/**`. The Expenses picker is never shown as the active nav item.
- Nav destinations, labels, order and the mobile menu structure stay as they are.

## Required tests

- Update `global-navbar.test.tsx` for: trip overview, trip expenses, `/plans/[id]`, `/discover`, `/trips/new`.
- `gates` skill, mode `quick`.

## Stop conditions

- The change requires altering nav destinations or the picker's behavior beyond its active state.

## Acceptance criteria

- Moving between the four trip tabs never changes which global nav item is highlighted.

## Handoff format

- Use `docs/agents/handoff-template.md`.
