# Task Contract: M7-F1 — Discover list and navigation

- Task ID: M7-F1
- Milestone: M7
- Role: FRONTEND
- Baseline: integrated M7-B1 commit
- Objective: Connect the approved Discover design to real public list data and expose milestone-correct navigation.
- Dependencies: M7-B1
- Parallel group: M7-P1 with M7-F2

## Allowed files

- `src/components/community/discover.tsx`
- `src/components/community/discover.test.tsx`
- `src/app/discover/**`
- `src/components/layout/global-navbar.tsx`
- `src/components/layout/global-navbar.test.tsx`
- `src/mocks/public-plans.ts` (delete if unused)

## Forbidden files

- `prisma/**`, `src/services/**`, `src/domain/**`, API routes
- public detail files owned by M7-F2
- auth/security, package/config, Trip workspace files
- clone/M8 behavior
- all files not listed above

## Frozen contracts

- M7-O1 and integrated M7-B1 DTO/service contract
- approved UI foundation and M7 responsive/navigation boundary

## Required tests

- Discover and GlobalNavbar component tests
- `corepack pnpm typecheck`
- targeted formatting and `git diff --check`

## Stop conditions

- need for facet/count API or fake data
- DTO/service mismatch
- need to edit a forbidden/shared file
- pressure to expose clone or other M8 behavior

## Acceptance criteria

- `/discover` uses real data with search/filter/keyset continuation
- no production mock data or fabricated counts
- accessible loading/empty/invalid-query states
- Discover active navigation works desktop/mobile
- responsive/light/dark visual direction preserved

## Handoff format

- Use `docs/agents/handoff-template.md`.
