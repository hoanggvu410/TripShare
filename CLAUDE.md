@AGENTS.md
@docs/agents/STATUS.md

# Claude Code notes (Windows)

- Run project scripts as `corepack pnpm <script>`.
- In Git Bash, prefix `rg` with `MSYS_NO_PATHCONV=1` when a pattern starts with `@/` (e.g. `MSYS_NO_PATHCONV=1 rg -n "@/modules/" src`); otherwise MSYS rewrites the pattern as a path and rg silently returns no matches. Set it per command only: exporting it breaks `corepack pnpm`.
- Line endings: `.gitattributes` keeps every text file LF (`* text=auto eol=lf`, M9-O3, 2026-10-22); all blobs were already LF. If a file still shows as `M` with an empty `git diff`, compare `git hash-object <file>` with `git rev-parse HEAD:<file>` before assuming user changes exist.
- `.claude/hooks/guard.mjs` blocks reading `.env*` secrets (use `.env.example`) and the git/prisma operations AGENTS.md forbids. It never prompts (user decision, 2026-10-18): before running `test:e2e` (truncates `User`), confirm the target with `node scripts/check-test-db.mjs`.
- Subagents: `backend`, `frontend`, `verifier` in `.claude/agents/`. Gates: the `gates` skill.
- `plan-closeout` is a skill, not a subagent: run it as the Orchestrator at the end of every plan (see AGENTS.md).
- Context economy: start from STATUS (already imported above). Use `docs/agents/REPO-MAP.md` to locate code instead of searching the tree, and read a plan's TL;DR before its body. For `docs/0x` use `rg -n "^#{1,2} " docs/<file>` and read the section you need. Give a Task Contract only the paths it owns plus the contract/plan sections it cites; require handoffs ≤ 40 lines plus one table.
- One heavy job at a time on this machine (it blue-screened under parallel Vitest/Playwright): cap Vitest with `--maxWorkers=2`, run integration/E2E/provider suites sequentially, and use hard timeouts for provider tests. `corepack pnpm test:provider:liveblocks` excludes the real-AI eval (`vitest.ai-eval.config.mts`).
