# Task Contract: M6-F2 — Trip Overview integration

- Task ID: M6-F2
- Milestone: M6
- Role: FRONTEND
- Baseline: integrated M6-B2 + M6-F1 commit
- Objective: expose real OWNER publication management on Trip Overview and cover the flow in E2E.
- Dependencies: M6-B2, M6-F1
- Parallel group: sequential integration

## Allowed files

- `src/app/trips/[tripId]/page.tsx`
- `src/test/e2e/publication-flow.spec.ts`

## Forbidden files

- Prisma/generated/domain/service/API files
- shared navigation/theme/layout/primitives
- Discover/public list/detail/clone routes or UI
- all files not listed under Allowed files

## Frozen contracts

- `docs/plans/18-m6-detailed-implementation-plan.md` / `M6-FREEZE-01`
- integrated publication component and backend API

## Required tests

- targeted Playwright publication test
- `corepack pnpm typecheck`
- `git diff --check`

## Stop conditions

- contract mismatch, need for navigation/global primitive change, fake data, or M7/M8 behavior

## Acceptance criteria

- only OWNER receives publication management UI;
- real publish/unpublish/republish flow works from Trip Overview;
- MEMBER sees no control;
- no Discover exposure or hydration error.

## Handoff format

- Use `docs/agents/handoff-template.md` with route, E2E, responsive/accessibility, and scope evidence.

