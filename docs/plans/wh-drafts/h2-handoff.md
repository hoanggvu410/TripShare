# WH-H2 evidence (Backend): orphaned and former-member Expenses

Branch `wave-h/wh` in `D:/tripshare-worktrees/wave-h`, parent `c0cbc98` (WH-H1). Date 2026-11-23.

## Service changes (`src/modules/expenses/server/expense-service.ts`)

- `requireMember` now returns the actor's `TripRole` (same `FOR SHARE` query, adds the `role` column).
- New `requireExpenseEditor(transaction, tripId, actorId, actorRole, createdBy, message)`: creator passes; an OWNER passes only when `SELECT … FROM "TripMember" WHERE tripId, userId = createdBy FOR SHARE` returns no row; otherwise `403 NOT_RESOURCE_OWNER` with the existing message (`Only the Expense creator may change it.` / `… delete it.`). Used by `updateExpense` and `deleteExpense`. `createdBy` is never written.
- `updateExpense`: `added = (payer + participants after) − (payer + participants before)`; `requireCurrentParticipants` runs only when `added` is non-empty (same 422 `INVALID_SPLIT` text).
- Lock order unchanged: `lockActiveActor` (User FOR SHARE) → `lockTrip` (Trip FOR UPDATE) → actor TripMember FOR SHARE → creator TripMember FOR SHARE (OWNER path only) → added participants TripMember FOR SHARE (sorted). All TripMember locks are FOR SHARE.
- `getExpenseDisplayNames`: referenced non-member with a name → `"{name} (left)"`; null or empty name → `"Former member"`; current members unchanged.

## Tests (`src/test/integration/expense.integration.test.ts`)

- Changed one pre-existing M5 assertion that contradicted H-D5 (`replaces splits atomically and requires current participants on every write`, renamed `… for people an edit adds`): it asserted a description-only edit after a participant left → `INVALID_SPLIT`. It now asserts the edit succeeds, and that adding a former member (`Gone`) to the splits → `INVALID_SPLIT`. H1's `readMemberBalance` block untouched.
- New block `Wave H orphaned and former-member Expenses (plan 37 §4.2)`, 6 tests, real `leaveTrip`/`removeTripMember` with `{ confirmBalance: true, readBalance: readMemberBalance }`:
  1. former payer+participant: description edit OK; amount 200 + CUSTOM splits keeping the former member OK; making a never-on-Expense non-member payer → 422; moving payment to a current participant OK.
  2. adding a former member as payer → 422 with message; as participant → 422; Expense unchanged.
  3. creator left: MEMBER edit/delete → 403 with both messages; OWNER edit (amount + splits) OK, `createdBy` unchanged in DTO and DB; OWNER delete OK.
  4. creator still a member: OWNER edit/delete → 403 with messages.
  5. creator leaves → OWNER edits → creator rejoins with the old link → OWNER edit/delete 403, creator edit OK; OWNER removes creator → OWNER edits → fresh invite (`Date.now() + 2000`) → creator rejoins → OWNER delete 403, creator delete OK.
  6. display names exact map: `Payer (left)`, `Former member` (name set to null after removal), `Creator`, `Boss` (nickname).

## Commands

| Command | Result |
| --- | --- |
| `node scripts/check-test-db.mjs` (before every integration run) | `test database: host=localhost db=tripshare_test` |
| `corepack pnpm test:integration --maxWorkers=2 src/test/integration/expense.integration.test.ts` (1st) | FAIL 2/36: my test errors (old test made the payer "added" though the payer was already on the Expense; OWNER edit sent `amount` without splits → ZodError). Tests fixed, service unchanged. |
| same (2nd) | PASS 36/36 |
| `corepack pnpm test:integration --maxWorkers=2` (full) | 271/272, 20/21 files; 1 FAIL `realtime-auth.integration.test.ts:219` (`realtimeLogs(info)[1]` path `fast`), 512 s |
| `corepack pnpm test:integration --maxWorkers=2 src/test/integration/realtime-auth.integration.test.ts` | PASS 10/10 alone (111 s): timing-dependent realtime test, collaboration code untouched by H2 |
| `corepack pnpm typecheck` | exit 0 |
| `corepack pnpm lint` | exit 0, no output |
| `corepack pnpm format:check` | All matched files use Prettier code style |
| `corepack pnpm test:unit --maxWorkers=2` | 114 files, 1054/1054 passed, exit 0 (run twice; first run's counts were cut by `tail`) |
| `node scripts/check-client-boundary.mjs` | 62 client entry files, 0 server leak(s) |
| `MSYS_NO_PATHCONV=1 rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips` | `realtime-service.ts:1`, `trip-service.ts:1` |
