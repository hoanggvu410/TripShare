# Task Contract: M6-B1 — PublicPlan schema and migration

- Task ID: M6-B1
- Milestone: M6
- Role: BACKEND
- Baseline: assigned branch at the recorded M6 freeze commit
- Objective: implement the frozen `006_public_plan` physical schema and generated Prisma client.
- Dependencies: M6-O1 / `M6-FREEZE-01`
- Parallel group: sequential schema owner

## Allowed files

- `prisma/schema.prisma`
- `prisma/migrations/20261004000000_public_plan/migration.sql`
- `src/generated/prisma/**`

## Forbidden files

- migrations 001–005
- application services, routes, components, tests, package/config, docs
- all files not listed under Allowed files

## Frozen contracts

- schema, checks, FKs, lineage, and indexes in `docs/plans/18-m6-detailed-implementation-plan.md` / `M6-FREEZE-01`
- ERD in `docs/02-erd-final.md`
- this task is the exclusive schema/migration/generated-client owner

## Required tests

- `corepack pnpm exec prisma format`
- `corepack pnpm exec prisma validate`
- `corepack pnpm exec prisma generate`
- `git diff --check`

## Stop conditions

- any change to migrations 001–005, migration order, frozen fields/FKs/checks/indexes, or need for destructive database action
- any required write outside the allowlist

## Acceptance criteria

- Prisma model and migration exactly implement the freeze;
- migration is PostgreSQL-safe and contains every required raw SQL check/index;
- no M7/M8 behavior is implemented beyond frozen lineage schema.

## Handoff format

- Use `docs/agents/handoff-template.md`.
- Include commits, changed files, validation evidence, and any migration risk.

