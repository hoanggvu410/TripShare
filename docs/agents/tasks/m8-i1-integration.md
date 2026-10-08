# Task Contract: M8-I1 — Clone integration and E2E

- Task ID: M8-I1
- Milestone: M8
- Role: FRONTEND
- Baseline: integrated M8-B1 + M8-F1
- Objective: Prove the complete publish/explore/clone/private-Trip workflow and update only stale compatibility assertions.
- Dependencies: M8-B1, M8-F1
- Parallel group: sequential

## Allowed files

- `src/test/e2e/community-flow.spec.ts`
- explicitly necessary existing E2E assertions that became stale because M8 is now real

## Forbidden files

- production code
- Prisma/migrations, services, DTOs, auth/security, package/config
- M9 files or behavior
- all files not listed under Allowed files

## Frozen contracts

- M8-O1 and integrated M8-B1/F1 behavior

## Required tests

- targeted Community Playwright flow
- affected E2E files
- lint/typecheck for touched tests
- `git diff --check`

## Stop conditions

- production behavior fails and requires a fix
- assertion would need weakening
- test environment would touch a non-test database
- work would enter M9

## Acceptance criteria

- E2E covers anonymous login boundary, authenticated dialog, clone creation, redirect, attribution, source hide behavior, and clone independence observable through supported UI/API.
- Test data is isolated to fail-closed `tripshare_test` conventions.

## Handoff format

- Use `docs/agents/handoff-template.md`.
- Include exact tests/results, commits, environment constraints, and remediation requests.
