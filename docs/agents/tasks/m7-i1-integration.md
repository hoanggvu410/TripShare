# Task Contract: M7-I1 — Explore integration and E2E

- Task ID: M7-I1
- Milestone: M7
- Role: FRONTEND
- Baseline: integrated M7-F1 and M7-F2
- Objective: Validate and complete the real anonymous list/detail flow, compatibility assertions, and browser coverage.
- Dependencies: M7-B1, M7-F1, M7-F2
- Parallel group: sequential integration

## Allowed files

- `src/test/e2e/community-flow.spec.ts`
- existing E2E files whose stale “Discover absent” assertions require correction
- M7 UI files from F1/F2 only for integration defects explicitly found

## Forbidden files

- `prisma/**`, migrations, shared DTOs/API contracts, backend services/routes
- auth/security, package/config, M8 clone code
- unrelated application files

## Frozen contracts

- M7-O1 and integrated backend/frontend behavior
- M8 remains absent

## Required tests

- targeted Community Playwright flow
- affected component tests
- `corepack pnpm typecheck`
- targeted formatting and `git diff --check`

## Stop conditions

- contract/backend defect requiring B1 owner
- product ambiguity or M8 dependency
- any destructive shared-database action not isolated to test data

## Acceptance criteria

- anonymous list/search/filter/pagination/detail flow passes
- hidden plan cannot be read publicly
- desktop/mobile/light/dark/navigation/hydration checks pass
- old milestone assertions are corrected without weakening unrelated coverage

## Handoff format

- Use `docs/agents/handoff-template.md`.
