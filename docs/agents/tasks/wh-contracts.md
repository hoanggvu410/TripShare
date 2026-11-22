# Task Contracts: Wave H (O1, H1, H2, H3, V1, O2)

## Shared header (applies to every task below)

- Milestone: Wave H, member lifecycle. Plan `docs/plans/37-wave-h-member-lifecycle-plan.md`, **FROZEN 2026-11-23** (H-D1…H-D8 approved by the user). Parent: `main` @ `20a1925` plus the plan/contract docs commit.
- Branch/worktree: one branch `wave-h/wh` in `D:/tripshare-worktrees/wave-h` (from `main`; `corepack pnpm install --frozen-lockfile`; the user copies **both** `.env.local` and `.env.test.local` in; check with `node scripts/check-test-db.mjs`). Tasks run **sequentially**: O1 → H1 → H2 → H3 → V1 → O2.
- Frozen contracts (read-only; a needed change stops the task with a decision request): plan 37 §2 and the "Frozen contract" section below (model, migration name, signatures, error codes and texts, query flag, label, UI texts).
- Forbidden for all (unless the block owns it): `package.json`, lockfile, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, `vitest*.mts`, `next.config.js`, theme tokens, `src/shared/**`, `src/auth.ts`, `src/modules/collaboration/**`, shared docs `docs/0x`, runbooks.
- No new dependency. No new dynamic `import()`; module-exception count stays 1/1. `trips` never imports `expenses` (the balance reader is passed in from `src/app`).
- Migration: only H1's `20261123000000_trip_member_removal`, applied to `tripshare_test` and `tripshare_dev` with `NODE_ENV=test corepack pnpm exec prisma migrate deploy` (test) and the normal dev deploy. Never to Neon (the user does that before the push).
- Test database: one task at a time; `node scripts/check-test-db.mjs` before any integration/E2E run; port 3000 free before E2E. Vitest `--maxWorkers=2` at most; one heavy job at a time; E2E one spec file per command (the dev machine blue-screens under heavy load). Write partial results to the handoff file as you go.
- Start by reading only: `docs/agents/STATUS.md`, `docs/agents/REPO-MAP.md` (after `node scripts/repo-map.mjs --check`), plan 37 TL;DR + §2 + §3 + your §4 subsection, the frozen contract below, your block. Next.js 16: read the route-handler guide in `node_modules/next/dist/docs/01-app/` before editing a route.
- Gates before handoff: `gates` skill quick mode (typecheck, lint, format, unit, client boundary, module-exception count 1/1), plus the commands named in the block.
- Shared docs are written only by O2; other tasks put doc text + insertion point in `docs/plans/wh-drafts/<id>-docs.md`.
- Stop conditions: new dependency; change to a frozen contract, route, error code, permission or lock order; writing outside the allowlist; a product decision not in plan 37; Next.js 16 behaviour that differs from its docs.
- Handoff: `docs/agents/handoff-template.md`, ≤ 40 lines plus one table; long evidence in `docs/plans/wh-drafts/<id>-handoff.md`. Every "PASS" names the command and its observed result. Commits: `feat(wh-<id>): …` / `fix(wh-<id>): …`, explicit paths only, end with the attribution line from the session's system-reminder.

## Frozen contract (WH-O1)

**Prisma** (`prisma/schema.prisma`; back-relations `memberRemovals TripMemberRemoval[]` on `Trip` and `tripMemberRemovals TripMemberRemoval[]` on `User`):

```prisma
model TripMemberRemoval {
  tripId    String
  userId    String
  removedAt DateTime @db.Timestamptz(3)
  trip      Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([tripId, userId])
  @@index([userId])
}
```

`removedAt` is written by the app as `new Date()` (same clock as the invite `iat`), never by a DB default.

**Signatures**

```ts
// src/modules/trips/server/member-service.ts (exported through trips/server.ts)
export interface MemberBalance {
  balance: string;
  currency: string;
} // signed decimal, never zero; > 0 = is owed, < 0 = owes
export type ReadMemberBalance = (
  transaction: Prisma.TransactionClient,
  tripId: string,
  userId: string,
) => Promise<MemberBalance | null>;
export interface DepartureOptions {
  confirmBalance: boolean;
  readBalance: ReadMemberBalance;
}
export function leaveTrip(userId: string, tripId: string, options: DepartureOptions): Promise<void>;
export function removeTripMember(
  ownerId: string,
  tripId: string,
  targetUserId: string,
  options: DepartureOptions,
): Promise<void>;
// acceptTripInvite keeps its signature.

// src/modules/expenses/server/settlement-service.ts (exported through expenses/server.ts)
export function readMemberBalance(
  transaction: Prisma.TransactionClient,
  tripId: string,
  userId: string,
): Promise<MemberBalance | null>;
// structurally equal to MemberBalance; declared locally in expenses (no import from trips is needed, but allowed: trips ranks below expenses).
// Plain reads, no row locks. Unsupported currency (currencyPrecision throws) → null. Zero balance (minor units) → null.
```

**Routes:** `POST /api/v1/trips/[tripId]/leave` and `DELETE /api/v1/trips/[tripId]/members/[userId]` read `confirmBalance = new URL(request.url).searchParams.get("confirmBalance") === "1"` and pass `readMemberBalance`. Success stays 204. No request body.

**Errors** (`AppError`, no new envelope field; `{amount}` = absolute value from `minorUnitsToDecimalString`, `{currency}` = ISO code):

| Code                  | Status | When                                                                                            | Message                                                                                                                                                                                                                                                         |
| --------------------- | ------ | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OUTSTANDING_BALANCE` | 409    | inside `authorize` of the cutover, after all existing checks, `!confirmBalance` and balance ≠ 0 | leave: `You still owe {amount} {currency} in this trip.` / `Other members still owe you {amount} {currency} in this trip.` · remove: `This member still owes {amount} {currency} in this trip.` / `This member is still owed {amount} {currency} in this trip.` |
| `MEMBER_REMOVED`      | 403    | `acceptTripInvite`: a removal row exists and `iat * 1000 <= removedAt.getTime()`                | `You were removed from this trip. Ask the owner for a new invite link.`                                                                                                                                                                                         |

Order in `acceptTripInvite`: token check (existing codes) → trip exists → removal check → create membership and delete the removal row **in one transaction** → existing `ALREADY_MEMBER` handling. Leaving never writes a removal row. A second removal of the same user upserts `removedAt`.

**Expenses:** `updateExpense` checks current membership only for ids in (payer + participants after) minus (payer + participants before). `updateExpense`/`deleteExpense` allow the creator, or the trip OWNER when `createdBy` is not a current member; otherwise `NOT_RESOURCE_OWNER` with the existing messages. `createdBy` never changes. `getExpenseDisplayNames`: a referenced non-member is `"{name} (left)"`; no name → `"Former member"` (unchanged).

**UI texts** (English; `{money}` = `formatMoney(amount, currency)` from `src/shared/money/format-money.ts`):

- Remove dialog with balance: add `{name} still owes {money}.` or `{name} is still owed {money}.` then `It stays in Settle up after they leave.`; confirm button `Remove anyway` (pending `Removing…`). Always add `They can't rejoin with an old invite link.` to the remove dialog description.
- Leave dialog with balance: add `You still owe {money}.` or `Others still owe you {money}.` then `It stays in Settle up after you leave.`; confirm button `Leave anyway` (pending `Leaving…`).
- A 409 `OUTSTANDING_BALANCE` without a known balance: show the server message in the dialog's `role="alert"`, call `router.refresh()`, switch the button to the "anyway" variant (next click sends `?confirmBalance=1`).
- Invite accept page, `MEMBER_REMOVED`: show the server message (existing error slot).

## WH-O1 — Freeze and branch (ORCHESTRATOR)

- Dependencies: plan 37 FROZEN.
- Work: this file; commit plan 37 + this file + STATUS on `main`; create `wave-h/wh` and its worktree; ask the user to copy both env files; run `node scripts/check-test-db.mjs`.
- Acceptance: worktree exists at `main` HEAD; `check-test-db` prints the test database; `node scripts/repo-map.mjs --check` passes.

## WH-H1 — Member departure and invite revocation (BACKEND)

- Dependencies: WH-O1.
- Allowed files: `prisma/schema.prisma`; new `prisma/migrations/20261123000000_trip_member_removal/migration.sql`; generated client via `corepack pnpm db:generate` (`src/generated/**`); `src/modules/trips/server/member-service.ts` (+ unit test if one exists or is added); `src/modules/trips/server.ts` (type exports only if `export *` does not cover them); `src/modules/expenses/server/settlement-service.ts`; `src/modules/expenses/server.ts`; `src/app/api/v1/trips/[tripId]/leave/route.ts`; `src/app/api/v1/trips/[tripId]/members/[userId]/route.ts` (+ route tests if they exist); `src/test/integration/trip.integration.test.ts`; `src/test/integration/plan.integration.test.ts` (call sites of `leaveTrip`/`removeTripMember` only); `src/test/integration/expense.integration.test.ts` (new `readMemberBalance` cases only, in a new `describe` block).
- Required: frozen contract above; plan 37 §4.1. The balance check sits in the `authorize` callback after the existing checks, so `OUTSTANDING_BALANCE` never hides `FORBIDDEN`/`MEMBER_NOT_FOUND`/`OWNER_*`. The removal upsert sits in `applyDatabaseChange` next to the membership delete. Do not change `withPermissionCutover`.
- Tests (integration): leave with balance → 409 each direction, then `confirmBalance: true` → left; zero balance (including after a settlement payment) → no 409; remove with balance → 409, then confirmed → removed; old invite after removal → `MEMBER_REMOVED`; invite issued after removal (`issueTripInvite(..., new Date(Date.now() + 2000))`) → joins and the removal row is gone; a member who left rejoins with the old link; removing twice upserts; deleting the trip cascades removal rows. Replace the assertion at `trip.integration.test.ts:260`.
- Acceptance: migration applied to `tripshare_test`, `prisma migrate status` clean; `trip`, `plan` and `expense` integration files pass; gates quick green.
- Out of scope: any UI; `expense-service.ts`.

## WH-H2 — Orphaned and former-member Expenses (BACKEND)

- Dependencies: WH-H1 (merged on `wave-h/wh`).
- Allowed files: `src/modules/expenses/server/expense-service.ts`; `src/test/integration/expense.integration.test.ts` (new cases; do not edit H1's block).
- Required: frozen contract "Expenses"; plan 37 §4.2. Keep the lock order User FOR SHARE → Trip FOR UPDATE → TripMember FOR SHARE. `requireMember` may return the role.
- Tests (integration): description-only edit on an Expense whose participant left → 200; edit that keeps the former member but changes amount/splits → 200; adding a former member as payer or participant → 422 `INVALID_SPLIT`; OWNER edits and deletes an Expense whose creator left → OK, `createdBy` unchanged; OWNER edit/delete of a current member's Expense → 403; MEMBER delete of an orphaned Expense → 403; creator who left and rejoined → creator-only again; display names show `(left)` and `Former member`.
- Acceptance: `expense` integration file passes, then the **full** integration suite once (display-name and permission change); gates quick green.
- Out of scope: settlement payments; UI.

## WH-H3 — Dialogs, owner actions, invite message (FRONTEND)

- Dependencies: WH-H2.
- Allowed files: `src/modules/trips/ui/members/member-actions.tsx` (+ test); `src/modules/trips/ui/members/invite-accept.tsx` (+ test if any); `src/app/trips/[tripId]/members/page.tsx` (+ `page.test.tsx`); `src/app/trips/[tripId]/expenses/page.tsx`; `src/modules/expenses/ui/expense-dashboard.tsx` (+ test); `src/test/e2e/expense-flow.spec.ts`.
- Required: frozen "UI texts"; plan 37 §4.3. `RemoveMemberButton`/`LeaveTripButton` get `balance?: { amount: string; currency: string; direction: "owes" | "owed" }` (amount absolute). The members page loads `getSettlement` only for a supported currency (same try/catch as the expenses page) and maps each member's balance. `ExpenseDashboard` gets `isOwner: boolean`; `canEdit = createdBy === currentUserId || (isOwner && !members.some(m => m.userId === createdBy))`, used for both the item menu and the edit/delete handlers. `trips/ui` must not import `expenses`.
- Tests: component tests for both dialogs (no balance, owes, owed, 409 fallback sends `?confirmBalance=1` on the second click), `canEdit` cases, invite message. E2E `expense-flow`: a member with a balance leaves (warning shown, `Leave anyway`), the owner sees `(left)` and deletes that member's Expense.
- Acceptance: unit tests pass; `expense-flow` and `trip-flow` E2E pass (one command each); screenshots of the remove dialog with a balance at 1440 and 390, light and dark, in `docs/plans/wh-drafts/h3-handoff.md`.
- Out of scope: the Settle up layout; new shared primitives.

## WH-V1 — Independent verification (VERIFIER, read-only for source)

- Dependencies: WH-H3.
- Scope: diff `main..wave-h/wh` against plan 37 §2, §4 and this file.
- Required checks: gates full (with build); **full** integration suite; E2E `expense-flow`, `trip-flow`, `plan-flow` one at a time; `prisma migrate status` on the test DB; module-exception count 1/1; `rg "from \"@/modules/expenses" src/modules/trips` prints nothing; manual check that the remove route without the flag returns 409 and with `?confirmBalance=1` returns 204.
- Output: PASS/FAIL with findings by severity, each with file:line and the command that showed it; notes in `docs/plans/wh-drafts/v1-docs.md`, written as you go.

## WH-O2 — Docs and release (ORCHESTRATOR)

- Dependencies: WH-V1 PASS.
- Work: shared docs (`02-erd-final` model, `03-api-routes` flag + codes, `04-auth-permissions` OWNER on orphaned Expenses and removal rule, `05-services` signatures, `09-testing-strategy` new cases) from the `wh-drafts`; results in plan 37 §7; merge `wave-h/wh` into `main`.
- Release order: (1) the user applies `20261123000000_trip_member_removal` to the **production** Neon branch (backup branch optional) and confirms `select to_regclass('"TripMemberRemoval"')` is not null; (2) only then push `main` (tell the user it deploys); (3) production smoke with the test account: leave-with-balance warning, `(left)` label, OWNER deletes an orphaned Expense, old invite link → `MEMBER_REMOVED`, new link works; clean up the temp trip; (4) `plan-closeout`.
