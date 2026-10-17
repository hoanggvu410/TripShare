# Task Contract: M8-B3 — Clone lock-order remediation

- Task ID: M8-B3
- Milestone: M8
- Role: BACKEND
- Baseline: integrated `main` after M8-V1 finding
- Objective: Remove the clone/author-disable deadlock by aligning User/PublicPlan lock order and add a deterministic regression test.
- Dependencies: M8-B1, M8-B2, M8-F1, M8-I1, M8-V1 finding, M8-O1-A2 freeze
- Parallel group: sequential remediation

## Allowed files

- `src/services/clone-plan-service.ts`
- `src/test/integration/clone-plan.integration.test.ts`

## Forbidden files

- `prisma/**`
- DTO, validation, route, UI, auth/account-disable, package/config, migration, and M9 files
- all files not listed under Allowed files

## Frozen contracts

- `docs/plans/20-m8-detailed-implementation-plan.md`, including M8-O1-A2
- canonical account-disable order remains User before authored PublicPlan
- malformed JSON remains `INVALID_JSON`; valid JSON schema failures remain `VALIDATION_ERROR`
- public/missing source privacy remains indistinguishable `404 PUBLIC_PLAN_NOT_FOUND`

## Required tests

- targeted clone integration suite, including a real clone-versus-source-author-disable race
- `corepack pnpm lint`
- `corepack pnpm typecheck`
- `git diff --check`

## Stop conditions

- schema/migration, auth-service, route/DTO, dependency, or product-contract change appears necessary
- deterministic ordering cannot preserve the existing privacy and transaction contracts
- destructive database action exceeds dedicated test safeguards
- work would enter M9

## Acceptance criteria

- Clone discovers author identity without treating the unlocked row as authoritative eligibility.
- Cloner and source-author User rows are locked once in deterministic ID order before PublicPlan lock.
- The locked PublicPlan is rechecked as `PUBLISHED` and remains the authoritative clone source.
- Concurrent source-author disable and clone complete without deadlock/raw 500 and resolve to an allowed serialized outcome.
- Existing cloner-disable, unpublish, rollback, remap, privacy, and attribution tests remain green.

## Handoff format

- Use `docs/agents/handoff-template.md`.
- Include commit, exact files, SQL lock order, race-test evidence, commands/results, risks, and deviations.
