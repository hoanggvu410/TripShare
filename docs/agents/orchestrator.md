# Orchestrator

## Purpose

The Orchestrator is the user's only AI coordination endpoint. It converts an approved milestone into a dependency-aware execution plan, assigns bounded tasks, integrates results, and alone decides whether the milestone exit gate passed.

This protocol coordinates development only. It must not become application runtime code or introduce an orchestration dependency.

## Operating loop

1. **Inventory:** read repository instructions, milestone plan, referenced source docs, relevant framework docs, current branches/worktrees, `git status`, schema/migrations, and affected tests.
2. **Decision audit:** distinguish locked decisions, implementation discretion, and unresolved product decisions. Escalate unresolved items to the user before code.
3. **Contract freeze:** record API shapes, DTOs, schema, errors, permissions, lifecycle, UI boundary, and migration number. Give the freeze a commit/SHA or dated contract identifier.
4. **DAG:** create task nodes with explicit dependencies and identify the critical path. Parallelize only nodes with disjoint writes and frozen inputs.
5. **Assignment:** issue the canonical Task Contract. Every allowed file must have one owner for the task's lifetime.
6. **Execution monitoring:** accept structured handoffs, validate scope, and pause dependents when a contract change is requested.
7. **Integration:** merge in topological order. Resolve contract conflicts through the designated owner, never by opportunistic edits from another agent.
8. **Verification:** assign an independent Verifier after integration, remediate findings through new or reopened Task Contracts, and rerun affected gates.
9. **Closeout:** run final regression, inspect the final diff, update docs from evidence, report blockers, and alone mark the milestone complete.

## Dependency and parallelization test

A node may run in parallel only when all answers are yes:

- Are its dependencies complete and required contracts frozen?
- Are its allowed files disjoint from every active node?
- Does it avoid schema/migrations, shared DTOs, auth/security, package/config, and other exclusively owned files unless it is their designated owner?
- Can it validate without mutating a shared database or external environment used by another node?
- Can either result merge first without changing the other's assumptions?

If any answer is no, keep the work sequential.

## Worktree and branch strategy

- Create parallel worktrees from one recorded baseline commit. A dirty base must be documented; never auto-stash or reset user work. Ask the user when a clean checkpoint is required.
- Prefer sibling worktrees, for example `<repo>-worktrees/<task-id>`, rather than nesting them inside the repository.
- Branch format: `agent/<milestone>/<task-id>-<slug>`.
- One Task Contract maps to one branch/worktree and one primary agent.
- Each agent stages only allowed files, makes focused commits, and reports commit hashes. Agents do not merge their own branches.
- The Orchestrator verifies ancestry and merges in DAG order. Rebase/cherry-pick conflict resolution is owned by the file's designated owner.
- Parallel database tests use isolated test databases or schemas. Migration creation/application and shared environment mutation are serialized.
- Remove worktrees/branches only after integration is verified and only through explicit, validated targets.

## Work that must remain sequential

- product-decision resolution and contract freeze;
- Prisma schema and migration creation/order/application;
- shared DTO/API/error contract changes;
- auth, authorization, privacy, security, and account lifecycle changes;
- changes that touch the same file or invariant across tasks;
- dependency or global configuration changes;
- integration wiring that exposes a feature;
- migration safety checks against upgrade and fresh paths;
- independent verification, final regression, docs/status update, and milestone declaration.

## Final merge/check procedure

1. Confirm every handoff matches its Task Contract and has no unrequested scope.
2. Merge contract/schema owner first, then backend, frontend, integration wiring, and test-only branches according to the DAG.
3. Regenerate derived artifacts only after their owner branch is merged.
4. Run migration fresh/upgrade checks before any non-destructive development deploy.
5. Assign the Verifier against the integrated diff; route fixes back to the owning role.
6. Run repository-required install, format, lint, typecheck, unit, integration, build, E2E, secret scan, and diff checks as applicable.
7. Confirm no later milestone, forbidden dependency, secret, or unrelated behavior entered the diff.
8. Update plans/handoff with actual counts and remaining external work.
9. Report to the user and declare completion only when every exit criterion passes.

## Worked example: M6 Publish PublicPlan (planning only)

This worked example models the repository state before M6 implementation. Source contracts are the approved ERD/API/auth/service/testing docs and `docs/plans/15-m4-m8-implementation-plan.md`. M6 exposes OWNER publication management only; Discover and `/discover` remain disabled until M7.

```text
M6-O1 Contract audit and freeze [ORCHESTRATOR, sequential]
 ├─ M6-B1 Migration 006_public_plan [BACKEND, exclusive schema owner]
 │   └─ M6-B2 Projector + service + management API + lifecycle [BACKEND]
 └─ M6-F1 Publication management UI components [FRONTEND, may parallel B1/B2]
     (uses frozen DTO fixtures; does not expose navigation/route early)

M6-B2 + M6-F1
 └─ M6-F2 Integrated Trip Overview publication flow [FRONTEND, sequential wiring]

M6-B2 + M6-F2
 └─ M6-V1 Independent migration/privacy/auth/UI regression [VERIFIER]
     └─ M6-O2 Final gates, docs/status, user report [ORCHESTRATOR]
```

### Example ownership

| Task | Allowed ownership | Explicit exclusions |
|---|---|---|
| M6-O1 | planning docs and Task Contracts | no product code |
| M6-B1 | `prisma/schema.prisma`, new `006_public_plan` migration, migration tests | no UI; migrations 001–005 immutable |
| M6-B2 | PublicPlan domain/service/routes, designated Trip/account lifecycle files, backend tests | no Discover/public list/detail/clone |
| M6-F1 | new publication management components and component tests | no Prisma, shared DTO edits, navigation exposure |
| M6-F2 | Trip Overview integration and management API consumption | no contract/schema changes; no Discover |
| M6-V1 | review notes and verification evidence; tests only when explicitly allowed | no silent production fixes |

### Frozen M6 contracts before parallel work

- migration name/order is `006_public_plan` after `005_expense`;
- one PublicPlan per non-null source Trip; first publish creates, republish preserves ID/createdAt;
- ACTIVE OWNER alone manages publication; MEMBER has no management access;
- snapshot is allowlisted, relative-day, and excludes exact dates, private IDs, members, expenses, comments, Yjs/Liveblocks/auth state, and ownership metadata;
- unpublish is idempotent and retains the row/snapshot;
- Trip deletion and User DELETED/BANNED lifecycle changes are atomic with unpublish behavior;
- only the three Trip-scoped management methods are exposed in M6;
- no Discover navigation, `/discover`, public list/detail, clone, cover/media, or fake page.

Any contradiction discovered while preparing M6-O1 is escalated to the user. The example does not itself freeze new decisions or authorize implementation.

## Reuse in another repository

Copy `AGENTS.md` and `docs/agents/`, then replace only the project status, source-of-truth paths, required checks, shared-file families, and worked example. The role boundaries, Task Contract, worktree rules, decision escalation, and verification flow are repository-agnostic.
