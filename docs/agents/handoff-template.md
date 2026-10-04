# Agent Handoff Template

Agents return this structure to the Orchestrator. Empty sections must say `None`; do not omit uncertainty or failed checks.

```markdown
# Handoff: <task ID — short name>

## Outcome

- Status: <COMPLETE | PARTIAL | BLOCKED | FAILED>
- Objective result: <concise observed outcome>

## Scope

- Changed files: <exact paths>
- Commits: <hashes, or "uncommitted by contract">
- Files inspected but not changed: <important contract sources>
- Confirmed forbidden files untouched: <yes/no + explanation>

## Contract compliance

- Frozen contracts followed: <list>
- Implementation discretion used: <choices and rationale>
- Deviations or requested contract changes: <none or exact request>

## Verification

- `<exact command>` — <PASS/FAIL, test count or relevant result>
- Checks not run — <reason>

## Risks and follow-up

- Known limitations: <list>
- Merge dependencies/order: <list>
- Required remediation: <list>

## Decisions for user

- <unresolved product/architecture question, evidence, and safe options>
```

## Handoff quality bar

- Report observed facts rather than “should pass”.
- Never include secrets, full environment values, tokens, or private data.
- Identify pre-existing failures separately from task-caused failures.
- A blocked handoff names the exact stop condition and the smallest decision or environment change needed.
- A complete handoff does not claim that a milestone is complete; only the Orchestrator can do that after integrated verification.
