<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Repository AI orchestration protocol

This file governs AI-assisted development in this repository. It is a development protocol, not TripShare runtime architecture. Do not add orchestration frameworks, MCP servers, queues, databases, or production dependencies to implement it.

## Current milestone boundary

Live state (milestones, branches, open decisions, user-owned actions) is in **`docs/agents/STATUS.md`**. Read it first; do not rebuild it from `docs/plans/`. Each plan in `docs/plans/` starts with a TL;DR: read that before the rest. Code navigation: `docs/agents/REPO-MAP.md` (generated; run `node scripts/repo-map.mjs --check` before trusting it).

- M0–M8 are complete. M9 (release) is tracked in `docs/plans/25-m9-release-plan.md`.
- Frozen plans after M9 work: UI-02 (28), AI-01 (29), Wave A (30), Wave B (31). The user opens feature work explicitly per plan; absent a frozen plan the feature freeze stands.
- The M6 DAG in `docs/agents/orchestrator.md` remains a worked orchestration example; it does not authorize implementation.
- At the end of every plan, wave or merged task group the Orchestrator runs the `plan-closeout` skill (regenerates the repo map, updates the plan TL;DR, rewrites STATUS, appends LOG, refreshes memory). Task Contracts start from `docs/agents/tasks/_template.md`; handoffs are ≤ 40 lines plus a table, long evidence goes to `docs/plans/wa-drafts/`.

## Roles and communication

- The user communicates with the **Orchestrator** only.
- The Orchestrator owns planning, contract freeze, task assignment, merge order, final gates, status updates, and user escalation.
- Backend, Frontend, and Verifier agents work only from an explicit Task Contract and return a structured handoff.
- Specialized agents must not silently make product or architecture decisions. They stop and report a decision request.
- Only the Orchestrator may declare a milestone complete.

Read the role instructions before acting:

- `docs/agents/orchestrator.md`
- `docs/agents/backend-agent.md`
- `docs/agents/frontend-agent.md`
- `docs/agents/verifier-agent.md`
- `docs/agents/task-contract.md`
- `docs/agents/handoff-template.md`

## Required workflow

1. Inventory the repository, applicable `AGENTS.md` files, current diff, milestone plan, and source-of-truth docs.
2. Identify unresolved decisions. Escalate them to the user; never guess.
3. Freeze shared contracts before dependent parallel work starts.
4. Build a dependency DAG and issue one Task Contract per node.
5. Assign disjoint file ownership. Two parallel tasks may not modify the same file or shared contract family.
6. Use isolated branches/worktrees when tasks truly run in parallel.
7. Require structured handoffs and review them before integration.
8. Merge in topological order, run an independent verification pass, then run final regression.
9. Update milestone docs/status only from observed evidence.

## Exclusive shared ownership

The Orchestrator must designate one owner at a time for:

- Prisma schema, migration history, and generated database contract;
- shared DTOs, validation schemas, public API contracts, and error envelopes;
- authentication, authorization, privacy, security, and account lifecycle behavior;
- package manifests, lockfiles, global configuration, CI, and cross-cutting architecture docs;
- global navigation, theme tokens, and shared layout primitives when changed by a milestone.

Frozen contracts are read-only to every other parallel task. A required change pauses dependents and returns control to the Orchestrator for re-planning.

## Module structure

Source is a modular monolith (REF-01, `docs/plans/21-ref-01-modular-monolith-plan.md`):

- `src/app/` — Next routing; pages and route handlers call module APIs. `src/app/**/_components/` (private, non-routed folders) is the composition layer: UI that combines several modules lives there, e.g. `src/app/[lang]/trips/[tripId]/_components/{overview,management}` (every page lives under `src/app/[lang]/`; `src/proxy.ts` rewrites `/x` to `/{lang}/x`, plan 39).
- `src/modules/<module>/{domain,server,ui}` for `collaboration`, `identity`, `trips`, `expenses`, `planning`, `community`. No repository layer; services call Prisma directly.
- `src/shared/` — db, env, http, calendar, money, UI primitives, global layout. `shared/` (except `layout/`) never imports modules.
- Server code is imported from outside its module only via `@/modules/<module>/server`; request/session helpers via `@/modules/identity/session`. `domain/` and `ui/` files are imported by path; there are no client barrels because they leak server code into browser chunks.
- `domain/` is pure; `ui/` imports server code as types only. In every layer (type imports included) a module may depend only on modules ranked below it: `collaboration` < `identity` < `trips` < `expenses`, `planning` < `community`; `expenses` and `planning` do not depend on each other. Cross-module UI composition belongs in `src/app/**/_components`, not in a module's `ui/`.
- `eslint.config.mjs` enforces these rules. Unit tests are colocated; integration, provider and E2E tests stay in `src/test/`.
- Tests (`**/*.test.ts`, `**/*.test.tsx`, `src/test/**`) are exempt from the boundary rules so they can `vi.mock` a higher-ranked module, e.g. `collaboration/server/liveblocks-webhook.test.ts` mocks `@/modules/planning/server`.
- Convention, not yet enforced (backlog): ESLint does not block a deep `import type` from `@/modules/<m>/server/*` in `ui/`, and module entrypoints (`server.ts`, `session.ts`) are checked only for dependency direction. Do not rely on either gap.

### Known exceptions

Two dynamic `import()` calls point from a lower module up to `planning`. Both predate REF-01 and are lazy to avoid a static import cycle. Both are deep imports into `planning/server/*`, not through `planning/server.ts` (which does not re-export `date-change-service`):

- `src/modules/collaboration/server/realtime-service.ts:191` → `planning/server/itinerary-sync-service`: `authorizeRealtime` repairs pending date operations via `syncItinerary` before issuing room credentials.
- `src/modules/trips/server/trip-service.ts:171` → `planning/server/date-change-service`: `updateTrip` delegates start/end date changes to `changeTripDates`, which itself depends on trips.

ESLint `no-restricted-imports` does not check dynamic `import()`. Do not add new exceptions without user approval. The count must not grow; it is currently 1 per file:

```sh
rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips
```

Backlog (after M9, not now): have `src/app` pass these collaborators into the services as callbacks instead of the services importing upward.

`src/modules/identity/server/request-auth.ts:3` and `src/modules/identity/server/current-user.ts:5` import `@/auth` (`src/auth.ts`). That file is identity's NextAuth configuration living outside the module; both files are reachable only through `@/modules/identity/session`, which only `src/app` may import. Backlog: move the NextAuth configuration into the identity module.

## Safety and scope

- Preserve user-owned and pre-existing worktree changes. Never reset, overwrite, or auto-stash them.
- Stage only allowed files; do not use broad `git add .` in an agent worktree.
- Do not modify forbidden files, start later milestones, add dependencies, or broaden product behavior without a new Task Contract.
- Database migration work and destructive operations remain sequential and must use the repository's environment safeguards.
- Every claim that a check passed must name a command that actually ran and its result.
