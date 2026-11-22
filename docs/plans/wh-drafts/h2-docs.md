# WH-H2 doc text for O2 (insertion points in shared docs)

Written by WH-H2 (Backend). Only O2 edits `docs/0x`. Texts match the frozen contract "Expenses" in `docs/agents/tasks/wh-contracts.md` and plan 37 H-D3, H-D4, H-D5. Line numbers are from `wave-h/wh` @ `c0cbc98`.

## `docs/03-api-routes.md`

### `## PATCH /api/v1/trips/:tripId/expenses/:expenseId` (line ~1154)

Replace `**Permission:** chỉ \`Expense.createdBy\`.` with:

> **Permission:** `Expense.createdBy`; hoặc OWNER của trip khi `createdBy` không còn là member hiện tại (Wave H, plan 37 H-D4). Người tạo còn trong trip (kể cả đã rời rồi vào lại) thì chỉ người tạo. Vi phạm → `403 NOT_RESOURCE_OWNER` (`Only the Expense creator may change it.`). OWNER sửa thì `createdBy` không đổi.

After "Nếu thay đổi split-related field, …" insert:

> Chỉ người trả/người chia **được thêm mới** so với bản trước khi sửa phải là member hiện tại (plan 37 H-D5); giữ nguyên người đã rời (làm payer hoặc người chia) thì được, kể cả khi đổi số tiền hoặc cách chia. Thêm người không còn là member → `422 INVALID_SPLIT` (`Payer and participants must be current Trip members.`).

### `## DELETE /api/v1/trips/:tripId/expenses/:expenseId` (line ~1178)

Replace `**Permission:** chỉ \`Expense.createdBy\`.` and `OWNER không override expense của người khác.` with:

> **Permission:** `Expense.createdBy`; hoặc OWNER khi `createdBy` không còn là member hiện tại (khoản chi mồ côi). OWNER không override khoản chi của member còn trong trip. Vi phạm → `403 NOT_RESOURCE_OWNER` (`Only the Expense creator may delete it.`).

## `docs/04-auth-permissions.md`

### `# 16. Expense Tracking authorization` (line ~666)

Replace the rule block (`Expense.createdBy == currentUser.id` … `OWNER không có quyền override expense của user khác trong v1.`) with:

```text
Expense.createdBy == currentUser.id
|| (TripMember(tripId, currentUser.id).role == OWNER
    && TripMember(tripId, Expense.createdBy) không tồn tại)
```

> mới được update/delete. OWNER chỉ xử lý được khoản chi **mồ côi** (người tạo đã rời hoặc bị xóa; Wave H, plan 37 H-D4); khoản chi của member còn trong trip vẫn chỉ người tạo. Người tạo vào lại trip thì khoản chi lại chỉ người tạo sửa/xóa được. `createdBy` không bao giờ đổi. Membership của người tạo được đọc `FOR SHARE` trong cùng transaction, sau khóa User `FOR SHARE` → Trip `FOR UPDATE` → TripMember của actor.

### `# 17. Expense permission matrix` (line ~720)

Add two rows after `| Xóa expense người khác | ❌ | ❌ |` and rename those two rows to `… người khác (người tạo còn trong trip)`:

```text
| Sửa expense mồ côi (người tạo đã rời/bị xóa) | ✅ | ❌ |
| Xóa expense mồ côi (người tạo đã rời/bị xóa) | ✅ | ❌ |
```

### Update-expense check order (line ~951)

Replace `expense.createdBy == user.id?` with `expense.createdBy == user.id, hoặc user là OWNER và người tạo không còn là member?`; after `validate split` add `người trả/người chia được thêm mới là member hiện tại?`.

### Rule 13 (line ~1031)

Replace with: `13. OWNER không override ownership của Expense/Comment của member còn trong trip; ngoại lệ duy nhất: Expense mồ côi (người tạo không còn là member) do OWNER sửa/xóa (Wave H, H-D4).`

## `docs/05-services.md` (optional)

If the expense service section lists `getExpenseDisplayNames`, add: referenced non-member → `"{name} (left)"`; no name → `"Former member"`; current member → `nickname ?? name ?? "Traveler"` (plan 37 H-D3). The same label shows for leaving and removal, everywhere in Expenses and Settle up.
