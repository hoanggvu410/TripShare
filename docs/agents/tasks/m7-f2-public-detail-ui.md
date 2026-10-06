# Task Contract: M7-F2 — Public Plan detail UI

- Task ID: M7-F2
- Milestone: M7
- Role: FRONTEND
- Baseline: integrated M7-B1 commit
- Objective: Implement the anonymous persisted-snapshot detail page and read-only public map without M8 clone behavior.
- Dependencies: M7-B1
- Parallel group: M7-P1 with M7-F1

## Allowed files

- `src/components/community/public-plan-detail.tsx`
- `src/components/community/public-plan-detail.test.tsx`
- `src/components/community/public-plan-map.tsx`
- `src/app/plans/[publicPlanId]/**`

## Forbidden files

- `prisma/**`, `src/services/**`, `src/domain/**`, API routes
- Discover/navigation files owned by M7-F1
- auth/security, package/config, private Plan/Trip components
- clone/M8 behavior
- all files not listed above

## Frozen contracts

- M7-O1 and integrated M7-B1 public detail DTO/service
- detail reads only persisted snapshot and maps snapshot-local keys

## Required tests

- public detail component tests
- `corepack pnpm typecheck`
- targeted formatting and `git diff --check`

## Stop conditions

- need to read private Trip/Yjs/Liveblocks data
- invalid persisted snapshot contract
- need to edit shared map/private workspace or forbidden files
- pressure to add clone CTA/behavior before M8

## Acceptance criteria

- `/plans/[publicPlanId]` renders metadata, relative days, places, read-only map
- hidden/missing use identical not-found behavior
- no private/realtime fields or controls
- responsive/light/dark/accessibility behavior is valid

## Handoff format

- Use `docs/agents/handoff-template.md`.
