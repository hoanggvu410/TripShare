# WH-H3 doc text for O2 (insertion points in shared docs)

Written by WH-H3 (Frontend). Only O2 edits `docs/0x`. UI strings are the frozen "UI texts" of `docs/agents/tasks/wh-contracts.md` (plan 37 H-D1, H-D3, H-D4, H-D6). Line numbers are from `wave-h/wh` @ `3542e9f`.

## `docs/13-ui-ux-spec.md`

### `# 20. Expense item` (line ~767)

After "creator actions when allowed" code block, insert:

> Wave H (plan 37 H-D4): the edit menu shows for the creator, or for the trip OWNER when the creator is no longer a member (orphaned Expense). The same rule guards the edit and delete handlers (`canEditExpense` in `src/modules/expenses/ui/expense-dashboard.tsx`; the page passes `isOwner`). Former members appear as `"{name} (left)"` (server label, H-D3).

### `# 22. Members page` (line ~824), after "Use confirmation dialog for destructive actions."

> Wave H (plan 37 H-D1, H-D6): the members page reads the Settle up balance (only for a supported currency) and passes each member's balance to the dialogs.
>
> - Remove dialog: description always ends with `They can't rejoin with an old invite link.` With a balance, a coral note below the header: `{name} still owes {money}.` or `{name} is still owed {money}.` + `It stays in Settle up after they leave.`; the button becomes `Remove anyway` (pending `Removing…`) and sends `?confirmBalance=1`.
> - Leave dialog: with a balance, `You still owe {money}.` or `Others still owe you {money}.` + `It stays in Settle up after you leave.`; button `Leave anyway` (pending `Leaving…`).
> - If the server answers 409 `OUTSTANDING_BALANCE` (the page did not know the balance), the dialog shows the server message in its alert, refreshes the page and switches to the "anyway" button; the next click sends the flag.
> - `{money}` is `formatMoney(amount, currency)`. The note is part of the dialog's accessible description.

### Same section, after the invite-link paragraph

> A member the OWNER removed cannot use an invite link created before the removal: the accept page shows `You were removed from this trip. Ask the owner for a new invite link.` in its error slot (403 `MEMBER_REMOVED`). A link created after the removal works.

### `# 39. Confirmation dialogs` (line ~1323)

After "Button order" list, insert:

> When leaving or removing would leave an unsettled balance, the destructive button reads `Leave anyway` / `Remove anyway` and the amount is shown above the buttons (Wave H).
