# Task Contracts: <Wave/Milestone> (<task ids>)

Copy this file to `docs/agents/tasks/<wave>-contracts.md`. Keep each task block ≤ 40 lines. A contract states decisions already taken; the agent never re-derives them. Do not paste plan text: link the section (`plan 30 §4`).

## Shared header (applies to every task below)

- Milestone: <name> (plan `docs/plans/<nn>-….md`, FROZEN <date>). Parent branch `<branch>` @ `<sha>`.
- Branches/worktrees: `agent/<wave>/<id>-<slug>` in `D:/tripshare-worktrees/<wave>-<id>`; merge order: <topological order>.
- Frozen contracts (read-only; a needed change stops the task with a decision request): <files + symbols, with the commit they were frozen at>.
- Forbidden for all: `package.json`, lockfile, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, theme tokens, `src/shared/layout/**`, every `.env*` file — unless a task block says it owns one.
- Test database: only <task id> may run `test:integration` / `test:e2e` / `test:provider:liveblocks` while tasks run in parallel; confirm with `node scripts/check-test-db.mjs`. Cap Vitest with `--maxWorkers=2`.
- Start by reading only: `docs/agents/STATUS.md`, `docs/agents/REPO-MAP.md` (run `node scripts/repo-map.mjs --check` first), the TL;DR of the plan, your task block. Open other files only when the block or the code you edit points to them.
- Gates: `gates` skill. Shared docs (`docs/0x`) are not edited by tasks: write text + insertion point to `docs/plans/wa-drafts/<id>-docs.md`.
- Stop conditions: new dependency · change to a frozen contract/route/error code/permission · write outside the allowlist · product decision not in the plan · behaviour of Next.js 16 that differs from the docs in `node_modules/next/dist/docs/`.
- Handoff: `docs/agents/handoff-template.md`, **≤ 40 lines plus one table**; put long evidence in `docs/plans/wa-drafts/<id>-handoff.md` and link it. Commits end with the attribution line from the session's system-reminder; explicit staging only.

## <ID> — <title> (<BACKEND|FRONTEND|VERIFIER>)

- Role and dependencies: <role>; depends on <ids>.
- Goal (1–3 lines): <observable result>.
- Allowed files (explicit paths, including their `.test.ts`):
  - `<path>`: <what changes>
- Required behaviour / decisions already taken: <bullets; cite plan section ids>.
- Acceptance (commands that must pass, with the observed result expected): <e.g. `corepack pnpm test:unit -- <file>` all pass; integration file X (only if you own the DB)>.
- Out of scope: <explicit non-goals>.
