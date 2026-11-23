# Handoff: WH-H3b — keep former members when editing an Expense (V1 M1)

The frontend agent wrote the change and its unit tests, then stalled before gates and E2E. The Orchestrator finished the task on 2026-11-23: it reviewed the diff, removed the agent's temporary measurement and screenshot block from `expense-flow.spec.ts`, fixed a 390 px overflow the screenshots revealed, and ran the checks below.

## Change

- `expense-dashboard.tsx`: `formerMembersOf(editing, members, names)` lists the payer and split users of the Expense being edited who are not current members. They are extra participant rows and, for a former payer, an extra payer option, named from `names` (already `"{name} (left)"`). `editDraft` keeps every original split user. `openNew` clears `editing`, so a new Expense never lists them.
- Overflow fix: the participant `<fieldset>` is now `grid min-w-0 grid-cols-1`. Before, a fieldset's `min-width: min-content` and the implicit `auto` grid column kept the rows at their content width. At 390 px the "(left)" row with a 128 px amount field pushed the form 48 px past the dialog, and the whole form scrolled sideways. This was latent for any long name; the "(left)" suffix exposed it.
- `expense-flow.spec.ts`: the OWNER opens the orphaned Expense, the former member's checkbox is checked, and at 390 px no element of the dialog extends past its right edge. Then the description is saved, the balance stays `-101 ₫` and `(left)` remains in the split.
- `expense-dashboard.test.tsx`: 5 new cases (EQUAL, CUSTOM/PERCENTAGE, former payer, uncheck, not offered in new or unrelated edits).

## Known limit

At 390 px a long name is truncated ("Expense Me…"), so the "(left)" suffix can be cut inside the edit form row. The checkbox's accessible name and the Expense list still carry the full label.

## Evidence

| Command                                                                      | Result                                                                                                              |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `corepack pnpm typecheck` / `lint` / `format:check`                          | exit 0 / exit 0 / all files formatted                                                                               |
| `corepack pnpm test:unit --maxWorkers=2`                                     | 112 files, 1067 passed; 4 files did not start ("Timeout waiting for worker to respond", run took 73 min under load) |
| the 4 files alone (`stable-hash`, `plural`, `auth-redirect`, `destinations`) | 4 files, 11 passed in 5.9 s; total 116 files, 1078 tests                                                            |
| `vitest run … expense-dashboard.test.tsx` (after the overflow fix)           | 17/17                                                                                                               |
| `node scripts/check-client-boundary.mjs`                                     | 0 server leaks                                                                                                      |
| `rg -c 'import\("@/modules/planning' …`                                      | 1 / 1                                                                                                               |
| `corepack pnpm test:e2e src/test/e2e/expense-flow.spec.ts`                   | before the fix: failed, 4 elements past the dialog edge; after: 1 passed (final clean spec)                         |
| `corepack pnpm test:e2e src/test/e2e/trip-flow.spec.ts`                      | 1 passed (before the overflow fix; that fix touches only the Expense form)                                          |

Screenshots after the fix (390 px, light): `h3b-edit-former-390-top.png`, `h3b-edit-former-390-rows.png`.
