# Task Contract: M7-B1 — Public read backend

- Task ID: M7-B1
- Milestone: M7
- Role: BACKEND
- Baseline: `main` at the M7-O1 freeze commit
- Objective: Implement frozen public list/detail DTOs, validation, opaque cursor, service methods, API routes, and backend tests without schema changes.
- Dependencies: M7-O1 contract freeze
- Parallel group: sequential contract owner

## Allowed files

- `src/domain/public-plan/dto.ts`
- `src/domain/public-plan/validation.ts`
- `src/domain/public-plan/cursor.ts`
- `src/services/public-plan-service.ts`
- `src/app/api/v1/public-plans/route.ts`
- `src/app/api/v1/public-plans/[publicPlanId]/route.ts`
- `src/test/unit/public-plan-domain.test.ts`
- `src/test/integration/public-plan.integration.test.ts`

## Forbidden files

- `prisma/**`
- UI, navigation, E2E, package/config, auth/security, and lifecycle files
- clone/M8 routes or services
- all files not listed above

## Frozen contracts

- M7-O1 in `docs/plans/19-m7-detailed-implementation-plan.md`
- Community/API/service/auth contracts in docs 03/04/05/11/15
- no migration; public reads only persisted `PUBLISHED` rows

## Required tests

- targeted PublicPlan unit tests
- targeted PostgreSQL PublicPlan integration tests
- `corepack pnpm typecheck`
- targeted formatting and `git diff --check`

## Stop conditions

- schema/index change appears necessary
- contract cannot be met without private Trip/Yjs/Liveblocks access
- ambiguity in cursor, error, privacy, or public DTO contract
- any need to edit a forbidden file

## Acceptance criteria

- frozen list/detail routes and DTOs implemented
- strict cursor and query validation
- deterministic keyset/filter/search behavior proven against PostgreSQL
- hidden/missing privacy behavior and allowlists proven
- no M8 behavior

## Handoff format

- Use `docs/agents/handoff-template.md` with commit, exact files, test evidence, risks, and decisions.
