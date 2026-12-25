# TripShare — Authentication & Permissions

Tài liệu này định nghĩa authentication và authorization cho TripShare v1.

Nguồn tham chiếu:
- `docs/01-overview-final.md`
- `docs/02-erd-final.md`
- `docs/03-api-routes.md`

Mục tiêu:
- xác định user đăng nhập bằng cách nào;
- xác định trạng thái account nào được phép truy cập hệ thống;
- xác định quyền theo `TripMember.role`, `Trip.planMode` và ownership của resource;
- đảm bảo permission luôn lấy từ trạng thái hiện tại trong database, không đóng cứng vào JWT;
- giữ Plan và Expense Tracking là hai permission domain tách biệt.

---

# 1. Authentication model

TripShare hỗ trợ hai phương thức đăng nhập:

```text
Google OAuth
Email + Password
```

Cả hai cùng ánh xạ về một `User` trong hệ thống.

Persistence:

```text
Google OAuth identity → Auth.js Account
Email verification    → AuthToken(type = EMAIL_VERIFY)
Password reset        → AuthToken(type = PASSWORD_RESET)
Session               → JWT, không có Session table
```

`AuthToken` chỉ lưu hash của random raw token, có expiry và `usedAt`. Raw token chỉ xuất hiện trong link gửi cho user.

`User.name` nullable. Không persist tên được suy đoán từ email khi provider không trả display name; presentation layer có thể dùng provider/local name hoặc safe fallback như email local-part/initials và không expose full private email nếu không cần.

Session strategy:

```text
JWT session
```

JWT dùng để xác định identity của user, chủ yếu là:

```text
userId
```

JWT **không chứa permission động của trip** như:

```text
TripMember.role
Trip.planMode
Expense.createdBy
```

Các permission này luôn được đọc từ database khi xử lý request.

Lý do: role, membership và `planMode` có thể thay đổi trong khi JWT hiện tại vẫn còn hạn.

---

# 2. User account state

`User` có ba trạng thái:

```text
ACTIVE
DELETED
BANNED
```

## `ACTIVE`

User hoạt động bình thường:

- đăng nhập được;
- truy cập API được;
- tạo/join trip được;
- sử dụng Plan và Expense Tracking theo permission của trip.

## `DELETED`

Account đã bị xóa mềm.

Quy tắc:

- không đăng nhập được bằng account cũ;
- JWT cũ không được tiếp tục truy cập protected API;
- row `User` vẫn tồn tại để giữ foreign key và dữ liệu lịch sử;
- email gốc được giải phóng để có thể đăng ký lại thành account mới;
- mọi verification/reset `AuthToken` chưa dùng bị invalidated;
- mọi Google OAuth `Account` của User bị unlink/delete để provider identity có thể tạo/link một User mới.

Khi chuyển sang `DELETED`, hệ thống thay email hiện tại bằng một **tombstone email duy nhất** thay vì hard delete row.

Ví dụ logic:

```text
old:
user@example.com

after soft delete:
<unique tombstone value>
```

Format tombstone cụ thể là implementation detail, nhưng phải:
- unique;
- không còn chiếm email gốc;
- không được dùng để đăng nhập.

## `BANNED`

Account bị chặn.

Quy tắc:

- không đăng nhập được;
- JWT cũ không được tiếp tục truy cập protected API;
- row `User` và email gốc vẫn được giữ;
- OAuth `Account` identity vẫn được giữ;
- email đó không được đăng ký lại;
- Google identity đó không được tạo/link account khác;
- dữ liệu lịch sử vẫn được giữ nguyên.

Vì `User.email` là unique, việc giữ email gốc của user `BANNED` đồng thời ngăn tạo account mới với cùng email.

---

# 3. Không có admin role trong v1

TripShare v1 không có:

```text
ADMIN role
admin dashboard
admin API
```

Không thêm:

```text
User.systemRole
```

Nếu cần ban/xóa account trong v1, thao tác vận hành được thực hiện qua transaction/runbook đã định nghĩa, không phải một `UPDATE status` rời rạc. Ban giữ email/OAuth Account, invalidate token và đổi `status = BANNED`; xóa phải atomically tombstone email, invalidate token, unlink/delete OAuth Account và đổi `status = DELETED`.

Admin feature đầy đủ được để dành cho phiên bản sau.

---

# 4. Registration

Ai cũng có thể tạo tài khoản TripShare nếu email không thuộc một account `ACTIVE` hoặc `BANNED` hiện có. Email đã được giải phóng từ account `DELETED` có thể đăng ký lại thành account mới.

Không yêu cầu invitation để đăng ký account.

Invitation chỉ dùng để join một trip cụ thể.

---

## 4.1 Email + Password registration

Flow:

```text
Register
   ↓
create User
   ↓
send verification email
   ↓
verify email
   ↓
allow login
```

User chưa verify email:

```text
không được đăng nhập
```

Email/password account lưu Argon2id encoded hash; không lưu plaintext password. Baseline trước benchmark là OWASP minimum `m = 19456 KiB`, `t = 2`, `p = 1`; implementation phải benchmark trên Vercel runtime và chỉ tăng cost nếu vẫn giữ latency/memory phù hợp.

---

## 4.2 Email verification

Email verification bắt buộc với account đăng ký bằng email/password.

Verification token phải:

- có expiry;
- chỉ hợp lệ cho đúng account/email;
- không thể dùng sau khi verification đã hoàn tất.

Server tạo random token đủ entropy, gửi raw value cho user và chỉ lưu cryptographic hash trong `AuthToken(type = EMAIL_VERIFY)`. Consume thành công phải atomically kiểm tra đúng user/type, `usedAt IS NULL`, `expiresAt > now`, set `User.emailVerified` và `AuthToken.usedAt`.

Email verification/reset production được gửi qua Resend. Auth logic gọi `emailService`; không gọi Resend SDK trực tiếp từ domain service.

---

# 5. Google OAuth

User có thể đăng nhập bằng Google OAuth.

## 5.1 Google login lần đầu

Nếu email chưa tồn tại:

```text
Google OAuth
    ↓
create User
    ↓
status = ACTIVE
```

Google email được coi là verified khi provider trả về verified email hợp lệ.

---

## 5.2 Google email trùng account hiện có

Nếu Google OAuth trả về cùng email với một account Email/Password hiện có:

```text
same normalized verified email
        ↓
link vào cùng User
```

Không tạo User thứ hai.

Auto-link chỉ được phép khi email từ OAuth provider đã được xác minh.

Nếu local User vẫn `ACTIVE` nhưng email/password chưa được verify, verified Google identity chứng minh quyền kiểm soát email và được link vào cùng User. Trong cùng mutation boundary, hệ thống phải:

```text
set emailVerified from trusted provider evidence
set passwordHash = null
invalidate unused EMAIL_VERIFY/PASSWORD_RESET AuthToken
create/link Google Account
```

Password chưa từng được verify không được tiếp tục sử dụng sau auto-link. Muốn đăng nhập bằng password về sau, user phải lập password mới qua verified recovery/reset flow.

Nếu account hiện tại:

```text
DELETED
```

email gốc đã được giải phóng nên Google login có thể tạo account mới với email đó.

Soft-delete transaction đã unlink OAuth Account cũ, vì vậy cùng verified Google provider identity cũng có thể tạo/link User mới; User ID cũ và memberships lịch sử không được phục hồi.

Nếu account hiện tại:

```text
BANNED
```

login/link bị từ chối.

Áp dụng cho cả normalized email và provider identity vì BANNED giữ nguyên email lẫn OAuth Account.

---

# 6. Forgot / Reset Password

Email/password account hỗ trợ forgot password trong v1.

Flow:

```text
request reset
     ↓
send reset link
     ↓
one-time token + expiry
     ↓
set new password
```

Reset token phải:

- dùng một lần;
- có expiry;
- gắn với đúng account;
- không hợp lệ sau khi reset thành công.

Reset token dùng cùng bảng `AuthToken` với `type = PASSWORD_RESET`. Consume thành công phải atomically kiểm tra đúng user/type, account vẫn `ACTIVE`, `usedAt IS NULL`, `expiresAt > now`, cập nhật `passwordHash` và set `usedAt`.

Đổi/reset password **không revoke toàn bộ JWT session hiện tại trong v1**.

Các JWT session đang tồn tại tiếp tục sống tới khi hết hạn, trừ khi account chuyển khỏi `ACTIVE`.

---

# 7. Protected request authentication flow

Mọi protected business API chạy theo flow:

```text
Request
   ↓
Valid JWT session?
   ↓
resolve User
   ↓
User.status == ACTIVE?
   ↓
resource-specific authorization
   ↓
service
```

Nếu không có session hợp lệ:

```text
401 AUTH_REQUIRED
```

Nếu User không còn `ACTIVE`:

```text
403 ACCOUNT_DISABLED
```

Không cần expose cho client account là `DELETED` hay `BANNED`.

Ví dụ:

```json
{
  "error": {
    "code": "ACCOUNT_DISABLED",
    "message": "This account is not active."
  }
}
```

---

# 8. JWT responsibility

JWT trả lời:

```text
"Request này đến từ user nào?"
```

Database trả lời:

```text
"User đó hiện được làm gì?"
```

Không encode các permission sau vào JWT:

```text
Trip role
Trip membership
Plan mode
Expense ownership
Comment ownership
```

Ví dụ OWNER remove MEMBER:

```text
DELETE TripMember
```

JWT của MEMBER vẫn có thể còn hạn, nhưng request tiếp theo:

```text
JWT hợp lệ
    ↓
User ACTIVE
    ↓
không còn TripMember
    ↓
403
```

Nhờ vậy member mất quyền trip ngay mà không cần revoke JWT.

---

# 9. Trip-level authorization

Mỗi quan hệ user-trip nằm trong `TripMember`.

Role:

```text
OWNER
MEMBER
```

Nếu user không có `TripMember` tương ứng với `tripId`:

```text
403 FORBIDDEN
```

TripShare v1 chủ động dùng `403`, không che sự tồn tại của trip bằng `404`.

---

# 10. OWNER permissions

OWNER là role quản lý trip.

OWNER được:

- xem trip;
- sửa metadata trip, gồm `destination`;
- xóa toàn bộ trip;
- tạo invite link;
- remove MEMBER;
- đổi `planMode`;
- luôn chỉnh sửa Plan;
- sử dụng Expense Tracking như MEMBER.

OWNER không được:

- leave trip trong v1;
- sửa/xóa expense của user khác;
- xóa comment của user khác.

Không hỗ trợ transfer ownership trong v1.

Muốn kết thúc trip, OWNER có thể xóa toàn bộ trip.

---

# 11. MEMBER permissions

MEMBER được:

- xem trip;
- xem danh sách thành viên;
- tự leave trip;
- dùng Expense Tracking;
- dùng Plan theo `planMode`;
- comment vào place;
- xóa comment do chính mình tạo.

MEMBER không được:

- sửa metadata cấp trip;
- delete trip;
- invite member;
- remove member khác;
- đổi `planMode`.

---

# 12. Plan authorization

Plan gồm:

```text
Place
Comment
Itinerary
ItineraryItem
Yjs realtime state
Route optimization preview
```

Plan chịu ảnh hưởng của:

```text
Trip.planMode = VIEW | EDIT
```

`planMode` mặc định:

```text
EDIT
```

Chỉ OWNER được đổi mode.

---

## 12.1 `VIEW`

Mục đích: khóa collaborative editing với MEMBER mà vẫn cho phép mọi người xem và comment.

### OWNER

OWNER vẫn có:

```text
read + write
```

OWNER có thể:
- thêm/sửa/xóa place;
- sửa itinerary;
- ghi Yjs;
- comment;
- route optimization preview.

### MEMBER

MEMBER có:

```text
read only
```

đối với itinerary/place/Yjs.

MEMBER vẫn được:
- xem Plan;
- xem place;
- xem itinerary;
- comment;
- xóa comment của chính mình;
- chạy route optimization preview.

MEMBER không được:
- thêm/sửa/xóa place;
- chỉnh itinerary;
- kéo-thả itinerary item;
- ghi Yjs;
- apply route optimization result.

---

## 12.2 `EDIT`

### OWNER

```text
read + write
```

### MEMBER

```text
read + write
```

MEMBER được:
- thêm/sửa/xóa place;
- chỉnh itinerary;
- kéo-thả item;
- ghi Yjs;
- apply route optimization result;
- comment.

---

# 13. Plan permission matrix

| Action | OWNER | MEMBER + VIEW | MEMBER + EDIT |
|---|---:|---:|---:|
| Xem Plan | ✅ | ✅ | ✅ |
| Sửa trip metadata | ✅ | ❌ | ❌ |
| Xóa trip | ✅ | ❌ | ❌ |
| Đổi `planMode` | ✅ | ❌ | ❌ |
| Xem place | ✅ | ✅ | ✅ |
| Thêm place | ✅ | ❌ | ✅ |
| Sửa place | ✅ | ❌ | ✅ |
| Xóa place | ✅ | ❌ | ✅ |
| Xem itinerary | ✅ | ✅ | ✅ |
| Ghi itinerary qua Yjs | ✅ | ❌ | ✅ |
| Comment | ✅ | ✅ | ✅ |
| Xóa comment của mình | ✅ | ✅ | ✅ |
| Xóa comment người khác | ❌ | ❌ | ❌ |
| Route optimization preview | ✅ | ✅ | ✅ |
| Apply route optimization | ✅ | ❌ | ✅ |

---

# 14. Realtime authorization

Yjs là authoritative write state của Plan.

Liveblocks permission phải được derive từ:

```text
TripMember.role
+
Trip.planMode
```

Mapping:

```text
OWNER
→ realtime read + write

MEMBER + EDIT
→ realtime read + write

MEMBER + VIEW
→ realtime read only
```

Client không được tự chọn quyền khi gọi realtime-auth.

Server phải tự query database và cấp quyền tương ứng.

Khi OWNER đổi:

```text
EDIT → VIEW
```

MEMBER phải mất quyền ghi realtime.

Cách refresh/re-auth connection cụ thể được định nghĩa trong:

```text
docs/07-realtime-sync.md
```

---

# 15. Comment authorization

Comment trong v1 là resource không có edit.

Cho phép:

```text
CREATE
DELETE own comment
```

Không có:

```text
UPDATE comment
```

Rule:

```text
Comment.userId == currentUser.id
```

mới được delete.

OWNER không override quyền này.

`planMode` không ảnh hưởng comment.

---

# 16. Expense Tracking authorization

Expense Tracking là permission domain riêng.

Nó **không kiểm tra `Trip.planMode`**.

Mọi OWNER/MEMBER còn thuộc trip đều được:

- xem expense;
- tạo expense;
- xem settlement.

Quyền update/delete dựa trên:

```text
Expense.createdBy
```

Không dựa trên:

```text
Expense.paidBy
TripMember.role == OWNER
```

Rule:

```text
Expense.createdBy == currentUser.id
|| (TripMember(tripId, currentUser.id).role == OWNER
    && TripMember(tripId, Expense.createdBy) không tồn tại)
```

mới được update/delete.

OWNER chỉ xử lý được khoản chi **mồ côi**: người tạo đã rời hoặc bị xóa (Đợt H, plan 37 H-D4). Khoản chi của member còn trong trip vẫn chỉ người tạo sửa/xóa; người tạo vào lại trip thì lại chỉ người tạo. `createdBy` không bao giờ đổi. Membership của người tạo được đọc `FOR SHARE` trong cùng transaction, sau khóa User `FOR SHARE` → Trip `FOR UPDATE` → TripMember của actor.

Khi sửa, chỉ người trả/người chia **được thêm mới** phải là member hiện tại (H-D5); người đã rời có sẵn trong khoản chi được giữ nguyên. Người đã rời hiện là `"{name} (left)"` (H-D3).

## 16.1 Settle-up: đánh dấu đã trả (FEAT-01 S4, S5, S8)

Tick (tạo `SettlementPayment`) và bỏ tick (xóa) một giao dịch gợi ý:

```text
User.status == ACTIVE
TripMember(tripId, currentUser.id) tồn tại
currentUser.id == fromUserId || currentUser.id == toUserId
```

- Chỉ người trả hoặc người nhận của giao dịch đó; member khác (kể cả OWNER) chỉ xem. Vi phạm → `403 FORBIDDEN` ("Only the payer or the receiver can mark this transfer.").
- Không kiểm tra `planMode`.
- Bên kia của giao dịch có thể đã rời trip hoặc `DELETED`/`BANNED`; bên còn lại vẫn tick/bỏ tick được nếu là member hiện tại và `ACTIVE`. Payment lịch sử của người đã rời vẫn giữ.
- Tạo payment: trong cùng transaction (khóa User `FOR SHARE` rồi Trip `FOR UPDATE`, cùng thứ tự với ghi Expense) server tính lại danh sách gợi ý; `(fromUserId, toUserId, amount)` không khớp chính xác một dòng hiện tại → `409 SETTLEMENT_CHANGED`.
- Bỏ tick: payment không thuộc Trip → `404 SETTLEMENT_PAYMENT_NOT_FOUND` (kiểm tra membership trước, nên non-member nhận `403` mà không biết payment có tồn tại hay không).
- Payment không có sửa; không được publish hoặc clone.

---

# 17. Expense permission matrix

| Action | OWNER | MEMBER |
|---|---:|---:|
| Xem expenses | ✅ | ✅ |
| Tạo expense | ✅ | ✅ |
| Xem settlement | ✅ | ✅ |
| Sửa expense của mình | ✅ | ✅ |
| Xóa expense của mình | ✅ | ✅ |
| Sửa expense người khác (người tạo còn trong trip) | ❌ | ❌ |
| Xóa expense người khác (người tạo còn trong trip) | ❌ | ❌ |
| Sửa expense mồ côi (người tạo đã rời/bị xóa) | ✅ | ❌ |
| Xóa expense mồ côi (người tạo đã rời/bị xóa) | ✅ | ❌ |
| Tick/bỏ tick giao dịch mà mình là payer hoặc payee (member hiện tại, `ACTIVE`) | ✅ | ✅ |
| Tick/bỏ tick giao dịch của hai người khác | ❌ | ❌ |

---

# 18. Membership authorization

## Invite

Chỉ OWNER được issue generic signed invite.

```text
OWNER → ✅
MEMBER → ❌
```

Invite token:
- gắn với trip;
- có expiry;
- có thể dùng bởi nhiều authenticated user trong thời gian còn hiệu lực;
- không có per-token revoke trong v1.

User accept invite phải:
- authenticated;
- `User.status = ACTIVE`;
- chưa là member của trip.

---

## Remove member

Chỉ OWNER được remove MEMBER.

```text
OWNER → remove MEMBER ✅
MEMBER → remove user ❌
```

OWNER không được dùng remove-member route để tự remove chính mình.

Sau khi `TripMember` bị xóa, user mất quyền trip ở request tiếp theo.

Không cần revoke JWT.

---

## Leave trip

MEMBER:

```text
leave ✅
```

OWNER:

```text
leave ❌
```

vì v1 chưa hỗ trợ transfer ownership.

Member leave chỉ xóa `TripMember`.

Dữ liệu lịch sử user đã tạo trong trip vẫn tồn tại.

Notification/activity khi member leave không nằm trong v1.

---

# 19. Route optimization permission

> **Đã bỏ (2026-10-25):** route optimization (M10) không còn trong lộ trình — quyết định của user, thay bằng AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Phần dưới giữ làm lịch sử thiết kế; không triển khai.

Route optimization hiện là stretch feature và chỉ tạo **preview**.

Preview không mutate Plan.

Do đó:

```text
OWNER → preview ✅
MEMBER + VIEW → preview ✅
MEMBER + EDIT → preview ✅
```

Apply result không có REST write route riêng.

Client apply bằng Yjs.

Do đó apply tuân theo realtime write permission:

```text
OWNER → ✅
MEMBER + EDIT → ✅
MEMBER + VIEW → ❌
```

---

# 20. Community authorization

Community dùng public artifact tách khỏi private Trip:

```text
Private Trip
    ↓ OWNER publish
PublicPlan snapshot
    ↓ public read / authenticated clone
New private Trip
```

## Publish và unpublish

- Chỉ OWNER của Trip nguồn với account `ACTIVE` được publish/republish, đọc management state và unpublish.
- MEMBER không được publish hoặc mutate publication.
- Non-owner không được mutate `PublicPlan` của tác giả khác.
- Republish giữ `PublicPlan.id`; unpublish đặt `status = UNPUBLISHED` và giữ snapshot. OWNER vẫn đọc được publication ẩn qua Trip-management route khi Trip nguồn còn tồn tại.

## Explore và public read

- Danh sách/chi tiết `PUBLISHED` PublicPlan được đọc công khai, không yêu cầu Trip membership.
- `UNPUBLISHED` plan không xuất hiện trong Explore. Public detail và clone của plan ẩn trả cùng `404 PUBLIC_PLAN_NOT_FOUND` như plan không tồn tại; không tiết lộ trạng thái ẩn.
- Public read chỉ truy cập public-safe snapshot; không cấp quyền vào Trip nguồn, Expense, member list, private Comment hoặc Liveblocks room.
- Anonymous public reader không được mutate hoặc clone cho tới khi đăng nhập.
- Wave G (plan 36 G2): `/`, `/login`, `/register` và `/plans/[publicPlanId]` là trang tĩnh trên CDN; HTML của chúng là thứ khách chưa đăng nhập thấy và không bao giờ chứa dữ liệu của người xem. Trình duyệt biết ai đang xem qua `GET /api/auth/session` và cookie gợi ý `ts_signed_in=1` (không httpOnly, không chứa bí mật, `SameSite=Lax`, hết hạn như phiên): cookie chỉ chọn nút hiển thị, mọi thao tác vẫn kiểm quyền ở server. Trang plan công khai được làm mới ngay sau khi commit publish/republish, unpublish, xóa Trip nguồn, hoặc sửa/xóa ảnh công khai (`revalidatePublicPlanPage`), và tối đa sau 1 giờ. `softDeleteUser`/`banUser` chưa có route gọi; khi thêm route cho chúng phải gọi làm mới các trang plan của tác giả.

## Like, lượt xem và bình luận (Đợt B, `docs/plans/31`)

- Like, bỏ like, đăng và xóa bình luận yêu cầu authenticated `ACTIVE` user và same-origin; `DELETED`/`BANNED` nhận `403 ACCOUNT_DISABLED`. Tác giả plan được like plan của mình.
- Chỉ plan `PUBLISHED` nhận like, lượt xem, bình luận; plan ẩn hoặc không tồn tại trả `404 PUBLIC_PLAN_NOT_FOUND` như mọi route public.
- Đọc bình luận và số đếm là public. Tên tác giả bình luận là công khai; không lộ userId, email, ảnh. Tài khoản `DELETED` hiện "Deleted user", tài khoản `BANNED` bị ẩn bình luận khi đọc (like vẫn tính).
- Xóa bình luận: tác giả bình luận hoặc **tác giả plan** (xóa mềm). Không có sửa, trả lời hay báo cáo.
- `POST …/views` public, luôn `204`; không đếm tác giả, bot hoặc vượt giới hạn.
- `likedByMe`, `isMine`, `canDelete` chỉ cho chính người xem; không có API liệt kê ai đã like.

## Clone

- Clone yêu cầu authenticated `ACTIVE` user.
- Source PublicPlan phải đang `PUBLISHED`; không cần membership trong Trip nguồn.
- Cloner trở thành OWNER duy nhất của Trip mới khi tạo.
- Các permission của Trip clone được tính độc lập theo `TripMember.role` và `Trip.planMode` mới.
- Attribution trên Trip clone chỉ là hiển thị: khi nguồn còn `PUBLISHED` có link, khi nguồn ẩn chỉ còn tên snapshot; các lineage field không cấp quyền vào nguồn.

| Action | Access rule |
|---|---|
| Explore/read `PUBLISHED` PublicPlan | Public; không cần session hoặc Trip membership |
| Read publication management state, kể cả `UNPUBLISHED` | Authenticated `ACTIVE` OWNER của Trip nguồn |
| Publish/republish/unpublish source Trip | Authenticated `ACTIVE` OWNER của Trip nguồn |
| Clone `PUBLISHED` PublicPlan | Authenticated `ACTIVE` user |
| Like/unlike `PUBLISHED` PublicPlan | Authenticated `ACTIVE` user |
| Read comments, counts | Public |
| Post comment on `PUBLISHED` PublicPlan | Authenticated `ACTIVE` user |
| Delete (soft) a comment | Authenticated `ACTIVE` comment author or plan author |
| Access source private Trip | Private Trip permission hiện có; public read không cấp thêm quyền |

Khi Trip nguồn bị hard delete, cùng transaction phải unpublish publication và null `sourceTripId`. Khi author chuyển sang `DELETED` hoặc `BANNED`, account-lifecycle operation phải unpublish mọi publication của author. Các clone đã tạo trước đó giữ nguyên.

## Trợ lý AI (Wave C)

`POST /api/v1/assistant/chat` chỉ cần user `ACTIVE` (same-origin); khách thấy nút "Ask TripShare" nhưng được đưa tới đăng nhập. Không có `tripId` thì không đọc dữ liệu riêng nào. Có `tripId`: người dùng phải là thành viên (OWNER hoặc MEMBER, kể cả plan View-only), không thì `403 FORBIDDEN`/`404 TRIP_NOT_FOUND` **trước** hạn mức và trước khi gọi AI. Chỉ đọc tên/điểm đến/ngày/địa điểm/lịch/ghi chú; không bao giờ chi phí, thành viên, bình luận, email. Ghi chú Trip là dữ liệu, không phải chỉ dẫn (system prompt nói rõ). AI không có công cụ: không ghi gì. "Add to {Trip}" trên thẻ địa điểm gọi route có sẵn `POST /api/v1/trips/:tripId/places` với quyền sửa Plan hiện có (`canWritePlan`); View-only thì nút bị ẩn. Lượt hỏi đáp trọn vẹn được lưu trong `AssistantConversation`, chỉ người hỏi đọc và xóa được (plan 41 L24; id của người khác trả `404`); xóa tài khoản thì xóa hết. Log chỉ có metadata (số tin, thời gian, số địa điểm), không có nội dung.

## Ảnh của Trip (Đợt D)

Mọi thành viên ACTIVE tải và đọc được ảnh (plan 41 L21). MEMBER sửa chú thích, xóa và đổi chia sẻ ảnh của mình; OWNER làm được với mọi ảnh và là người duy nhất đổi thứ tự. **Bật** chia sẻ lên Explore chỉ người tải được làm; **tắt** thì người tải hoặc OWNER. Ảnh MEMBER tải mặc định không chia sẻ. Admin gỡ ảnh khỏi Explore là vĩnh viễn, ảnh vẫn còn trong Trip riêng tư. Người không phải thành viên nhận `403`, Trip không tồn tại `404`. Ảnh nằm trong store Vercel Blob **public** với đường dẫn có hậu tố ngẫu nhiên (không đoán được): ai có URL thì mở được, kể cả ảnh của Trip riêng tư; URL chỉ trả cho thành viên Trip và, sau publish, cho mọi người. Mọi ảnh của Trip công khai ở lần publish/republish kế tiếp (ảnh thêm hoặc đổi thứ tự sau đó giữ riêng tư; xóa ảnh có hiệu lực ngay). DTO công khai chỉ có `url`, kích thước và chú thích: không id người tải, không `storageKey`. Trình duyệt thu nhỏ và mã hóa lại ảnh (EXIF/GPS bị bỏ); server từ chối file còn EXIF/XMP. `BANNED`/`DELETED` đã unpublish mọi plan của user nên ảnh tự ẩn khỏi trang công khai; file vẫn còn trên Blob cho tới khi Trip bị xóa. Log chỉ có metadata, không URL hay chú thích. Chưa có kiểm duyệt tự động hay nút báo cáo: ảnh vi phạm được gỡ thủ công (runbook phát hành).


## Bản nháp AI (AI-01)

`POST /api/v1/plan-drafts` chỉ cần user `ACTIVE` (same-origin), không đọc Trip, Place, Expense hay dữ liệu tài khoản nào. Tính năng chỉ bật khi có `AI_API_KEY` và cấu hình `AI_*` hợp lệ; không thì không có lối vào, `/trips/new/draft` trả 404. `POST /api/v1/plan-drafts/trips` cũng chỉ cần user `ACTIVE` (same-origin): user trở thành OWNER duy nhất của Trip mới, Trip không có attribution và không liên kết với bản nháp. Dữ liệu đi ra bên thứ ba:

- **Nhà cung cấp AI** (mặc định Google Gemini, `gemini-3.5-flash-lite`, qua endpoint OpenAI-compatible, đổi bằng `AI_PROVIDER`/`AI_BASE_URL`/`AI_MODEL`): system prompt cố định (luật + một ví dụ Đà Lạt) và yêu cầu đã kiểm tra dưới dạng JSON: `destination`, `days`, `interests`, `pace`, `budget`, `group`, `note` (nếu có). Không gửi user id, email, tên, IP hay dữ liệu Trip riêng tư nào. Hiện chỉ dùng free tier (D12): Google dùng nội dung gửi lên và câu trả lời để cải thiện sản phẩm, nên form hiện nguyên văn câu D9 ngay dưới ô ghi chú: "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note."
- **LocationIQ** (Wave E, `LOCATIONIQ_API_KEY`, máy chủ `eu1`): cùng dữ liệu như Photon dưới đây (tên điểm đến, `searchQuery` của từng điểm, tâm điểm đến làm viewbox), kèm key của app; không có dữ liệu user. Wave F: thêm tên gốc (`name`) của điểm khi `searchQuery` trượt, và chữ người dùng đang gõ ở ô điểm đến khi Photon không trả lời (`/v1/autocomplete`); log `geocode` và `destination_suggest` vẫn không có query hay key. Câu trả lời được cache 1 ngày (gói free cho phép tối đa 48 h). Cũng dùng cho thẻ địa điểm của trợ lý (chỉ tên địa điểm AI nhắc tới). Log `geocode` chỉ có nguồn, lý do dự phòng và thời gian; không bao giờ có query hay key.
- **Photon** (`GEOCODING_BASE_URL`, mặc định `photon.komoot.io`; Wave E: dự phòng của LocationIQ): tên điểm đến, rồi `searchQuery`/`name` của từng điểm AI đề xuất, kèm tọa độ tâm điểm đến làm bias; tuần tự, cách nhau ≥ 500 ms. Như place search: header `User-Agent: TripShare/0.1 (+APP_URL)`, không có dữ liệu user.

Trình duyệt không gọi nhà cung cấp AI hay Photon. Log chỉ có model, `usage` (token vào/ra), thời gian, số lần gọi và số điểm bị bỏ; không bao giờ có `destination`, `note`, prompt hay output. Bản nháp không được lưu ở server (client giữ trong state và `sessionStorage`).

---

# 21. Error codes liên quan auth/permission

| Code | HTTP | Khi nào |
|---|---:|---|
| `AUTH_REQUIRED` | 401 | không có session/JWT hợp lệ |
| `ACCOUNT_DISABLED` | 403 | User không còn `ACTIVE` |
| `EMAIL_NOT_VERIFIED` | 403 | email/password account chưa verify |
| `FORBIDDEN` | 403 | không có quyền thực hiện action |
| `NOT_TRIP_MEMBER` | 403 | user không thuộc trip |
| `OWNER_ONLY` | 403 | action chỉ OWNER được làm |
| `PLAN_READ_ONLY` | 403 | MEMBER cố ghi Plan khi `planMode = VIEW` |
| `NOT_RESOURCE_OWNER` | 403 | cố sửa/xóa expense/comment không thuộc ownership của mình |
| `SETTLEMENT_CHANGED` | 409 | tick một giao dịch không còn khớp danh sách gợi ý hiện tại (FEAT-01) |
| `SETTLEMENT_PAYMENT_NOT_FOUND` | 404 | bỏ tick payment không thuộc Trip (FEAT-01) |
| `OWNER_CANNOT_LEAVE` | 409 | OWNER cố leave trip (code trả 409; doc ghi 403 trước Đợt H) |
| `OUTSTANDING_BALANCE` | 409 | leave/remove khi số dư ≠ 0 mà chưa có `?confirmBalance=1` (Đợt H) |
| `MEMBER_REMOVED` | 403 | người bị OWNER xóa dùng link mời tạo trước lúc bị xóa (Đợt H) |
| `INVALID_INVITE_TOKEN` | 400 | signed invite không hợp lệ |
| `INVITE_EXPIRED` | 400 | invite hết hạn |
| `ALREADY_MEMBER` | 409 | user đã thuộc trip |
| `PUBLICATION_NOT_FOUND` | 404 | Trip nguồn chưa từng có publication ở management route |
| `PUBLIC_PLAN_NOT_FOUND` | 404 | public plan không tồn tại hoặc không còn `PUBLISHED` |
| `INVALID_CURSOR` | 400 | Explore cursor không hợp lệ |
| `ACCOUNT_BANNED` | 403 | dùng trong auth/register flow khi cần phân biệt nội bộ; business API vẫn có thể trả `ACCOUNT_DISABLED` |

Không bắt buộc expose chi tiết `DELETED`/`BANNED` ở protected business API.

---

# 22. Authorization order

Để behavior nhất quán, service nên check theo thứ tự:

```text
1. Authentication
2. User.status == ACTIVE
3. Resource tồn tại
4. Trip membership
5. Role / planMode
6. Resource ownership
7. Business validation
```

Ví dụ update expense:

```text
JWT valid?
   ↓
User ACTIVE?
   ↓
Expense tồn tại?
   ↓
User còn thuộc Trip?
   ↓
expense.createdBy == user.id, hoặc user là OWNER và người tạo không còn là member?
   ↓
validate split
   ↓
người trả/người chia được thêm mới là member hiện tại?
   ↓
update
```

Ví dụ sửa place:

```text
JWT valid?
   ↓
User ACTIVE?
   ↓
Place tồn tại?
   ↓
User thuộc Trip?
   ↓
OWNER?
   ├── yes → allow
   └── no
        ↓
      MEMBER + EDIT?
        ├── yes → allow
        └── no → PLAN_READ_ONLY
```

Public Community list/detail là ngoại lệ không cần bước authentication; query phải bắt đầu bằng điều kiện `PublicPlan.status = PUBLISHED`. Clone và mọi publication-management route vẫn đi qua đầy đủ authentication, ACTIVE check rồi authorization.

## 22.1 Rate limit (M9-B2)

Giới hạn cửa sổ cố định, đếm trong bảng PostgreSQL `RateLimitBucket` (không Redis). Key là `<rule>:<sha256 của subject>`, không lưu IP/email/user id thô. Vượt giới hạn → `429 RATE_LIMITED` kèm header `Retry-After`; đăng nhập mật khẩu trả mã Auth.js `rate_limited`. Bảng đếm lỗi → cho request đi qua và ghi log (fail-open). Giá trị trong `src/shared/http/rate-limit.ts`:

| Route | Subject | Giới hạn |
|---|---|---|
| Đăng nhập mật khẩu (`authorize`) | IP | 30 / 15 phút |
| Đăng nhập mật khẩu (`authorize`) | email | 10 / 15 phút |
| `POST /auth/register` | IP | 5 / giờ |
| `POST /auth/forgot-password`, `POST /auth/resend-verification` | IP | 5 / giờ |
| `POST /auth/reset-password`, `POST /auth/verify-email` | IP | 20 / giờ |
| `GET /trips/:tripId/place-search` | user id | 60 / phút |
| `POST /plan-drafts` | user id | 5 / giờ và 15 / ngày |
| `POST /plan-drafts` | `"global"` (mọi user chung) | 100 / ngày |
| `POST /plan-drafts/trips` | user id | 20 / giờ |
| `POST /assistant/chat` | user id | 15 / giờ và 50 / ngày |
| `POST /assistant/chat` | `"global"` (mọi user chung) | 150 / ngày |
| `POST /trips/:tripId/photos` | user id | 20 / giờ và 40 / ngày |
| `POST /trips/:tripId/photos` | `"global"` (mọi user chung) | 60 / ngày |

Cửa sổ ngày bắt đầu lúc 00:00 UTC. `POST /plan-drafts` đếm trước khi gọi Photon/AI: rule theo user (giờ, ngày) trước, rule `"global"` (`planDraftGlobalDay`) chỉ được đếm khi cả hai rule user qua, nên request bị chặn bởi giới hạn user không làm tốn lượt chung của mọi người (AI-01 V1, M1). Lần gọi lại AI khi JSON lỗi không tính thêm, request lỗi do AI vẫn tính. Thiếu `AI_API_KEY` trả `503` trước khi đếm. `POST /plan-drafts/trips` đếm sau khi xác thực, trước khi đọc body.

IP lấy từ `x-forwarded-for` (phần tử đầu, do host đặt), rồi `x-real-ip`. `RATE_LIMIT_DISABLED=1` chỉ có tác dụng ngoài production (dùng cho E2E và integration).

---

# 23. Security rules cần giữ

1. Không tin `userId`, `createdBy`, `addedBy` từ client nếu field đó đại diện cho actor hiện tại.
2. Password không lưu plaintext.
3. JWT không chứa dynamic trip permission.
4. Mọi protected request kiểm tra `User.status`.
5. Google auto-link chỉ thực hiện với verified email.
6. Verified Google auto-link vào local User chưa verify phải vô hiệu password credential/token cũ.
7. `BANNED` giữ email và OAuth identity để chặn reuse.
8. `DELETED` tombstone email và unlink OAuth Account để giải phóng cả email lẫn provider identity.
9. Email/password account chưa verify không được login.
10. Password reset token phải one-time + expiry.
11. Invite token phải signed + expiry.
12. Realtime permission phải được cấp từ server dựa trên trạng thái DB hiện tại.
13. OWNER không override ownership của Expense/Comment của member còn trong trip; ngoại lệ duy nhất: Expense mồ côi (người tạo không còn là member) do OWNER sửa/xóa (Đợt H, H-D4).
14. PublicPlan read không được suy rộng thành quyền truy cập private Trip nguồn.
15. Publish/clone chỉ lấy public-safe Plan data; không lấy expense/member/private comment.
16. Public read và clone chỉ dùng `PUBLISHED` snapshot; hidden plan trả `404`.
17. Attribution không cấp quyền vào nguồn; author bị disable hoặc Trip nguồn bị xóa không làm mất clone.
18. Raw email-verification/password-reset token không được lưu DB hoặc log; token chỉ được consume đúng type, đúng User, khi còn hạn và chưa dùng.

---

# 24. Những gì cố ý chưa làm trong v1

Không có:

```text
admin dashboard
admin API
system ADMIN role
transfer ownership
global session revocation
password-change revoke-all-sessions
invite revoke từng token
notification/activity system
comment edit
likes / public comments
follow / DM / social graph
algorithmic social feed
```

Các phần trên được hoãn để giữ scope tập trung vào:
- collaborative Plan;
- Expense Tracking;
- debt simplification;
- realtime CRDT;
- Publish, Explore và Clone Community Plans.

---

# 25. Invariants cần giữ xuyên suốt codebase

1. Chỉ `ACTIVE` user được sử dụng protected API.
2. JWT chỉ xác định identity; authorization lấy từ DB.
3. Không có `TripMember` → không có quyền truy cập trip.
4. Chỉ OWNER quản lý trip-level settings/member management.
5. OWNER luôn có write permission với Plan.
6. MEMBER write Plan chỉ khi `planMode = EDIT`.
7. `planMode` không ảnh hưởng Expense Tracking.
8. Comment chỉ creator được delete.
9. Expense chỉ `createdBy` được update/delete.
10. `paidBy` không quyết định ownership của Expense.
10a. SettlementPayment chỉ payer hoặc payee (member hiện tại, `ACTIVE`) được tạo/xóa; không phụ thuộc `planMode`.
11. Remove/leave member có hiệu lực ngay ở request tiếp theo.
12. `BANNED` không thể đăng nhập hoặc đăng ký lại email.
13. `DELETED` không thể đăng nhập account cũ nhưng email và unlinked provider identity được phép tạo/link User mới.
14. Soft delete User không làm mất dữ liệu lịch sử.
15. Chỉ Trip OWNER được publish/unpublish.
16. `PUBLISHED` PublicPlan đọc được không cần Trip membership nhưng không expose private Trip state.
17. Clone yêu cầu `ACTIVE` user và tạo private Trip độc lập do cloner làm OWNER.
18. `UNPUBLISHED` publication chỉ OWNER đọc được qua Trip-management route khi Trip nguồn còn tồn tại.
19. Disable author hoặc hard-delete Trip nguồn phải unpublish trong cùng transaction; existing clones không đổi.
20. Password chỉ lưu Argon2id encoded hash với cost không thấp hơn baseline đã khóa.
21. Verification/reset token chỉ lưu hash và được consume atomically đúng type, đúng User, còn hạn, chưa dùng.
22. Resend chỉ là delivery provider; auth decision vẫn nằm trong `authService`.
23. `BANNED` giữ email và OAuth Account; cả hai identity không được reuse.
