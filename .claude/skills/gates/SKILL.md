---
name: gates
description: Run TripShare's verification gates in the fixed order (typecheck, lint, format, unit, client/server boundary, module-exception count, optionally build and PostgreSQL integration) and report each command with its observed result. Use before committing, before handing work to a reviewer, when a Task Contract asks for required tests, or when the user asks to "verify", "run the gates", "check everything" or "is this ready to merge".
argument-hint: "[quick|full|integration]"
---

# TripShare gates

Run the gates for the mode in `$ARGUMENTS` (default `quick`). Run from the repository root in Git Bash, one command at a time, in this order. Stop at the first failure, show its relevant output, and do not "fix" anything unless the user or the active Task Contract asks for it.

## quick (default)

1. `corepack pnpm typecheck`
2. `corepack pnpm lint`
3. `corepack pnpm format:check`
4. `corepack pnpm test:unit` — record the passed/total test counts.
5. `node scripts/check-client-boundary.mjs` — must print `0 server leak(s)`. Typecheck, lint and unit tests do not catch a client component that pulls Prisma or `server-only` code into the browser bundle; this check and `build` do.
6. `MSYS_NO_PATHCONV=1 rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips` — each file must report `1`. A higher count is a new upward dynamic import; AGENTS.md "Known exceptions" forbids adding one without user approval.

## full

`quick`, then:

7. `corepack pnpm build`
8. `git diff --check`

## integration

`full`, then:

9. `node scripts/check-test-db.mjs` — must target `host=localhost db=tripshare_test`. If it fails, stop; never run integration against another database.
10. `corepack pnpm test:integration` — takes several minutes; run it in the foreground with a long timeout. Compare counts with the last recorded baseline and name any failing test.

Never run `test:e2e` or `test:provider:liveblocks` from this skill. E2E truncates the `User` table and the provider suite calls the real Liveblocks API; both need explicit user approval.

## Report

Return a table with one row per command actually run: the exact command, exit code, and the key result (for example `142 passed`, `0 server leak(s)`, `Compiled successfully`). Mark commands not run as "not run" with the reason. Never claim a gate passed without a command you ran in this session.
