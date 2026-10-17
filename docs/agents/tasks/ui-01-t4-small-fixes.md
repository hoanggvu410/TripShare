# Task Contract: UI-01-T4 — Small UX fixes

- Task ID: UI-01-T4
- Milestone: UI-01 (post-REF-01 maintenance; not M9)
- Role: FRONTEND (owner of `src/app/globals.css` while T4 runs; T0 owned it earlier)
- Baseline: `ui/ui-01-p0` after UI-01-T3
- Objective: Fix the isolated issues listed in §4 UI-01-T4 of `docs/plans/22-ui-01-consistency-plan.md`.
- Dependencies: UI-01-T3
- Parallel group: sequential

## Allowed files

- Explore empty states: `src/modules/community/ui/explore/discover.tsx`, `discover.test.tsx`, `src/app/discover/page.tsx`, `src/app/discover/page.test.tsx`
- Manage dialog: `src/app/trips/[tripId]/_components/management/trip-management-dialog.tsx` and its test, `src/modules/trips/ui/management/trip-actions.tsx`
- "Not shared" badge wrap: `src/modules/community/ui/publication/publication-management.tsx` and its test
- Edge password reveal: `src/app/globals.css` (one scoped rule only)
- Favicon: `src/app/icon.svg` (new)
- Logo label: `src/shared/layout/brand.tsx` and any test asserting its label

- Amendment (Orchestrator, after UI-01 P0 verification): `src/test/e2e/trip-flow.spec.ts` and `src/test/e2e/plan-flow.spec.ts`, selectors and assertions only. Both specs clicked "Switch to view-only" / "Switch to collaborative editing", which T4 replaced with the "Plan editing" segmented control; they now click "View-only" / "Everyone can edit" and assert `aria-pressed="true"`.

## Forbidden files

- `prisma/**`, `src/generated/**`, any `src/modules/*/server/**` or `domain/**` file, `package.json`, `eslint.config.mjs`
- all files not listed under Allowed files

## Frozen contracts

- Explore: "no public plans yet" (no filters applied) and "no results for these filters" are separate states; only the second offers "Clear filters".
- Manage dialog: on open, focus lands on a non-mutating element; the current edit mode is visible (Everyone can edit / View-only) and changing it uses the existing plan-mode API unchanged; "Delete trip" sits in a separated danger area and keeps its existing confirmation flow.
- Plan-mode and delete semantics, permissions and API calls are unchanged.
- Favicon follows the Next.js 16.3.6 metadata file convention: read `node_modules/next/dist/docs/` for the app icon convention before adding the file.
- Brand link label describes its destination (for example "TripShare home"), not "My Trips".

## Required tests

- Tests for both Explore empty states, Manage dialog initial focus and mode display, and the brand label.
- `gates` skill, mode `full`.
- Playwright MCP screenshots: Explore empty and filtered-empty, Manage dialog, login password field on Edge, favicon request returns 200.

## Stop conditions

- The plan-mode control needs a new API or permission change.
- The Edge fix needs more than a scoped CSS rule.

## Acceptance criteria

- No "Clear filters" without active filters; Manage dialog cannot switch plan mode from a stray Enter on open; Edge shows one eye icon; `/favicon.ico` or the generated icon no longer 404s.

## Handoff format

- Use `docs/agents/handoff-template.md`, with screenshot paths and commands run.
