# TripShare — Detailed M5 Implementation Plan

**Status (2026-10-04):** **M5 exit gate PASSED.** Migration `005_expense`, exact Expense accounting, settlement, the approved APIs, and the real Expenses UI are implemented. M6 has not started.

**Authority:** `docs/01-overview-final.md`, `02-erd-final.md`, `03-api-routes.md`, `04-auth-permissions.md`, `05-services.md`, `06-debt-simplification-revised.md`, `09-testing-strategy.md`, `12-implementation-plan.md`, `15-m4-m8-implementation-plan.md`, `16-m4-detailed-implementation-plan.md`, and `TRIPSHARE-CODEX-HANDOFF.md`, checked against the current repository. The migration sequence is `004_place_archive → 005_expense → 006_public_plan`; the stale docs/12 Expense heading was corrected to 005. Historical M3/M4 status text in handoff/docs/16 does not supersede the recorded M4 exit evidence.

## 1. M5 goal

Deliver private per-Trip Expense CRUD, three exact split modes, live net balances, and deterministic greedy settlement. Expense data is PostgreSQL-owned and independent of Plan/Yjs/Liveblocks and `Trip.planMode`. Do not add Redis, queue, worker, repository layer, `SettlementRecord`, payment/settled state, per-Expense currency, multi-currency conversion, receipt/upload, or M6+ features.

## 2. Current M4 baseline

- Next.js App Router, Prisma/PostgreSQL, function-based services, standard API error envelope, ACTIVE-user/current-TripMember authorization, and migrations 001–004 already exist. `Trip.currency` defaults to `VND`; Trip PATCH can change it, including a combined date-and-currency PATCH routed through the M4 date-change service.
- M4 Plan collaboration, permission cutover, authoritative Yjs materialization, and external webhook recovery passed. M5 must not use Yjs for Expenses or alter M4 date behavior.
- `/trips/[tripId]/expenses` and its Trip tab are not exposed. Approved `ExpenseDashboard`/`ExpenseItem` visuals exist, but the dashboard consumes `src/mocks/trip-expenses.ts`; its Add dialog is a disabled preview. They are reusable visual references, not real accounting data or completed controls.
- Existing Trip pages use `GlobalNavbar`, `PageContainer`, `TripHeader`, `TripTabs`, and `createCoreTripNavigation`. Test conventions use Vitest with a dedicated PostgreSQL `tripshare_test` database and Playwright with isolated fixtures; never reset `tripshare_dev`.

## 3. Locked product rules

- Any current OWNER or MEMBER may read/create Expense and read settlement, regardless of `planMode`. Only `Expense.createdBy` may update/delete that Expense; OWNER and `paidBy` have no override.
- `createdBy` is always the authenticated actor, never request data. `paidBy` may differ from `createdBy` and need not be a split participant.
- On create **and update**, payer and every split participant must currently belong to that Trip. Leaving/removal or User `DELETED` does not erase historical Expense/Split/User rows or exclude them from accounting. A historical Expense remains readable; an update must satisfy current-member validation again.
- One Trip currency, default `VND`. EQUAL remainder follows client input user order; PERCENTAGE totals exactly 100; CUSTOM split amounts total exactly the Expense amount. All persisted split amounts sum exactly to the Expense amount.
- Settlement is calculated on demand, not persisted. Positive balance means receives, negative owes, zero settled. Greedy matches largest debtor to largest creditor, with `userId ASC` ties. Do not claim globally minimal transfers.

## 4. Data model

The proposed Prisma additions follow the approved ERD. Field names/types below are exact; `@db.Decimal(20, 4)` is an implementation choice that safely contains the currently required 0- and 2-decimal currencies while currency-specific validation restricts actual input precision. No `updatedAt` or per-Expense `currency` is added.

```prisma
enum ExpenseSplitType {
  EQUAL
  PERCENTAGE
  CUSTOM
}

model Expense {
  id          String           @id @default(cuid())
  tripId      String
  paidBy      String
  createdBy   String
  amount      Decimal          @db.Decimal(20, 4)
  description String           @db.Text
  category    String?          @db.Text
  splitType   ExpenseSplitType
  expenseDate DateTime         @db.Timestamptz(3)
  createdAt   DateTime         @default(now()) @db.Timestamptz(3)
  trip        Trip             @relation(fields: [tripId], references: [id], onDelete: Cascade)
  payer       User             @relation("ExpensePayer", fields: [paidBy], references: [id], onDelete: Restrict)
  creator     User             @relation("ExpenseCreator", fields: [createdBy], references: [id], onDelete: Restrict)
  splits      ExpenseSplit[]

  @@index([tripId, expenseDate(sort: Desc), id(sort: Desc)])
  @@index([paidBy])
  @@index([createdBy])
}

model ExpenseSplit {
  id         String   @id @default(cuid())
  expenseId  String
  userId     String
  amount     Decimal  @db.Decimal(20, 4)
  percentage Float?
  expense    Expense  @relation(fields: [expenseId], references: [id], onDelete: Cascade)
  user       User     @relation("ExpenseParticipant", fields: [userId], references: [id], onDelete: Restrict)

  @@unique([expenseId, userId])
  @@index([userId])
}
```

Add the inverse `Trip.expenses Expense[]` and named inverse `User.expensesPaid`, `User.expensesCreated`, `User.expenseSplits` relations. `ExpenseSplit.userId` references `User.id` directly, never `TripMember.id`; membership rows can disappear while historical FKs remain. `Expense.paidBy` records the payer, while `createdBy` records mutation ownership.

## 5. Migration `005_expense`

Create only the enum, two tables, listed foreign keys, unique/indexes, and database checks. Preserve migrations 001–004 byte-for-byte. PostgreSQL checks should enforce `Expense.amount > 0`, `ExpenseSplit.amount >= 0`, and, when present, `ExpenseSplit.percentage BETWEEN 0 AND 100`; EQUAL/CUSTOM write `percentage = NULL`, PERCENTAGE writes it non-null. Cross-row sum, mode-specific split shape, membership, and creator authorization require the service transaction and cannot be represented by row CHECKs. Keep `expenseDate` as a timestamp (unlike Trip calendar dates). Test both a fresh 001→005 database and a non-destructive 004→005 upgrade before applying to dev. Never run a destructive reset against dev.

## 6. Currency/Decimal strategy

One shared money helper owns the initial explicit precision map: `VND: 0`, `JPY: 0`, `USD: 2`, `EUR: 2`. Existing Trip validation accepts other ISO codes; M5 must **not** silently treat those as 2-decimal currencies. An unsupported Trip currency remains valid Trip metadata but Expense create/update and settlement fail with `422 UNSUPPORTED_EXPENSE_CURRENCY` until supported by the centralized map; the Expenses UI shows an actionable non-mock state. Adding another currency later requires a reviewed map/test change.

Accept money as decimal strings, validate nonnegative/positive and exact representability at Trip currency precision, and convert through `Prisma.Decimal` into integer minor units (`bigint`) without `number` arithmetic. Harmless trailing zeroes (for example, `"100.00"` for VND) may be trimmed; nonzero excess fractional precision and `Decimal(20,4)` overflow are rejected rather than rounded silently. Convert minor units back to Decimal for writes and canonical currency-precision decimal strings for DTOs. Use `Intl.NumberFormat` only for display, never as the money calculation source. No exchange rates or cross-currency settlement.

## 7. Split normalization

All three modes require a nonempty ordered array of distinct `userId`s, current membership, nonnegative normalized amounts, and an exact sum equal to Expense.amount. Zero-valued individual splits are valid when a small amount has more participants than minor units; they create no baseline obligation.

| Mode | Accepted split input | Exact normalization |
|---|---|---|
| EQUAL | `{ userId }[]` | For total minor units `T` and `n` users: `q = T div n`, `r = T mod n`; assign `q + 1` to the first `r` entries in **client input order**, `q` to the rest. Store `percentage = null`. |
| PERCENTAGE | `{ userId, percentage }[]` per docs/03 | Parse each finite JSON percentage's canonical decimal text with Decimal; require each in `[0,100]` and exact Decimal sum `100`. Compute exact fractional minor-unit shares, floor each, then give the remaining units to largest fractional remainders; ties use `userId ASC`. Store the approved ERD `Float?` percentage only for display/audit, never to recompute monetary amounts. |
| CUSTOM | `{ userId, amount: string }[]` | Convert each decimal amount to minor units with Trip precision; require exact sum `T`. Store `percentage = null`. |

Never multiply or sum JS binary floats for money. Because the approved ERD uses `Float?` for stored percentage, validation/calculation uses the request's Decimal representation; persisted `percentage` is non-authoritative descriptive data. PATCH changing `amount`, `splitType`, or `splits` requires a **complete fresh splits array**; never recalculate from persisted Float or guess lost EQUAL input order. Other PATCH fields may omit `splits`; keep existing normalized rows, but revalidate their current-member eligibility at write time.

## 8. Expense authorization

For every private route: authenticate, require current `User.status = ACTIVE`, resolve Trip/Expense within route `tripId`, require current Trip membership, then apply action-specific permission. GET list/detail/settlement and POST allow OWNER/MEMBER equally. PATCH/DELETE require `expense.createdBy === actor.id`, returning `403 NOT_RESOURCE_OWNER` otherwise; `paidBy` and OWNER role confer no edit/delete right. A removed/left creator cannot mutate while not a current member. `planMode` is never consulted. Client affordances mirror permissions but never replace server checks.

## 9. Service transaction boundaries

Use function-based `expense-service` directly with Prisma, not a repository or Yjs. Create/update run in one PostgreSQL transaction: recheck ACTIVE actor and Trip membership; lock the Trip row to serialize against Trip currency changes; load Trip currency; lock/recheck relevant current `TripMember` rows in deterministic `userId ASC` order so concurrent leave/removal cannot invalidate write-time membership; verify payer and all participants; parse and normalize the complete effective split; write Expense and all Split rows; verify exact final minor-unit sum; commit. No partial Expense or mixed old/new splits. PATCH loads the expense scoped to Trip and checks creator before business validation. Replace splits atomically only when split-related input changes. DELETE is creator-only in a transaction, with ExpenseSplit cascade. Read services use explicit selects/DTO mapping, never raw Prisma serialization.

Expense create and Trip currency PATCH must acquire the same Trip-row lock before their respective insert/`Expense`-existence check. This closes the create-versus-currency-change race without a new coordination table or touching M4's Yjs lock. Keep lock ordering consistent with membership operations; integration tests must exercise concurrent mutations.

## 10. API contracts

Use only the routes approved in docs/03. Authenticated mutation routes keep the existing same-origin, strict JSON, UTF-8, 16 KiB body, and standard error-envelope conventions. No client `createdBy`, `tripId`, `currency`, raw Prisma relation, or settlement write payload is accepted.

| Method/path | Request | Explicit response |
|---|---|---|
| `GET /api/v1/trips/:tripId/expenses` | none | `200 ExpenseDto[]`, deterministic `expenseDate DESC, createdAt DESC, id DESC`; list may include splits needed for summary, not raw rows. |
| `POST /api/v1/trips/:tripId/expenses` | `paidBy`, decimal-string `amount`, nonempty `description`, optional `category`, `splitType`, ISO 8601 `expenseDate`, complete mode-specific `splits` | `201 ExpenseDto`; actor supplies `createdBy` server-side. |
| `GET /api/v1/trips/:tripId/expenses/:expenseId` | none | `200 ExpenseDto`, scoped to Trip. |
| `PATCH /api/v1/trips/:tripId/expenses/:expenseId` | nonempty allowlisted subset of create fields; complete `splits` required with any `amount`, `splitType`, or `splits` change | `200 ExpenseDto`; recompute atomically. |
| `DELETE /api/v1/trips/:tripId/expenses/:expenseId` | none | `204` empty body. |
| `GET /api/v1/trips/:tripId/settlement` | none | `200 { currency, balances, transfers }`, computed live. |

`ExpenseDto` explicitly allows `id`, `tripId`, `paidBy`, `createdBy`, currency-precision decimal-string `amount`, `description`, `category: string | null`, `splitType`, ISO `expenseDate`, ISO `createdAt`, and `splits: { userId, amount: string, percentage: number | null }[]` ordered by `userId ASC` (the original EQUAL order is not stored; its allocated amounts are). It does not expose User email, password/auth fields, or `TripMember` internals. The list/detail DTOs use the same financial fields; never return a Prisma Decimal object. `SettlementDto` follows docs/03: `currency`, `balances: { userId, balance: string }[]`, and `transfers: { fromUserId, toUserId, amount: string }[]`. Balances include zero entries and are ordered `userId ASC`; transfer order is the greedy iteration order. Safe display names/nicknames may be fetched separately for UI, not by exposing private User objects in these DTOs.

## 11. Balance calculation

Query every Expense/Split in the Trip, validate persisted exact split totals, and accumulate minor-unit `bigint`: `balance[paidBy] += amount`, `balance[split.userId] -= split.amount`. Seed the map with all current members **and** all historical payer/participant IDs, so zero-balance current and historically referenced users are represented. Require sum of balances to be zero; fail rather than return misleading numbers if stored data violates accounting invariants. Return signed decimal strings at Trip precision. Do not filter balances to current members.

## 12. Settlement algorithm

Partition positive balances (creditors) and negative balances (debtors). On each iteration choose the greatest positive and greatest absolute negative; independently break equal-amount ties by `userId ASC`. Emit `fromUserId = debtor`, `toUserId = creditor`, `amount = min(creditor, -debtor)` in minor units. Subtract/add, remove zero balances, repeat. Require every transfer positive and non-self, and all balances exactly zero afterward. No rounding occurs in settlement because inputs are integer minor units. The result is deterministic for identical Expense/Split data and is a greedy simplification, **not** a global minimum-transfer guarantee. The optional baseline metric counts a direct obligation only when `split.userId !== paidBy && split.amount > 0`; self-paid portions create no debt to oneself.

## 13. Historical member/User handling

Removing/leaving a Trip deletes `TripMember` only; User soft deletion preserves `User.id`. Expense/Split foreign keys reference User rows with `Restrict`, so historical accounting survives both. Settlement reads the union of current and historically referenced user IDs. UI uses current Trip nickname when present, then nullable User name or a safe “Former member” label; never leak tombstone email. Historical Expense remains readable to current Trip members, but a non-current/disabled user cannot access it, and any later update must pass current payer/participant validation. Trip physical deletion cascades Expense then ExpenseSplit, without hard-deleting Users.

## 14. Trip currency mutation guard

If requested `Trip.currency` equals current currency, it is a no-op for this guard. If it differs and **any** Expense exists, reject with `409 TRIP_CURRENCY_LOCKED`; never reinterpret recorded amounts. If none exists, OWNER may change currency under the same Trip-row lock used by Expense create. Apply this guard to both ordinary Trip PATCH and combined date-and-currency PATCH **before** the M4 Yjs-first date mutation; date-only PATCH retains its approved behavior. A failed combined PATCH must not have changed Plan dates. Existing ISO-valid but M5-unsupported currencies may be changed before the first Expense; M5 writes cannot proceed until the currency has a precision mapping.

## 15. UI/component integration

Activate `/trips/[tripId]/expenses` and its Trip tab only with working APIs/services. Keep the approved Expenses layout, semantic tokens, Geist, light/dark support, `GlobalNavbar`, `PageContainer`, `TripHeader`, `TripTabs`, `ExpenseDashboard`, `ExpenseItem`, `SummaryCard`, Dialog, and primitives where valid. Replace the mock-only dashboard input with typed real DTO view models; do not import `src/mocks/trip-expenses.ts` into production. Implement Add/Edit/Delete for the creator only; payer selector and participant controls list current members, with ordered EQUAL participants and accessible PERCENTAGE/CUSTOM fields. Show server-side validation near fields, loading/empty/error states, currency-specific amount formatting, balances and suggested transfers from live APIs. Never render fake “coming soon” data. Historical users get safe labels and remain in balances/transfers; the current mock category/icon union must not constrain the API's optional category string. Responsive desktop/tablet/mobile arrangement follows `docs/ui/component-map.md`; no redesign of the approved visual foundation.

## 16. Error contracts

Keep `{ "error": { "code": string, "message": string } }`. `400 VALIDATION_ERROR`/`INVALID_JSON` covers malformed JSON, unknown fields, empty PATCH, invalid decimal syntax, split shape/duplicates, or malformed timestamp. `401 AUTH_REQUIRED`; `403 ACCOUNT_DISABLED`, `NOT_TRIP_MEMBER`/`FORBIDDEN`, `NOT_RESOURCE_OWNER`, or existing `INVALID_ORIGIN`; `404 TRIP_NOT_FOUND`/`EXPENSE_NOT_FOUND`; `409 TRIP_CURRENCY_LOCKED`; `422 INVALID_AMOUNT`, `INVALID_SPLIT`, or `UNSUPPORTED_EXPENSE_CURRENCY` cover valid-shape business failures (precision/overflow, percentage not exactly 100, wrong CUSTOM total, non-current payer/participants). Never expose DB internals. Preserve existing `413 REQUEST_TOO_LARGE` for oversized bodies.

## 17. Unit tests

Pure tests for the precision map and unsupported code, Decimal-string↔minor-unit conversion/overflow, EQUAL exact/remainder in client order (0- and 2-decimal currencies), PERCENTAGE exact 100/rounding/largest-remainder tie, CUSTOM exact/mismatch, empty/duplicate/zero splits, no binary-float monetary operations, paidBy outside splits, balance signs/sum/zero entries, historical IDs, self-paid baseline exclusion, greedy creditor/debtor order and `userId ASC` ties, final-zero/no-self/no-zero-transfer invariants, and input permutation determinism where ordering is not an explicit EQUAL rule.

## 18. PostgreSQL integration tests

Use only dedicated `tripshare_test`, real Prisma/PostgreSQL and migration 005. Test fresh/upgrade migration, CHECK/unique/FK/cascade, atomic create/update and rollback injection, creator-only mutation including OWNER non-creator denial, planMode VIEW independence, `createdBy` distinct from `paidBy`, current-member validation, concurrent member removal/currency-change/create races, no partial split replacement, historical leave/remove/DELETED references and settlement, currency lock after first Expense (including combined date PATCH), Trip deletion cascade, precise VND/JPY/USD/EUR values and unsupported currency rejection. Do not assert raw Prisma serialization as an API contract.

## 19. Playwright scenarios

Through the real UI/API on the test DB: two users create/join a Trip, open Expenses only after implementation, create EQUAL expense and verify remainder/display; validate PERCENTAGE/CUSTOM errors and correction; edit/delete own expense; verify OWNER cannot edit/delete another creator's expense; payer differs from creator and need not be participant; balances/transfers change after create/update/delete; a member leaves while their historical expense remains visible/calculable to remaining members; keyboard, mobile, light/dark, empty/loading/error and no hydration regression. Preserve existing M0–M4 E2E assertions.

## 20. Failure injection

Force split insert failure after Expense creation, split replacement failure after Expense update, membership removal during write, currency change racing creation, unauthorized/stale actor, Decimal overflow, invalid stored split sum, and failure during delete. Assert transaction rollback/no partial financial state, stable permissions, exact accounting or explicit error, and no leaked data. Settlement must fail closed on invalid persisted totals rather than emit transfers from corrupt data.

## 21. Expected files/modules

Plan `prisma/schema.prisma` and a new migration directory named `005_expense` at implementation time only; `src/domain/expense/{validation,money,splits,settlement,dto}.ts` (or equally small cohesive modules); `src/services/{expense-service,settlement-service}.ts`; six docs/03-approved Route Handlers under `src/app/api/v1/trips/[tripId]/`; `src/app/trips/[tripId]/expenses/page.tsx`; typed Expense form/view-model components under `src/components/expenses/`; `src/components/trips/trip-navigation.ts` for the real tab; minimal Trip currency guard in `trip-service` and its combined date-PATCH path; focused unit/integration/E2E tests. Reuse existing auth/HTTP, layout and UI primitives. Do not add a repository layer or change M4 behavior unrelated to the currency guard.

## 22. Implementation slice order

1. Write money/precision and split pure functions with unit tests.
2. Add `005_expense` schema/migration; verify fresh and 004→005 paths on test DB.
3. Add transactional Expense service, creator/current-member checks and Trip currency guard, then PostgreSQL/failure/concurrency tests.
4. Add live settlement service and deterministic algorithm tests.
5. Add strict API DTO/validation/routes and contract tests.
6. Connect approved Expenses UI to real services, replace mock-backed production content, and expose route/tab only when functional.
7. Run E2E and full relevant regression; confirm no M6 work and no M4 regression.

## 23. M5 exit gate

M5 passes only when migration 005 is safe on fresh/upgrade databases; create/update/delete are atomic and correctly authorized; current-member and historical-reference rules hold; currency precision and all split modes conserve exact minor units; currency cannot change after Expense exists; live balances/greedy transfers meet all invariants; real Expenses route/navigation has no fake data; and format, lint, typecheck, unit, PostgreSQL integration, build, Playwright and `git diff --check` pass. M4 behavior remains intact. M5 completion finishes private Core functionality, **not** Community or release readiness.

## 24. Remaining risks

- Approved `ExpenseSplit.percentage Float?` is approximate storage. Never use it to reconstruct money; if future requirements demand exact persisted percentages, that is a separate ERD/migration decision.
- Current Trip currency validation accepts more ISO codes than M5's explicit precision map. Fail closed for unsupported Expense/settlement operations; do not assume two decimals.
- Concurrent membership/currency changes can invalidate a check performed outside the write transaction. Keep row-lock order and mutation-boundary rechecks explicit; verify under real PostgreSQL concurrency.
- Historical users may lack a current nickname or have a tombstone email. Keep IDs in accounting and use privacy-safe labels.
- The old mock Expenses dashboard contains display-only categories, disabled Add, and precomputed balances. Reuse its visuals but not its data or false functionality.

## 25. User decisions required

**None identified.** The approved ERD/API and later M4–M8 roadmap resolve the product contract. `Decimal(20,4)`, explicit initial precision map, deterministic percentage remainder ordering, PATCH complete-splits requirement, row-lock ordering, and error-code names are implementation choices within that contract; they do not add a product feature. The stale migration heading/status text noted above should be cleaned in source docs when implementation updates documentation, but it does not block M5 planning or require reopening M4.

**Readiness:** M5 production implementation is complete. This approved plan remains the implementation contract and M6 boundary.

## Implementation evidence (2026-10-04)

- M5 schema/migration, exact-money/split/settlement domain, transactional services, currency guard, six approved API method/path combinations, and the real Expenses UI are implemented. Production Expenses no longer imports mock accounting data.
- Migration verification passed for fresh 001→005 and existing 004→005 on `tripshare_test`; the same migration deployed non-destructively to `tripshare_dev`. Neither database was reset.
- Frozen install, Prisma generate/validate, format, lint, typecheck, 68/68 unit tests, 54/54 PostgreSQL integration tests, production build, 7/7 Playwright tests, credential-pattern scan, and `git diff --check` passed. M6 was not started.
