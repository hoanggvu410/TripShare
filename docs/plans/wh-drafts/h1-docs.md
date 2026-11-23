# WH-H1 doc text for O2 (insertion points in shared docs)

Written by WH-H1 (Backend). Only O2 edits `docs/0x`. Texts match the frozen contract in `docs/agents/tasks/wh-contracts.md`.

## `docs/03-api-routes.md`

### `## POST /api/v1/invites/accept` (line ~503): steps and errors

After step 3 ("lấy `tripId` từ token") insert:

> 3b. nếu có `TripMemberRemoval(tripId, userId)` và `iat * 1000 <= removedAt` → `403 MEMBER_REMOVED` (Wave H, plan 37 H-D6). Link tạo sau `removedAt` vẫn dùng được; tạo `TripMember` và xóa dòng `TripMemberRemoval` trong cùng transaction. Người tự rời không có dòng này nên link cũ vẫn dùng được.

Add to "Các error chính": `- MEMBER_REMOVED` (403, message `You were removed from this trip. Ask the owner for a new invite link.`).

### `## DELETE /api/v1/trips/:tripId/members/:userId` (line ~545)

Insert before "**Response:**":

> **Query:** `?confirmBalance=1` (Wave H, plan 37 H-D2). Không có cờ này mà số dư của member ≠ 0 → `409 OUTSTANDING_BALANCE` (kiểm sau mọi kiểm tra quyền, nên không che `FORBIDDEN`, `MEMBER_NOT_FOUND`, `OWNER_CANNOT_BE_REMOVED`). Message: `This member still owes {amount} {currency} in this trip.` hoặc `This member is still owed {amount} {currency} in this trip.` Khoản nợ vẫn nằm trong Settle up sau khi xóa.
>
> Xóa thành công ghi/cập nhật `TripMemberRemoval(tripId, userId, removedAt = now)`: link mời tạo trước thời điểm này không còn dùng được cho người đó.

### `## POST /api/v1/trips/:tripId/leave` (line ~559)

Insert before "**Response:**":

> **Query:** `?confirmBalance=1`. Không có cờ này mà số dư ≠ 0 → `409 OUTSTANDING_BALANCE`, message `You still owe {amount} {currency} in this trip.` hoặc `Other members still owe you {amount} {currency} in this trip.` Leave không ghi `TripMemberRemoval`.

Add `OUTSTANDING_BALANCE` to "Error đáng chú ý".

## `docs/04-auth-permissions.md` error table (line ~924)

Add rows:

| `OUTSTANDING_BALANCE` | 409 | leave/remove khi số dư ≠ 0 mà chưa có `?confirmBalance=1` (Wave H) |
| `MEMBER_REMOVED` | 403 | người bị OWNER xóa dùng link mời tạo trước lúc bị xóa (Wave H) |

Pre-existing mismatch (not changed by H1): the table says `OWNER_CANNOT_LEAVE` is 403; the code (`member-service.ts`) returns 409.

## ERD / schema doc

New model `TripMemberRemoval(tripId, userId, removedAt timestamptz(3))`, PK `(tripId, userId)`, index `userId`, both FKs `ON DELETE CASCADE`. Migration `20261123000000_trip_member_removal` (create table only, no data change). `removedAt` is written by the app, never a DB default.

## `docs/09-testing-strategy.md` (line ~293, "Sau remove/leave")

Add: remove → link cũ `MEMBER_REMOVED`, link mới vào được và xóa dòng removal; leave → link cũ vẫn vào được; số dư ≠ 0 → 409 tới khi `confirmBalance`.
