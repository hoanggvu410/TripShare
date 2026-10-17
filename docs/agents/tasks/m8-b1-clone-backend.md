# Task Contract: M8-B1 — Clone backend and attribution

- Task ID: M8-B1
- Milestone: M8
- Role: BACKEND
- Baseline: `main` at the M8-O1 freeze commit
- Objective: Implement the frozen clone DTO/validation/service/route transaction and Trip-detail attribution.
- Dependencies: M8-O1 contract freeze
- Parallel group: sequential

## Allowed files

- `src/domain/public-plan/dto.ts`
- `src/domain/public-plan/validation.ts`
- `src/services/clone-plan-service.ts`
- `src/services/trip-service.ts`
- `src/app/api/v1/public-plans/[publicPlanId]/clone/route.ts`
- `src/test/unit/public-plan-domain.test.ts`
- `src/test/integration/clone-plan.integration.test.ts`
- narrowly required existing Trip integration assertions in `src/test/integration/trip.integration.test.ts`

## Forbidden files

- `prisma/**`
- package/config/auth/security files
- UI/components/E2E files
- M9 or unrelated milestone files
- all files not listed under Allowed files

## Frozen contracts

- M8-O1 in `docs/plans/20-m8-detailed-implementation-plan.md`
- Community/API/ERD/auth/service/testing sources named there
- This task is the exclusive owner of clone DTO/API and Trip attribution mapping until merged.

## Required tests

- targeted PublicPlan domain unit tests
- targeted clone/trip PostgreSQL integration tests
- `corepack pnpm lint`
- `corepack pnpm typecheck`
- `git diff --check`

## Stop conditions

- schema/migration or dependency change appears necessary
- contract cannot preserve atomic relational/Yjs equality
- auth/error/source-lifecycle contract conflict
- destructive database action beyond the dedicated test safeguards
- work would enter M9

## Acceptance criteria

- Frozen route/DTO/errors/defaults implemented.
- One atomic transaction creates the independent clone graph with fresh IDs and matching Yjs/read model.
- Hidden/missing source is the same 404; actor/source lifecycle races are serialized.
- Trip detail computes safe current-status attribution without exposing private lineage.
- Rollback/privacy/independence and date/time/currency behavior have PostgreSQL evidence.

## Handoff format

- Use `docs/agents/handoff-template.md`.
- Include commits, exact files, transaction/locking evidence, test counts, deviations, risks, and decisions.
