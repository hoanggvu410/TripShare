---
name: plan-closeout
description: Close out a TripShare plan, wave or task family so the next session starts from small, accurate files instead of re-reading the repo. Regenerates docs/agents/REPO-MAP.md, updates the plan's TL;DR and results, rewrites docs/agents/STATUS.md, appends docs/agents/LOG.md, refreshes project memory and trims AGENTS.md milestone text to pointers. Use at the end of every plan, wave or merged task group, after merging an integration branch, or when the user says "close out", "update status", "lưu lại", "ghi log" or "kết thúc plan".
argument-hint: "<plan id or wave name, e.g. wave-a | plan-31>"
---

# plan-closeout

Run as the Orchestrator after the plan's work is merged and its gates have been run. Goal: leave the repo so a new session needs only `STATUS.md` (+ `REPO-MAP.md` on demand) to continue, with **no loss of accuracy**. Every statement written must come from evidence you observed in this session (git, command output, a file you read). If you did not observe it, write it as "not verified" or leave it out.

Work in the integration worktree/branch for the plan. Stage explicit paths only. Never push, never delete branches or worktrees, never read `.env*`.

## Steps

1. **Collect evidence** (cheap commands only):
   - `git status --short`, `git log --oneline -12`, `git worktree list`, `git branch --list`.
   - Which gates ran and their result in this session (from your own tool results). Do not re-run heavy gates just for closeout; if a gate was not run, record it as not run.
2. **Regenerate the map**: commit the code first (the map header records `HEAD`), then `node scripts/repo-map.mjs`. Confirm `node scripts/repo-map.mjs --check` prints "Map is current". If the map must be committed together with other closeout files, regenerate after the last code commit and say so in the commit message.
3. **Plan file** (`docs/plans/<nn>-….md`):
   - Update the `## TL;DR` block (≤ 25 lines): goal, decisions that matter, task list, **status with commit hashes**, pointers to contracts and measurements.
   - Add or refresh the results section (task → outcome → evidence). Do not rewrite frozen decision text.
   - Anything the plan promised but did not ship goes to a "Còn mở" / "Open" list there and into the STATUS backlog.
4. **Rewrite `docs/agents/STATUS.md`** (overwrite, ≤ 70 lines). Keep its sections: Milestones · Right now · User-owned actions · Open decisions · Backlog · Worktrees and branches · Working rules. Remove finished items instead of appending. Branch states must match `git worktree list` output you just saw.
5. **Append to `docs/agents/LOG.md`**: one entry, ≤ 6 lines: date, what closed, evidence (commands/hashes), decisions and who took them, what was measured vs not measured.
6. **Docs the plan owns**: if the plan's O2 step (shared docs `docs/0x`) is not done, list it under "Right now" in STATUS; do not edit shared docs here.
7. **AGENTS.md**: keep "Current milestone boundary" as pointers (STATUS, frozen plans). Never add per-wave history there. Update the "Known exceptions" count only if `rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips` changed (it must not grow).
8. **Memory** (`C:\Users\PC\.claude\projects\d--tripshare\memory\`): add or update at most a few entries — user preferences and corrections, constraints the code cannot show (who pushes, machine limits, provider decisions), pointers. Check existing files first and update rather than duplicate; delete entries that became false. Never store secrets, env values or what the repo/git already records. Update `MEMORY.md` (one line per entry).
9. **Commit** with explicit paths: STATUS, LOG, REPO-MAP, the plan, any template/skill files changed. Message `docs(closeout): <plan> …`, ending with the attribution line from the session's system-reminder. No push.
10. **Report to the user in ≤ 12 lines**: what closed, evidence, what the user must do (push, deploy checks, secrets), open decisions, and any cleanup that needs consent (merged worktrees/branches).

## Accuracy rules

- Numbers (test counts, durations, hashes) are copied from tool output, never estimated.
- Distinguish "merged", "pushed", "deployed", "measured on production". Only the user pushes; only observed logs/measurements count as production evidence.
- If STATUS and the repo disagree, the repo wins: fix STATUS and note the correction in LOG.
- If a decision belongs to the user and is undecided, list it under Open decisions; do not choose.
- Keep files short: STATUS ≤ 70 lines, plan TL;DR ≤ 25, LOG entry ≤ 6, handoffs ≤ 40 lines + table.
