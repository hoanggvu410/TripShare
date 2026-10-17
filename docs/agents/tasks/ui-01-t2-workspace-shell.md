# Task Contract: UI-01-T2 — Consistent trip workspace shell

- Task ID: UI-01-T2
- Milestone: UI-01 (post-REF-01 maintenance; not M9)
- Role: FRONTEND
- Baseline: `ui/ui-01-p0` after UI-01-T1 is merged into the branch
- Objective: The four trip tabs (Overview, Plan, Expenses, Members) show the same tab counts, owner badge and header controls, and each tab has its own loading skeleton (D6, D7).
- Dependencies: UI-01-T1
- Parallel group: sequential

## Allowed files

- `src/app/trips/[tripId]/_components/workspace/**` (new: server helper that loads place/expense/member counts and viewer role; shared header/tab composition)
- `src/app/trips/[tripId]/page.tsx`, `plan/page.tsx`, `expenses/page.tsx`, `members/page.tsx`
- `src/app/trips/[tripId]/plan/loading.tsx`, `expenses/loading.tsx`, `members/loading.tsx` (new)
- `src/modules/trips/ui/trip-header.tsx`, `trip-tabs.tsx`, `trip-navigation.ts` and their tests
- Colocated tests for any new component

- Amendment (Orchestrator, during T2, with evidence): `src/app/trips/[tripId]/page.tsx` and `loading.tsx` move into the route group `src/app/trips/[tripId]/(overview)/` (URL unchanged). On a full page load the parent `loading.tsx` streamed the Overview skeleton before each tab's own skeleton, because it wraps every child segment. Inside the group it wraps only the Overview page. `src/app/trips/[tripId]/error.tsx` stays (its copy is Overview-specific but moving it would drop the tabs back to the My Trips error boundary) — backlog for P2.

## Forbidden files

- `prisma/**`, `src/generated/**`, any `src/modules/*/server/**` or `domain/**` file
- `src/shared/layout/**`, `src/shared/ui/**`, `src/app/globals.css`, `package.json`, `eslint.config.mjs`
- `src/app/trips/[tripId]/loading.tsx` (stays the Overview skeleton)
- all files not listed under Allowed files

## Frozen contracts

- D6: Plan count = saved places; Expenses = expenses; Members = members; all three counts appear on every tab.
- D7: Overview keeps the bento hero. Back to My Trips, Manage & share (owner only), tab row and the "Trip owner" badge appear in the same place on all four tabs.
- Counts are read only through `@/modules/<module>/server` entrypoints from the app composition layer; no module imports a higher-ranked module (ESLint boundaries must pass).
- Server authorization is unchanged; the helper must not widen what a non-member can read.

## Required tests

- Component tests for the shared header/tab composition (owner vs member, counts present).
- `gates` skill, mode `full`; `test:integration` is not required unless a server file changes (it must not).
- Playwright MCP screenshots of the four tabs at 1440 and 390 in light mode, plus one throttled navigation showing each tab's own skeleton.

## Stop conditions

- A count needs a new query or service function in a module.
- A consistent header requires changing `src/shared/layout/**` or a shared primitive.
- Plan-page realtime behavior would change.

## Acceptance criteria

- Opening Plan, Expenses or Members no longer shows "Loading trip overview…".
- Tab counts and owner badge are identical across the four tabs for the same trip and viewer.

## Handoff format

- Use `docs/agents/handoff-template.md`, with screenshot paths and commands run.
