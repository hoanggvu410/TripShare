@AGENTS.md

# Claude Code notes (Windows)

- Run project scripts as `corepack pnpm <script>`.
- In Git Bash, prefix `rg` with `MSYS_NO_PATHCONV=1` when a pattern starts with `@/` (e.g. `MSYS_NO_PATHCONV=1 rg -n "@/modules/" src`); otherwise MSYS rewrites the pattern as a path and rg silently returns no matches. Set it per command only: exporting it breaks `corepack pnpm`.
- Line endings: `.gitattributes` keeps every text file LF (`* text=auto eol=lf`, M9-O3, 2026-10-22); all blobs were already LF. If a file still shows as `M` with an empty `git diff`, compare `git hash-object <file>` with `git rev-parse HEAD:<file>` before assuming user changes exist.
- `.claude/hooks/guard.mjs` blocks reading `.env*` secrets (use `.env.example`) and the git/prisma operations AGENTS.md forbids. It never prompts (user decision, 2026-10-18): before running `test:e2e` (truncates `User`), confirm the target with `node scripts/check-test-db.mjs`.
- Subagents: `backend`, `frontend`, `verifier` in `.claude/agents/`. Gates: the `gates` skill.
