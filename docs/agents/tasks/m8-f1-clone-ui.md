# Task Contract: M8-F1 — Clone and attribution UI

- Task ID: M8-F1
- Milestone: M8
- Role: FRONTEND
- Baseline: integrated M8-B1 commit
- Objective: Add the real Clone CTA/dialog/API integration, success redirect, and Trip attribution presentation.
- Dependencies: M8-O1, merged M8-B1
- Parallel group: sequential

## Allowed files

- `src/components/community/clone-plan-dialog.tsx`
- `src/components/community/clone-plan-dialog.test.tsx`
- `src/components/community/public-plan-detail.tsx`
- `src/components/community/public-plan-detail.test.tsx`
- `src/components/trips/trip-attribution.tsx`
- `src/components/trips/trip-attribution.test.tsx`
- `src/app/plans/[publicPlanId]/page.tsx`
- `src/app/trips/[tripId]/page.tsx`

## Forbidden files

- `prisma/**`, services, shared DTO/validation/API contracts
- auth/security behavior
- global navigation/theme/layout primitives
- package/config files
- E2E files until M8-I1
- M9 or unrelated milestone files
- all files not listed under Allowed files

## Frozen contracts

- M8-O1 and merged M8-B1 DTO/API
- approved UI foundation and existing Dialog/Input/Button primitives

## Required tests

- targeted component/page tests
- `corepack pnpm lint`
- `corepack pnpm typecheck`
- `git diff --check`

## Stop conditions

- backend DTO/API is insufficient or changes
- work requires a shared primitive/global navigation change
- UI would expose fake behavior or M9 scope
- a new dependency is needed

## Acceptance criteria

- Anonymous CTA uses a safe login callback.
- Authenticated CTA opens an accessible dialog with frozen fields and states.
- Real API errors are surfaced; success redirects to the new Trip.
- Trip attribution links only when currently public.
- Responsive, keyboard, focus, light/dark, and reduced-motion behavior remain correct.

## Handoff format

- Use `docs/agents/handoff-template.md`.
- Include routes/components, accessibility/responsive evidence, commits, tests, deviations, and risks.
