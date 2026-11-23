# WH-H3 evidence (Frontend: dialogs, owner actions, invite message)

Branch `wave-h/wh`, parent `3542e9f`. Status: **PARTIAL**, one acceptance item blocked by a file outside the allowlist (`trip-flow`, see the end).

## What changed

- `src/modules/trips/ui/members/member-actions.tsx`: `RemoveMemberButton` / `LeaveTripButton` take `balance?: MemberBalanceView` (`{ amount, currency, direction: "owes" | "owed" }`, amount absolute). Shared hook `useDeparture`: known balance or a 409 `OUTSTANDING_BALANCE` makes the button `Remove anyway` / `Leave anyway`, which sends `?confirmBalance=1`; on the 409 the server message goes to the dialog's `role="alert"` and `router.refresh()` runs. Remove description always ends with `They can't rejoin with an old invite link.` The balance note is a `bg-coral-soft` paragraph placed **below the header** (full content width), linked into the dialog's `aria-describedby` together with the description. Money via `formatMoney`. No import from `expenses`.
- `src/app/trips/[tripId]/members/page.tsx`: `getSettlement` only when `currencyPrecision(trip.currency)` does not throw (same pattern as the expenses page), in parallel with the workspace counts; `toBalanceView` maps signed balance (`< 0` owes, `> 0` owed, zero → none) to each Remove button and to the viewer's Leave button.
- `src/modules/expenses/ui/expense-dashboard.tsx`: `isOwner: boolean` prop; exported `canEditExpense(createdBy, currentUserId, isOwner, members)`; used by the item menu (`canEdit`, `onMenu`), `openEdit` and `remove` guards. `src/app/trips/[tripId]/expenses/page.tsx` passes `isOwner={trip.currentUserRole === "OWNER"}`.
- `invite-accept.tsx`: unchanged; it already shows the server message in its error slot. New test proves `MEMBER_REMOVED`.
- Tests: new `member-actions.test.tsx` (10 cases: no balance, owes, owed, 409 fallback second click sends the flag, other errors keep the plain button, for both dialogs), new `invite-accept.test.tsx`, `canEdit` table (5 cases) + owner deletes an orphan / member has no menu in `expense-dashboard.test.tsx`, two new members-page cases (balance mapping, unsupported currency skips `getSettlement`). E2E `expense-flow`: member owing 101 ₫ sees `You still owe 101 ₫. It stays in Settle up after you leave.`, clicks `Leave anyway`, lands on `/trips`; owner sees `Expense Member (left)` and deletes Dinner.

## Screenshots (remove dialog, member owes 625,000 ₫)

- [1440 light](h3-remove-dialog-1440-light.png) · [1440 dark](h3-remove-dialog-1440-dark.png)
- [390 light](h3-remove-dialog-390-light.png) · [390 dark](h3-remove-dialog-390-dark.png)

Captured with a temporary Playwright spec + config in the session scratchpad (not committed), against the E2E dev server and `tripshare_test`. Measured with `getBoundingClientRect` in the dialog:

| Viewport   | Description x–right | Warning x–right | Buttons x–right | Gap desc→warning / warning→buttons | Overflow | Warning text / bg                 |
| ---------- | ------------------- | --------------- | --------------- | ---------------------------------- | -------- | --------------------------------- |
| 1440 light | 489–903             | 489–951         | 718–951         | 20 / 20 px                         | none     | rgb(19,27,45) on rgb(252,222,214) |
| 1440 dark  | 489–903             | 489–951         | 718–951         | 20 / 20 px                         | none     | rgb(255,249,246) on rgb(80,49,47) |
| 390 light  | 41–301              | 41–349          | 41–349          | 20 / 20 px                         | none     | rgb(19,27,45) on rgb(252,222,214) |
| 390 dark   | 41–301              | 41–349          | 41–349          | 20 / 20 px                         | none     | rgb(255,249,246) on rgb(80,49,47) |

First capture had the note inside `DialogHeader` (which has `pr-12` for the close button), so its right edge stopped 48 px short of the buttons (301 vs 349, 903 vs 951). Moved it out of the header: left edge matches the description, right edge matches the buttons. Description keeps the header's `pr-12` like every other dialog. Added `text-pretty` to avoid a one-word last line at 1440. Both palettes are high contrast (dark text on light coral; near-white on dark coral).

## Commands (worktree `D:/tripshare-worktrees/wave-h`, sequential)

| Command                                                                                                                                                         | Result                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `corepack pnpm exec vitest run --maxWorkers=2 src/modules/trips/ui/members "src/app/trips/[tripId]/members" src/modules/expenses/ui/expense-dashboard.test.tsx` | 4 files, 25/25 passed (after fixing two regex escapes in my test)                                                |
| `node scripts/check-test-db.mjs` (before every E2E/screenshot run)                                                                                              | `host=localhost db=tripshare_test`                                                                               |
| `corepack pnpm test:e2e src/test/e2e/expense-flow.spec.ts` (before and after the layout change)                                                                 | 1 passed both times (45.7 s, 29.4 s)                                                                             |
| `corepack pnpm test:e2e src/test/e2e/trip-flow.spec.ts`                                                                                                         | **1 failed**: see below                                                                                          |
| `corepack pnpm exec playwright test -c <scratchpad>/shots.config.ts` (3 runs)                                                                                   | 1 passed each; last run produced the 4 screenshots and the table above                                           |
| `corepack pnpm typecheck`                                                                                                                                       | exit 0                                                                                                           |
| `corepack pnpm lint`                                                                                                                                            | exit 0                                                                                                           |
| `corepack pnpm format:check`                                                                                                                                    | first FAIL (2 of my files), `prettier --write` on owned files, then "All matched files use Prettier code style!" |
| `corepack pnpm test:unit --maxWorkers=2`                                                                                                                        | 116 files, 1073/1073 passed                                                                                      |
| `node scripts/check-client-boundary.mjs`                                                                                                                        | 62 client entry files, 0 server leak(s)                                                                          |
| `MSYS_NO_PATHCONV=1 rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips`                                                           | 1 / 1                                                                                                            |
| `MSYS_NO_PATHCONV=1 rg -n "from \"@/modules/expenses" src/modules/trips`                                                                                        | no output                                                                                                        |
| `git diff --check`                                                                                                                                              | exit 0                                                                                                           |

## Blocked: `trip-flow` E2E (file outside the allowlist)

`src/test/e2e/trip-flow.spec.ts:124-126` asserts the old behaviour: after the OWNER removes M2 Member, the member opens the **old** invite URL, clicks Join and expects the trip heading. Since WH-H1 that is correctly refused: the page snapshot shows the alert `You were removed from this trip. Ask the owner for a new invite link.` (403 `MEMBER_REMOVED`, the H3 UI working as specified). The failure is not caused by H3 code and would fail on `3542e9f` too (the backend change is in H1). Proposed edit (needs `trip-flow.spec.ts` in some task's allowlist): expect that alert, then have the owner create a new invitation link and the member join with it, expecting the trip heading (H-D6: a link created after the removal works).

## Known limitations (not changed, outside H3 scope)

- Editing an orphaned Expense in the dashboard form: `editDraft` keeps only **current** members as participants and the payer select lists only current members, so saving an edit (not a delete) silently drops former members from the split. H-D5 allows keeping them server-side; the form does not offer it. Showing former members in the form is a product/visual decision for the Orchestrator.
- Delete expense has no confirmation step (pre-existing; `docs/13` §39 lists "Delete Expense").
