# Task Contract: M7-V1 — Independent verification

- Task ID: M7-V1
- Milestone: M7
- Role: VERIFIER
- Baseline: fully integrated M7 implementation
- Objective: Independently review contract, privacy, pagination/search, UI, test, migration, and scope compliance.
- Dependencies: M7-I1
- Parallel group: sequential verification

## Allowed files

- no production changes
- verification notes or narrowly assigned test-only remediation only after Orchestrator approval

## Forbidden files

- production code, Prisma/migrations, package/config, docs/status declaration
- M8 implementation

## Frozen contracts

- M7-O1 and canonical Community docs

## Required tests

- diff/scope/privacy review
- targeted unit/integration/component/E2E checks selected independently
- migration-history check proving no M7 migration
- credential-pattern and M8 exposure scans

## Stop conditions

- any blocker/major defect, privacy leak, contract deviation, migration mutation, or scope expansion

## Acceptance criteria

- structured PASS/FAIL handoff with severity-ranked findings and exact evidence
- independently confirms M7 behavior and M8 absence

## Handoff format

- Use `docs/agents/handoff-template.md`.
