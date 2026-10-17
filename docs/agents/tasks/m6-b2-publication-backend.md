# Task Contract: M6-B2 — Publication backend and lifecycle

- Task ID: M6-B2
- Milestone: M6
- Role: BACKEND
- Baseline: post-M6-B1 integration commit
- Objective: implement snapshot projection, OWNER management service/API, lifecycle integration, and backend tests.
- Dependencies: M6-O1, M6-B1
- Parallel group: M6-P1 with M6-F1

## Allowed files

- `src/domain/public-plan/**`
- `src/services/public-plan-service.ts`
- `src/app/api/v1/trips/[tripId]/publication/route.ts`
- `src/services/trip-service.ts`
- `src/services/auth-service.ts`
- `src/test/unit/public-plan-domain.test.ts`
- `src/test/integration/public-plan.integration.test.ts`
- `docs/auth-account-lifecycle-runbook.md`

## Forbidden files

- `prisma/**`, `src/generated/**`
- UI/components/pages/navigation/theme
- public plan list/detail or clone routes/services
- package/config and all files not listed under Allowed files

## Frozen contracts

- `docs/plans/18-m6-detailed-implementation-plan.md` / `M6-FREEZE-01`
- `docs/03-api-routes.md`, `docs/04-auth-permissions.md`, `docs/05-services.md`
- this task exclusively owns shared PublicPlan DTO/validation/projector and auth/lifecycle production edits

## Required tests

- targeted unit PublicPlan domain tests
- targeted PostgreSQL PublicPlan integration tests
- `corepack pnpm typecheck`
- `git diff --check`

## Stop conditions

- frozen API/DTO/privacy/lifecycle change, new dependency, destructive DB action, provider credential/dashboard action, or any M7/M8 route

## Acceptance criteria

- exact management HTTP contract and OWNER authorization;
- deterministic deny-by-default snapshot;
- race-safe stable publication ID;
- idempotent unpublish;
- Trip/account lifecycle atomicity;
- no private data or later-milestone surface.

## Handoff format

- Use `docs/agents/handoff-template.md` with transaction/auth/privacy behavior and test evidence.

