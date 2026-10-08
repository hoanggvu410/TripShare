# Task Contract: M8-B2 — Safe public-detail auth callback

- Task ID: M8-B2
- Milestone: M8
- Role: BACKEND
- Baseline: integrated M8-B1 plus M8-O1-A1
- Objective: Allow safe internal login callbacks to real `/plans/**` public-detail routes without weakening open-redirect protection.
- Dependencies: M8-B1, M8-O1-A1
- Parallel group: sequential

## Allowed files

- `src/lib/auth/redirect.ts`
- `src/test/unit/auth-redirect.test.ts`

## Forbidden files

- every other auth/security file
- Prisma/migrations, services, DTO/API, UI/E2E, package/config
- M9 or unrelated milestone files
- all files not listed under Allowed files

## Frozen contracts

- Existing same-origin relative redirect validation remains unchanged.
- Add only `/plans` and descendants to the internal path allowlist.
- External URLs, protocol-relative URLs, `/api/**`, and unrelated paths still fall back to `/trips`.

## Required tests

- `corepack pnpm exec vitest run src/test/unit/auth-redirect.test.ts --config vitest.config.mts`
- direct ESLint for touched files
- `corepack pnpm typecheck`
- `git diff --check`

## Stop conditions

- broader auth/session behavior is required
- a path other than `/plans` must be enabled
- a dependency/config change appears necessary
- work would enter M9

## Acceptance criteria

- `/plans/:publicPlanId` including safe query/hash survives login callback sanitization.
- Existing allowed paths remain accepted.
- External, protocol-relative, API, and unrelated paths remain rejected.

## Handoff format

- Use `docs/agents/handoff-template.md` with exact files, commit, tests, and security rationale.
