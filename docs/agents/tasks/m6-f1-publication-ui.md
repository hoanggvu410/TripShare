# Task Contract: M6-F1 — Publication management UI

- Task ID: M6-F1
- Milestone: M6
- Role: FRONTEND
- Baseline: post-M6-B1 integration commit
- Objective: implement an accessible reusable OWNER publication management component against the frozen Trip-scoped API.
- Dependencies: M6-O1, M6-B1
- Parallel group: M6-P1 with M6-B2

## Allowed files

- `src/components/publication/publication-management.tsx`
- `src/components/publication/publication-management.test.tsx`

## Forbidden files

- Prisma/generated/domain/service/API files
- app pages, navigation, global theme/layout/primitives, package/config
- Discover/public list/detail/clone UI
- all files not listed under Allowed files

## Frozen contracts

- UI, request, management DTO, statuses, and error envelope in `docs/plans/18-m6-detailed-implementation-plan.md` / `M6-FREEZE-01`
- existing approved design foundation and current component APIs

## Required tests

- targeted component test
- `corepack pnpm typecheck`
- `git diff --check`

## Stop conditions

- API/DTO mismatch, shared primitive change, page/navigation edit, fake production data, new dependency, or later-milestone surface

## Acceptance criteria

- loading, never-published, published, unpublished, pending, error, publish/republish, and confirmed unpublish states;
- semantic labels, keyboard focus, disabled controls, responsive layout, light/dark token usage;
- no production mock source and no Discover exposure.

## Handoff format

- Use `docs/agents/handoff-template.md` with component/test/accessibility evidence.

