# Đợt H — Thành viên rời/bị xóa: cảnh báo số dư, khoản chi mồ côi, chặn link mời cũ

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Ba lỗi user báo 2026-11-22, đã đối chiếu code (mục 3): (1) rời hoặc bị xóa khi số dư ≠ 0 mà không có cảnh báo, người đã rời vẫn hiện tên thật, không có nhãn; (2) khoản chi dính tới người đã rời không sửa được (kể cả chỉ đổi mô tả), và khoản chi có người tạo đã rời thì không ai xóa được; (3) người bị OWNER xóa vào lại được bằng link mời cũ còn hạn, và test đang khẳng định điều đó.
- User đã chốt (2026-11-23): **cảnh báo rồi cho xác nhận** cho cả tự rời lẫn bị xóa (không chặn); khoản chi mồ côi **chỉ OWNER** được sửa/xóa; chặn link cũ **theo từng người** bằng một bảng mới `TripMemberRemoval` (link tạo sau khi xóa vẫn dùng được; người tự rời vào lại bình thường).
- Cách làm: H1 backend thành viên (cảnh báo số dư phía server, bảng mới + migration, kiểm link); H2 backend khoản chi (chỉ kiểm người được thêm mới, OWNER xử lý khoản chi mồ côi, nhãn "(left)"); H3 frontend (hộp thoại có số tiền, nút sửa/xóa cho OWNER, thông báo link bị thu hồi).
- Một migration chỉ thêm bảng, không đổi dữ liệu cũ. Phải áp dụng lên nhánh Neon **production trước khi push**. Không thêm dependency, không thêm dịch vụ.
- Trạng thái: **FROZEN 2026-11-23**. User đã chốt cả 8 quyết định H-D1 đến H-D8 (H-D2, H-D3, H-D5, H-D8 theo đúng khuyến nghị, 2026-11-23). Task Contracts: `docs/agents/tasks/wh-contracts.md`.
- **CLOSED 2026-11-23 (mục 7):** O1, H1 `c0cbc98`, H2 `3542e9f`, H3 `51fdc6d`/`dcebb46`, V1 `2aa8b68` (PASS kèm M1), H3b `6b0d328` (sửa M1), O2 `3c54781`. Gộp `main` `53865d3`, push và deploy 2026-11-23. Migration đã áp lên Neon production trước push (user, `migrate status` up to date).
- **Kiểm production 2026-11-23** (Orchestrator, Playwright; OWNER = tài khoản test, MEMBER = `+wh` tạo cho lần kiểm này): cảnh báo khi rời + `Leave anyway` (204, chuyển trang 1,1–2,4 s), `(left)`, OWNER xóa khoản chi mồ côi, form sửa giữ người đã rời và không tràn ở 390 px, cảnh báo khi xóa + `Remove anyway` (204), link cũ sau khi bị xóa → 403 `MEMBER_REMOVED` (không vào lại), link mới → vào được; chuyến tạm đã xóa.
- Còn mở: `(left)` có thể bị cắt trong hàng của form sửa ở 390 px; rủi ro m1, m2, n1 user đã chấp nhận (mục 7).

- Task family: WH. Owner: Orchestrator. Nhãn: **[Đã xác minh trong repo]** (`main` @ `20a1925`), **[Khuyến nghị]**, **[Cần duyệt]**, **[User đã chốt]**.

## 1. Mục tiêu và phạm vi

Trong phạm vi: `leaveTrip`, `removeTripMember`, `acceptTripInvite`; route `POST /api/v1/trips/[tripId]/leave`, `DELETE /api/v1/trips/[tripId]/members/[userId]`, `POST /api/v1/invites/accept`; `updateExpense`, `deleteExpense`, `getExpenseDisplayNames`; hộp thoại rời/xóa thành viên, quyền sửa/xóa trong trang Expenses, thông báo ở trang nhận lời mời; schema + migration `TripMemberRemoval`; test và docs liên quan.

Ngoài phạm vi: tick "đã trả" thay cho người đã rời (người còn lại trong cặp chuyển tiền vẫn tick được như hiện nay); route "Xóa tài khoản" (backlog); cho OWNER sửa khoản chi của thành viên **còn** trong chuyến; thông báo/email cho người bị xóa; dọn dữ liệu cũ trong `TripMemberRemoval`.

## 2. Quyết định

| #    | Câu hỏi                                      | Quyết định / khuyến nghị                                                                                                                                                                                                                                                                                                                                                                                                       | Nguồn          |
| ---- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| H-D1 | Rời/bị xóa khi số dư ≠ 0: chặn hay cảnh báo? | Cảnh báo rồi cho xác nhận, cho **cả hai** trường hợp. Khoản nợ vẫn nằm trong bảng thanh toán sau khi người đó rời.                                                                                                                                                                                                                                                                                                             | [User đã chốt] |
| H-D2 | Cảnh báo kiểm ở đâu?                         | Cả server lẫn UI. Hộp thoại hiện số tiền từ dữ liệu trang. Server trả **409 `OUTSTANDING_BALANCE`** nếu số dư ≠ 0 mà request không có `confirmBalance: true` (query `?confirmBalance=1` cho cả hai route); UI bắt 409 này, tải lại số dư và hiện bước cảnh báo. Lý do: số dư có thể đổi sau khi trang tải, và gọi API trực tiếp cũng phải qua cảnh báo. Không thêm trường mới vào error envelope: số tiền nằm trong `message`. | [User đã chốt] |
| H-D3 | Nhãn người đã rời hiển thị thế nào?          | UI đang bằng tiếng Anh, nên dùng **"Linh (left)"**; tên trống thì giữ "Former member". Server (`getExpenseDisplayNames`) gắn hậu tố, mọi chỗ trong Expenses và Settle up tự có nhãn. Cùng nhãn cho tự rời và bị xóa.                                                                                                                                                                                                           | [User đã chốt] |
| H-D4 | Khoản chi có người tạo đã rời: ai sửa/xóa?   | Chỉ OWNER. Người tạo còn trong chuyến thì giữ quy tắc cũ (chỉ người tạo). `createdBy` không đổi khi OWNER sửa.                                                                                                                                                                                                                                                                                                                 | [User đã chốt] |
| H-D5 | Sửa khoản chi có người đã rời                | Chỉ kiểm "là thành viên hiện tại" cho người trả/người chia **được thêm mới** so với bản cũ. Giữ nguyên người đã rời thì được; thêm người đã rời vào thì vẫn lỗi 422 `INVALID_SPLIT` như cũ.                                                                                                                                                                                                                                    | [User đã chốt] |
| H-D6 | Chặn người bị xóa dùng link cũ               | Bảng `TripMemberRemoval(tripId, userId, removedAt)`. Link tạo **trước** `removedAt` (so `iat` của token) bị từ chối **403 `MEMBER_REMOVED`**; link tạo sau thì vào được và dòng này bị xóa. Tự rời không tạo dòng.                                                                                                                                                                                                             | [User đã chốt] |
| H-D7 | Có cần migration?                            | Có, một migration chỉ thêm bảng. User đồng ý 2026-11-23 sau khi xem các cách không migration (mục 6).                                                                                                                                                                                                                                                                                                                          | [User đã chốt] |
| H-D8 | Khóa ngoại của `TripMemberRemoval`           | `trip` `onDelete: Cascade` (xóa chuyến thì xóa luôn), `user` `onDelete: Cascade` (User chỉ bị xóa mềm nên không ảnh hưởng). Khóa chính `@@id([tripId, userId])`; xóa lại cùng người thì cập nhật `removedAt`.                                                                                                                                                                                                                  | [User đã chốt] |

## 3. Hiện trạng [Đã xác minh trong repo]

- `src/modules/trips/server/member-service.ts:108` `removeTripMember` và `:161` `leaveTrip`: chỉ kiểm vai trò rồi xóa `TripMember` trong `withPermissionCutover`; không đọc số dư. Module `trips` xếp dưới `expenses` nên không được import `expenses`.
- `src/modules/expenses/server/expense-service.ts:273` `getExpenseDisplayNames`: người không còn là thành viên lấy `User.name`, chỉ khi tên trống mới thành "Former member".
- `expense-service.ts:214`: `updateExpense` gọi `requireCurrentParticipants` cho **tất cả** người trả/người chia mỗi lần sửa, nên sửa mô tả cũng lỗi 422. `:203` và `:247`: sửa/xóa chỉ cho `createdBy`.
- `src/modules/expenses/ui/expense-dashboard.tsx:569`: nút sửa chỉ hiện khi `createdBy === currentUserId`.
- `src/modules/trips/server/invite-token.ts`: token là HMAC không lưu DB, hạn 7 ngày, có `iat` (giây). `acceptTripInvite` (`member-service.ts:73`) không biết ai đã bị xóa.
- `src/test/integration/trip.integration.test.ts:260`: khẳng định người bị xóa vào lại bằng link cũ thành công.
- `withPermissionCutover` (`collaboration/server/permission-cutover-service.ts:30`) giữ transaction trong lúc gọi Liveblocks (có lần 30–40 s); khóa đầu tiên là advisory lock theo trip, không khóa dòng `Trip`.
- `settlement-service.ts` `readTripSettlement(transaction, tripId, currency)` trả `balances: { userId, balance }[]` đã gồm các khoản đã trả.

## 4. Thiết kế

### 4.1 H1 — backend thành viên

- `expenses/server/settlement-service.ts`: thêm `readMemberBalance(transaction, tripId, userId): Promise<{ balance: string; currency: string } | null>` (null nếu = 0), export qua `expenses/server.ts`. Đọc thường, **không khóa** dòng `Trip`: cảnh báo chỉ để báo, không phải bất biến; khóa `Trip FOR UPDATE` trong cutover sẽ chặn mọi khoản chi suốt thời gian gọi Liveblocks.
- `trips/server/member-service.ts`: `leaveTrip` và `removeTripMember` nhận thêm `options: { confirmBalance: boolean; readBalance: (tx, userId) => Promise<{ balance; currency } | null> }`. Trong `authorize` của cutover, sau các kiểm tra quyền hiện có: nếu `!confirmBalance` và `readBalance` khác null → `AppError 409 OUTSTANDING_BALANCE` với message có số tiền và chiều nợ ("still owes 120,000 VND" / "is owed …"). Kiểu callback khai báo trong `trips`, không import `expenses` (đúng hướng backlog "truyền callback").
- Route `leave/route.ts` và `members/[userId]/route.ts` (thuộc `src/app`, được ghép module): đọc cờ xác nhận (H-D2), truyền `readMemberBalance` vào.
- Schema `TripMemberRemoval` (H-D8) + migration `2026112x000000_trip_member_removal`. `removeTripMember` upsert dòng này trong `applyDatabaseChange`. `acceptTripInvite`: nếu có dòng và `iat * 1000 <= removedAt` → 403 `MEMBER_REMOVED`; nếu không, tạo `TripMember` và xóa dòng trong cùng transaction.
- Test: sửa `trip.integration.test.ts:260` (link cũ → `MEMBER_REMOVED`, link mới → vào được, người tự rời vào lại được); thêm ca số dư ≠ 0 có/không xác nhận, số dư = 0 không cần xác nhận, số dư lệch do khoản đã trả.

### 4.2 H2 — backend khoản chi

- `updateExpense`: tập kiểm = (người trả + người chia sau khi sửa) − (người trả + người chia trước khi sửa); bỏ qua `requireCurrentParticipants` nếu tập rỗng.
- `updateExpense`/`deleteExpense`: cho phép khi `createdBy === actor`, **hoặc** actor là OWNER và `createdBy` không còn là thành viên (`requireMember` trả về `role`). Thông báo lỗi `NOT_RESOURCE_OWNER` giữ nguyên.
- `getExpenseDisplayNames`: người được tham chiếu mà không còn là thành viên → `"<name> (left)"` (H-D3).
- Test: `expense.integration.test.ts` thêm: đổi mô tả khoản chi có người đã rời; thêm người đã rời → 422; OWNER sửa/xóa khoản chi mồ côi; OWNER **không** sửa được khoản chi của thành viên còn trong chuyến; MEMBER không xóa được khoản chi mồ côi; tên có "(left)".

### 4.3 H3 — frontend

- `trips/ui/members/member-actions.tsx`: `RemoveMemberButton` và `LeaveTripButton` nhận `balance?: { amount: string; currency: string; direction: "owes" | "owed" }`. Có số dư → hộp thoại thêm đoạn cảnh báo và nút đổi thành "Remove anyway" / "Leave anyway" (gửi cờ xác nhận). Nhận 409 `OUTSTANDING_BALANCE` khi trang chưa biết số dư → hiện message của server, `router.refresh()`, chuyển sang bước xác nhận.
- `src/app/trips/[tripId]/members/page.tsx`: lấy `getSettlement` (bỏ qua nếu tiền tệ không hỗ trợ) và truyền số dư cho từng thành viên.
- `expense-dashboard.tsx` + `src/app/trips/[tripId]/expenses/page.tsx`: truyền `isOwner` và danh sách `userId` thành viên hiện tại; `canEdit = createdBy === me || (isOwner && createdBy ∉ members)`.
- `trips/ui/members/invite-accept.tsx`: `MEMBER_REMOVED` → "You were removed from this trip. Ask the owner for a new invite link."
- Test component cho hai hộp thoại và cho `canEdit`. E2E: thêm một bước vào `expense-flow` (thành viên có số dư rời → cảnh báo → xác nhận → tên "(left)" → OWNER xóa khoản chi của người đó).

## 5. Task và thứ tự

| ID  | Vai trò      | Phụ thuộc    | Sở hữu file                                                                                                                                                                                                                                                                                          |
| --- | ------------ | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1  | Orchestrator | —            | Đóng băng H-D*, mã lỗi `OUTSTANDING_BALANCE`/`MEMBER_REMOVED`, cờ `confirmBalance`, chữ ký `readMemberBalance` và `options`; viết `docs/agents/tasks/wh-contracts.md`; tạo nhánh `wave-h/wh`.                                                                                                        |
| H1  | BACKEND      | O1           | `prisma/schema.prisma`, `prisma/migrations/<new>/`, `trips/server/member-service.ts`, `expenses/server/settlement-service.ts`, `expenses/server.ts`, hai route leave/members, `trip.integration.test.ts`, `plan.integration.test.ts` (chỉ chỗ gọi `leaveTrip`/`removeTripMember`) (+ unit test kèm). |
| H2  | BACKEND      | H1 (DB test) | `expenses/server/expense-service.ts`, `expense.integration.test.ts`.                                                                                                                                                                                                                                 |
| H3  | FRONTEND     | H1, H2       | `member-actions.tsx`, `invite-accept.tsx`, `members/page.tsx`, `expenses/page.tsx`, `expense-dashboard.tsx` (+ test), `src/test/e2e/expense-flow.spec.ts`.                                                                                                                                           |
| V1  | VERIFIER     | H1–H3        | Chỉ đọc; gates, **toàn bộ** integration, E2E `expense-flow` và `trip-flow`.                                                                                                                                                                                                                          |
| O2  | Orchestrator | V1 PASS      | Docs dùng chung (`02-erd`, `03-api-routes`, `04-auth-permissions`, `05-services`, `09-testing-strategy`), kết quả mục 7, `plan-closeout`.                                                                                                                                                            |

H1 và H2 không sửa chung file, nhưng chạy **lần lượt** vì chỉ một task được dùng DB test và máy không chịu được việc nặng song song. Thứ tự gộp: H1 → H2 → H3 → V1 → O2.

**Triển khai:** (1) user tạo nhánh sao lưu Neon (tùy chọn); (2) áp dụng migration lên nhánh Neon **production**, kiểm `select to_regclass('"TripMemberRemoval"')`; (3) gộp `wave-h/wh` vào `main`; (4) push (deploy). Đảo (2) và (3) thì xóa thành viên và nhận lời mời sẽ lỗi 500 trên production.

## 6. Rủi ro

- **Thứ tự migration/deploy:** như sự cố 2026-11-05 (Wave D). Giảm thiểu: bước kiểm `to_regclass` trước khi push.
- **Số dư đổi giữa lúc kiểm và lúc xóa** (H-D2 không khóa `Trip`): một khoản chi tạo cùng giây có thể không được cảnh báo. Chấp nhận được: khoản nợ vẫn được ghi đủ, chỉ thiếu cảnh báo.
- **`iat` tính theo giây:** link tạo trong cùng giây với lúc xóa bị coi là link cũ (an toàn, OWNER chỉ cần tạo link mới).
- **Đổi chữ ký `leaveTrip`/`removeTripMember`:** mọi nơi gọi (2 route, `trip.integration`, `plan.integration`) phải truyền `options`; V1 chạy toàn bộ integration.
- **Hậu tố "(left)" nằm trong chuỗi tên:** avatar lấy chữ cái đầu vẫn đúng; nếu sau này cần badge riêng thì đổi sang trả `formerIds`.
- Cách không cần migration đã xem và bỏ (2026-11-23): dùng `Trip.updatedAt` (sửa chuyến là chết hết link), mượn `RateLimitBucket` (tự dọn sau 24 h, link sống 7 ngày), mượn `AuthToken` (vẫn phải thêm enum), rút hạn link (chỉ giảm rủi ro).

## 7. Kết quả

2026-11-23, nhánh `wave-h/wh`. Bằng chứng chi tiết: `docs/plans/wh-drafts/{h1,h2,h3,h3b}-handoff.md`, `v1-docs.md`.

| Task | Commit               | Kết quả                                                                                                                                                                                                                                                                                              |
| ---- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1   | `edbf0fd`, `7269461` | Plan + contracts trên `main`; worktree `wave-h`; repo map tạo lại.                                                                                                                                                                                                                                   |
| H1   | `c0cbc98`            | Bảng + migration, cảnh báo số dư phía server, `MEMBER_REMOVED`. Integration `trip` 16/16, `expense` 30/30, `plan` 14/14; unit 1054/1054.                                                                                                                                                             |
| H2   | `3542e9f`            | Khoản chi mồ côi, chỉ kiểm người được thêm mới, nhãn `(left)`. Integration `expense` 36/36; toàn bộ 271/272 (1 lỗi realtime-auth chỉ khi chạy cả bộ, chạy riêng 10/10). Sửa một test M5 trái với H-D5.                                                                                               |
| H3   | `51fdc6d`, `dcebb46` | Hộp thoại có số tiền, nút OWNER, thông báo link bị thu hồi. Unit 1073/1073; E2E `expense-flow` đạt. `trip-flow` còn khẳng định vào lại bằng link cũ: Orchestrator sửa thành link cũ bị từ chối, link mới vào được (1 passed).                                                                        |
| V1   | `2aa8b68`            | **PASS** kèm M1 (Major): form sửa khoản chi bỏ người đã rời khỏi phần chia. Build đạt; toàn bộ integration 271/272 (lỗi còn lại là timeout mạng tới Liveblocks, chạy riêng 14/14); E2E `expense-flow`, `trip-flow`, `plan-flow` đạt. m1, m2, n1 được user chấp nhận.                                 |
| H3b  | `6b0d328`            | Sửa M1 (user chọn cách 1): form giữ người trả/người chia đã rời với nhãn `(left)`. Agent treo trước khi chạy gates; Orchestrator hoàn tất, phát hiện và sửa lỗi tràn ngang 48 px ở 390 px (`fieldset` → `grid min-w-0 grid-cols-1`). Unit 116 file / 1078 test; E2E `expense-flow`, `trip-flow` đạt. |
| O2   | (commit này)         | Docs dùng chung 02, 03, 04 (kèm sửa `OWNER_CANNOT_LEAVE` 403 → 409 theo code), 05, 09, 13.                                                                                                                                                                                                           |

Rủi ro được user chấp nhận (2026-11-23): `acceptTripInvite` đọc dòng removal ngoài transaction tạo membership (race cùng mili giây, OWNER xóa lại được); `iat` theo giây (link tạo cùng giây với lúc xóa bị coi là cũ); xóa khoản chi chưa có bước xác nhận (có từ trước). Giới hạn đã biết: ở 390 px tên dài bị rút gọn nên `(left)` có thể bị cắt trong hàng của form sửa. **2026-12-26 (plan 41 L-D25):** race đã vá, xóa khoản chi đã có bước xác nhận.

Release 2026-11-23: user áp migration lên Neon production; gộp `main` `53865d3`; push (`c098338..53865d3`) và deploy (user xác nhận Ready). Kiểm production (Orchestrator, Playwright, 2 tài khoản): 14 bước đạt sau một lần chạy lại. Lần đầu có 2 lỗi do script (chưa chờ response xóa; lần rời đầu tiên chậm hơn 30 s, nhiều khả năng do Liveblocks), lần chạy lại có bằng chứng response: `POST leave?confirmBalance=1` → 204, `DELETE member?confirmBalance=1` → 204, link cũ → 403 `MEMBER_REMOVED` và danh sách thành viên không có MEMBER, link mới tạo sau khi xóa → vào được (lần chạy đầu). Chuyến tạm đã xóa (204). Tài khoản `hoangbi4102005+wh@gmail.com` (tạo cho lần kiểm này) vẫn còn trong database.
