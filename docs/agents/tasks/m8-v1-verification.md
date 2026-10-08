# Task Contract: M8-V1 — Independent verification

- Task ID: M8-V1
- Milestone: M8
- Role: VERIFIER
- Baseline: integrated M8-B1 + M8-F1 + M8-I1
- Objective: Independently review M8 contract, transaction/privacy/independence, UI, tests, and scope.
- Dependencies: M8-I1
- Parallel group: sequential

## Allowed files

- no production edits
- verification commands and read-only inspection only

## Forbidden files

- all repository writes unless the Orchestrator issues a remediation contract
- M9 implementation

## Frozen contracts

- M8-O1 and all M8 Task Contracts
- canonical source docs named by M8-O1

## Required tests

- targeted unit/integration/component/E2E evidence as practical
- migration/schema diff inspection
- privacy/security/transaction/rollback/independence review
- lint/typecheck/diff/credential/scope checks

## Stop conditions

- any production fix is required
- environment cannot safely run a required test
- a frozen contract conflict or M9 scope is found

## Acceptance criteria

- Findings are ordered Blocker/Major/Minor with exact evidence.
- No unrequested scope, schema migration, secret, private leakage, or assertion weakening.
- PASS recommendation only when M8 behavior and required evidence satisfy the freeze.

## Handoff format

- Use `docs/agents/handoff-template.md` with PASS/FAIL recommendation and unverified areas.
