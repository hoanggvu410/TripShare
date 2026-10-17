# Task Contract: M6-V1 — Independent M6 verification

- Task ID: M6-V1
- Milestone: M6
- Role: VERIFIER
- Baseline: integrated M6-B1/B2/F1/F2 commit
- Objective: independently review M6 migration, contracts, privacy, authorization, lifecycle, UI, tests, and scope.
- Dependencies: M6-B1, M6-B2, M6-F1, M6-F2
- Parallel group: sequential verification

## Allowed files

- no production writes
- verifier handoff/report only; request remediation from Orchestrator

## Forbidden files

- all production, schema, migration, docs, config, and test edits unless the Orchestrator reopens a bounded fix contract

## Frozen contracts

- `docs/plans/18-m6-detailed-implementation-plan.md` / `M6-FREEZE-01`
- all canonical M6 source docs referenced there

## Required tests

- inspect integrated diff and migration SQL
- applicable targeted unit/integration/E2E checks
- migration fresh/upgrade evidence review
- privacy/credential-pattern/scope scan
- report PASS/FAIL with blocker/major/minor findings

## Stop conditions

- any finding requiring code change: report it; do not silently fix
- destructive database or external credential/provider action

## Acceptance criteria

- independent evidence for contract, migration, privacy/security, lifecycle, UI, and no M7/M8 scope;
- exact commands/results and unverified areas reported;
- recommendation only; Verifier does not mark M6 complete.

## Handoff format

- Use `docs/agents/handoff-template.md` with findings ordered by severity.
