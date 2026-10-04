# Task Contract

Every delegated task must use this contract. Omitted fields are not implicit permission. The Orchestrator stores the completed contract in the milestone plan, issue, or coordination record and gives it to exactly one primary agent.

```markdown
# Task Contract: <task ID — short name>

- Task ID: <stable milestone-scoped ID>
- Milestone: <M#>
- Role: <BACKEND | FRONTEND | VERIFIER>
- Baseline: <branch + commit SHA>
- Objective: <one bounded outcome>
- Dependencies: <completed task IDs / frozen contract IDs>
- Parallel group: <group ID or sequential>

## Allowed files

- <exact file or narrow directory glob>

## Forbidden files

- <exact shared files/directories>
- all files not listed under Allowed files

## Frozen contracts

- <API/DTO/schema/auth/UI contract + source path/version>

## Required tests

- <exact targeted commands>
- <required regression commands>

## Stop conditions

- <decision, conflict, migration, ownership, dependency, environment conditions>

## Acceptance criteria

- <observable behavior and invariant>

## Handoff format

- Use `docs/agents/handoff-template.md`.
- Include commits, changed files, test evidence, deviations, risks, and decision requests.
```

## Contract rules

- Allowed files are a write allowlist, not a suggestion. Read-only inspection may extend beyond them when needed.
- A directory glob must be narrow enough to prevent overlap with another active task.
- Frozen contracts name their authoritative docs and, when practical, a commit SHA or dated freeze ID.
- Shared contract/schema/auth/config files require an explicit exclusive-owner statement.
- If an agent needs a forbidden file, it stops and requests a contract amendment before editing.
- Acceptance criteria describe outcomes, permissions, invariants, and failure behavior—not merely file creation.
- Required tests distinguish targeted agent checks from Orchestrator final gates.

## Minimal example

```markdown
# Task Contract: M6-F1 — Publication management components

- Milestone: M6
- Role: FRONTEND
- Dependencies: M6-O1 contract freeze
- Parallel group: M6-P1
- Allowed files: `src/components/publication/**`, colocated component tests
- Forbidden files: `prisma/**`, `src/services/**`, shared DTOs, navigation, app routes
- Frozen contracts: M6 publication management request/response/error contract
- Required tests: component tests, lint/typecheck for touched code
- Stop conditions: DTO mismatch, need to expose route early, shared primitive change
- Acceptance criteria: OWNER management states represented accessibly with typed fixtures; no production mock data
- Handoff format: canonical structured handoff
```
