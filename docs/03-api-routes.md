# TripShare — API Routes

Tài liệu này định nghĩa REST API contract cho TripShare v1 dựa trên `docs/01-overview-final.md` và `docs/02-erd-final.md`.

Mục tiêu của tài liệu:

- xác định route, request/response và permission ở mức API contract;
- giữ business logic ngoài Route Handler, triển khai tại service layer;
- không tạo write path thứ hai cho itinerary bên cạnh Yjs/Liveblocks;
- tách rõ **Plan** và **Expense Tracking** vì hai khu vực có permission khác nhau.

> Base path: `/api/v1`

---

## 1. Nguyên tắc chung

### 1.1 Authentication

TripShare dùng NextAuth.js. Các route nghiệp vụ yêu cầu user đã đăng nhập.

```text
Authentication methods
├── Google OAuth
└── Email + Password
```

- Email/password phải verify email trước khi login (`User.emailVerified` có giá trị).
- Google OAuth với verified email trùng một account `ACTIVE` hiện có phải link vào cùng `User`. Nếu local email/password credential chưa được verify, link transaction phải xóa/vô hiệu credential đó và invalidate verification/reset `AuthToken` cũ; muốn dùng password về sau phải qua verified recovery/reset flow.
- Đăng ký bằng email hoặc Google identity đang thuộc account `BANNED` phải bị từ chối. Account `DELETED` đã tombstone email và unlink OAuth `Account`, nên email gốc hoặc provider identity có thể tạo/link một `User` mới.
- Không hỗ trợ đổi email trong v1.
- Forgot password dùng one-time reset token có expiry.
- Đổi password không revoke các JWT session đang tồn tại trong v1.

Mỗi protected API phải kiểm tra trạng thái account hiện tại trước khi xét quyền:

```text
JWT
 ↓
resolve User từ DB
 ↓
User.status == ACTIVE?
 ↓
authorization
```

`DELETED` và `BANNED` không được đăng nhập hoặc gọi protected API, kể cả khi JWT chưa hết hạn. Server trả `403` với cùng một error cho cả hai trạng thái; không expose trạng thái cụ thể cho client:

```json
{
  "error": {
    "code": "ACCOUNT_DISABLED",
    "message": "This account is not active."
  }
}
```

JWT chỉ xác định identity. Role trong trip, `planMode` và ownership phải lấy từ trạng thái hiện tại trong DB khi authorization. v1 không có system role `ADMIN`, admin dashboard hay admin API; ban/xóa account là thao tác vận hành trực tiếp trong DB và phải tuân theo quy tắc status/email nêu trên.

`createdBy`, `addedBy`, `userId` của comment và các field ownership tương tự phải lấy từ authenticated session khi chúng biểu diễn **người thực hiện action**; client không được tự gán các field này.

#### Custom email/password auth routes

Auth.js quản lý provider endpoints, credentials sign-in, Google callback, session và sign-out. Business routes dùng error envelope chung:

| Endpoint                                | Request                              | Success                 | Contract chính                                                                                                 |
| --------------------------------------- | ------------------------------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/auth/register`            | `{name,email,password,callbackUrl?}` | `201 {message}`         | normalize email; server-allowlist callback; create User + verification AuthToken atomically; Resend sau commit |
| `POST /api/v1/auth/verify-email`        | `{token}`                            | `200 {message}`         | one-time, correct type/User, unexpired, ACTIVE                                                                 |
| `POST /api/v1/auth/resend-verification` | `{email,callbackUrl?}`               | `202 {message}` generic | server-allowlist callback; không leak account existence; replacement token + DB cooldown                       |
| `POST /api/v1/auth/forgot-password`     | `{email}`                            | `202 {message}` generic | chỉ issue cho phù hợp nhưng response không leak existence/status                                               |
| `POST /api/v1/auth/reset-password`      | `{token,password}`                   | `200 {message}`         | atomic password update + one-time token consume; không revoke JWT hiện có                                      |

Raw verification/reset token không được trả từ production API hoặc log. Delivery failure xảy ra sau DB commit phải có resend/retry recovery path. DB cooldown đủ cho M1 local/test; edge/provider abuse protection là production gate và không yêu cầu Redis/worker/queue.

#### Email/password validation matrix (M1 locked contract)

All five custom auth endpoints accept `application/json` only. The UTF-8 request body is limited to 16 KiB. An invalid JSON document returns `400 INVALID_JSON`; a body over the limit returns `413 REQUEST_TOO_LARGE`; missing fields, invalid values, and unknown fields return `400 VALIDATION_ERROR`. Request objects are strict and arrays/null are not accepted in place of an object.

| Field         | Accepted input                                                   | Canonical/storage behavior                                                                                                  |
| ------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `name`        | string, 1–80 characters after trimming                           | store the trimmed value; required for local registration                                                                    |
| `email`       | syntactically valid email, maximum 254 characters after trimming | trim and lowercase only; do not remove dots, rewrite domains, or strip `+suffix`                                            |
| `password`    | string, 12–128 characters                                        | preserve the exact value; do not trim or Unicode-normalize it                                                               |
| `token`       | exactly 43 base64url characters (raw 32-byte token)              | hash with SHA-256 before lookup; never persist or log the raw value                                                         |
| `callbackUrl` | optional string, maximum 2048 characters                         | never trusted from the client; server retains only an allowlisted relative/internal destination and otherwise uses `/trips` |

Locked timing defaults:

- email verification token TTL: 24 hours;
- password reset token TTL: 30 minutes;
- resend-verification and forgot-password issuance cooldown: 60 seconds per User and token type;
- JWT session max age: 7 days.

Endpoint behavior that must remain enumeration-safe and race-safe:

| Endpoint/case                                                                                     | Locked behavior                                                                                                                       |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| concurrent register for the same canonical email                                                  | the database unique constraint selects one winner; every loser receives `409 EMAIL_UNAVAILABLE`                                       |
| register using any currently occupied ACTIVE/BANNED email, including an unverified ACTIVE account | `409 EMAIL_UNAVAILABLE`; do not disclose status or verification state                                                                 |
| resend for absent, verified, disabled, ineligible, or cooling-down account                        | `202` with the same generic message; do not create/send a token                                                                       |
| resend for eligible ACTIVE, unverified email/password account                                     | replace unused verification tokens and send the newest token; still use the generic `202` response                                    |
| forgot for absent, disabled, Google-only, or cooling-down account                                 | `202` with the same generic message; do not create/send a token                                                                       |
| forgot for ACTIVE account with a password hash                                                    | issue/send a reset token even when email is not yet verified; the later reset changes only the password and does not verify the email |
| invalid, expired, used, wrong-type, or disabled-User verification/reset token                     | `400 INVALID_AUTH_TOKEN`; do not disclose which condition failed                                                                      |
| successful reset for an unverified User                                                           | update the password but leave `emailVerified` null, so credentials login remains blocked pending verification                         |

Verification and reset consume use a conditional write inside the same transaction as the User mutation. A token has at most one successful consumer. Replacement issuance serializes on the User row, invalidates older unused tokens of the same type, then creates one newest token. Auth.js provider routes retain Auth.js response/error conventions; the custom envelope above does not wrap them.

### 1.2 Success response

Không dùng success envelope `{"data": ...}`.

Route trả trực tiếp resource hoặc result:

```json
{
  "id": "trip_123",
  "name": "Da Nang 2026"
}
```

Create thành công dùng `201 Created`.

Delete thành công dùng `204 No Content`.

### 1.3 Error response

Mọi error dùng cùng một shape:

```json
{
  "error": {
    "code": "TRIP_NOT_FOUND",
    "message": "Trip not found."
  }
}
```

Các nhóm HTTP status chính:

| Status | Ý nghĩa                                            |
| ------ | -------------------------------------------------- |
| `400`  | request không hợp lệ về format/semantics cơ bản    |
| `401`  | chưa authenticated                                 |
| `403`  | authenticated nhưng action không được phép         |
| `404`  | resource không tồn tại                             |
| `409`  | xung đột trạng thái hiện tại                       |
| `422`  | validation nghiệp vụ thất bại                      |
| `429`  | vượt rate limit (`RATE_LIMITED`, có `Retry-After`) |
| `503`  | dịch vụ bên ngoài tạm thời không khả dụng          |

Chi tiết permission/error matrix sẽ được khóa đầy đủ trong `docs/04-auth-permissions.md`.

### 1.4 Calendar date, date/time và money

- `Trip.startDate`, `Trip.endDate` và `Itinerary.date` là calendar date, truyền đúng `YYYY-MM-DD` và lưu PostgreSQL `DATE`; không serialize thành `T00:00:00.000Z` hoặc đổi theo browser timezone.
- Các timestamp thật như `createdAt`, `updatedAt`, `joinedAt`, `expiresAt` dùng ISO 8601 datetime. `PublicPlan.snapshot.days[].items[].startTime` là local wall-clock time `HH:mm`, không phải datetime.
- Money dùng decimal string trong JSON để tránh sai số floating-point, ví dụ `"125000.00"`.
- Mỗi trip chỉ có một `currency`; mặc định `VND`.

#### Trip and invitation validation matrix (M2 locked contract)

M2 JSON mutation routes use the same strict-object, `application/json`, UTF-8 and 16 KiB body rules as the custom M1 routes. Unknown fields, an empty Trip PATCH, malformed calendar dates and invalid values return `400 VALIDATION_ERROR`. Cookie-authenticated custom mutations require the request `Origin` to exactly match configured `APP_URL`; missing or cross-origin requests return `403 INVALID_ORIGIN` before mutation.

| Field                  | Accepted input                                                         | Canonical/storage behavior                                                                               |
| ---------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `name`                 | non-empty string after trim                                            | store trimmed; total request body remains bounded by 16 KiB                                              |
| `destination`          | non-empty human-readable string after trim                             | store trimmed; it is not a `Place` or media field                                                        |
| `description`          | omitted, string, or explicit `null`                                    | omission preserves on PATCH; `null` clears; string is trimmed                                            |
| `startDate`, `endDate` | real Gregorian calendar date in exact `YYYY-MM-DD` form                | PostgreSQL `DATE`; response returns the same calendar representation; start must be on/before end        |
| `currency`             | uppercase three-letter code accepted by the runtime currency formatter | uppercase storage; omitted create value defaults to `VND`                                                |
| `mode`                 | exactly `VIEW` or `EDIT`                                               | accepted only by the dedicated plan-mode endpoint                                                        |
| invite `token`         | non-empty signed M2 invite string                                      | verify version, `trip-invite` purpose, HMAC signature and expiration; never persist as an invitation row |

Create Trip never accepts `createdBy`, `role` or `planMode`. Trip PATCH never accepts ownership fields or `planMode`.

---

## 2. Permission model tổng quát

TripShare có hai role:

```text
OWNER
MEMBER
```

và Plan có:

```text
planMode = VIEW | EDIT
```

`planMode` mặc định là `EDIT`.

### 2.1 Plan

`planMode` **chỉ áp dụng cho Plan**.

| Action                     | OWNER | MEMBER + VIEW | MEMBER + EDIT |
| -------------------------- | ----: | ------------: | ------------: |
| Xem Plan                   |    ✅ |            ✅ |            ✅ |
| Đổi `planMode`             |    ✅ |            ❌ |            ❌ |
| Sửa itinerary/place        |    ✅ |            ❌ |            ✅ |
| Thêm comment               |    ✅ |            ✅ |            ✅ |
| Xóa comment của chính mình |    ✅ |            ✅ |            ✅ |
| Xóa comment của người khác |    ❌ |            ❌ |            ❌ |
| Route optimization preview |    ✅ |            ✅ |            ✅ |

OWNER luôn có quyền chỉnh sửa Plan kể cả khi `planMode = VIEW`.

### 2.2 Expense Tracking

Expense Tracking **không kiểm tra `planMode`**.

| Action                                     | OWNER | MEMBER |
| ------------------------------------------ | ----: | -----: |
| Xem expense/settlement                     |    ✅ |     ✅ |
| Tạo expense                                |    ✅ |     ✅ |
| Sửa expense do chính mình tạo              |    ✅ |     ✅ |
| Xóa expense do chính mình tạo              |    ✅ |     ✅ |
| Sửa/xóa expense của người khác             |    ❌ |     ❌ |
| Tick/bỏ tick giao dịch mình là payer/payee |    ✅ |     ✅ |
| Tick/bỏ tick giao dịch của người khác      |    ❌ |     ❌ |

Quyền sửa/xóa dựa trên `Expense.createdBy`, **không dựa trên `paidBy` và không có owner override ở v1**.

Tick/bỏ tick settlement payment chỉ dành cho `fromUserId` hoặc `toUserId` của giao dịch, là member hiện tại và `ACTIVE`; OWNER không override.

---

# 3. Trips

## `GET /api/v1/trips`

Lấy danh sách trip mà user hiện tại là thành viên.

**Permission:** authenticated user.

**Response `200`:**

```json
[
  {
    "id": "trip_123",
    "name": "Da Nang 2026",
    "description": "Summer trip",
    "destination": "Da Nang",
    "startDate": "2026-06-10",
    "endDate": "2026-06-13",
    "currency": "VND",
    "planMode": "EDIT",
    "coverKey": "tropical-beach",
    "role": "OWNER",
    "createdAt": "2026-05-01T10:00:00.000Z",
    "updatedAt": "2026-05-01T10:00:00.000Z"
  }
]
```

---

## `POST /api/v1/trips`

Tạo trip mới.

Service phải thực hiện trong cùng transaction:

1. tạo `Trip`;
2. tạo `TripMember` cho current user với `role = OWNER`;
3. khởi tạo `YjsDocument` rỗng cho trip.

`planMode` luôn khởi tạo là `EDIT`.

**Permission:** authenticated user.

**Request:**

```json
{
  "name": "Da Nang 2026",
  "description": "Summer trip",
  "destination": "Da Nang",
  "startDate": "2026-06-10",
  "endDate": "2026-06-13",
  "currency": "VND"
}
```

`currency` có thể bỏ qua; server dùng `VND`.

Client không gửi `createdBy`, `role` hoặc `planMode`.

**Validation:**

- `name` bắt buộc;
- `destination` bắt buộc và phải là non-empty human-readable string;
- `startDate <= endDate`;
- `currency` là một mã tiền tệ hợp lệ mà hệ thống hỗ trợ.

**Response:** `201 Created`.

---

## `GET /api/v1/trips/:tripId`

Lấy thông tin trip và role của current user.

**Permission:** member của trip.

**Response `200`:**

```json
{
  "id": "trip_123",
  "name": "Da Nang 2026",
  "description": "Summer trip",
  "destination": "Da Nang",
  "startDate": "2026-06-10",
  "endDate": "2026-06-13",
  "currency": "VND",
  "planMode": "VIEW",
  "coverKey": null,
  "currentUserRole": "MEMBER",
  "createdBy": "user_owner",
  "attribution": {
    "publicPlanId": "plan_123",
    "authorName": "An Nguyen",
    "publicLinkAvailable": false
  },
  "createdAt": "2026-05-01T10:00:00.000Z",
  "updatedAt": "2026-05-02T08:00:00.000Z"
}
```

`attribution` là `null` với Trip được tạo trực tiếp. Với Trip clone, server luôn trả tên snapshot; `publicLinkAvailable` được tính từ trạng thái hiện tại của source PublicPlan và chỉ là `true` khi source còn `PUBLISHED`. Response không expose `sourceAuthorId`.

`coverKey` (M9-F5) là key ảnh bìa trong catalog hoặc `null` (marble). Mọi Trip DTO (`GET /trips`, `GET /trips/:tripId`, response của `POST`/`PATCH /trips/:tripId` và `PUT /trips/:tripId/cover`) có trường này. Server trả nguyên giá trị đã lưu; key không còn trong catalog được UI coi như `null`.

---

## `PATCH /api/v1/trips/:tripId`

Sửa metadata cấp trip: `name`, `description`, `destination`, `startDate`, `endDate`, `currency`.

**Permission:** OWNER.

`planMode` và `coverKey` không cập nhật qua route này; dùng route riêng bên dưới.

**Request:** gửi các field cần thay đổi.

```json
{
  "name": "Da Nang & Hoi An 2026",
  "destination": "Da Nang & Hoi An",
  "endDate": "2026-06-14"
}
```

Nếu gửi `destination`, giá trị sau trim phải non-empty. Date và currency validation dùng cùng invariant như create.

Đổi `currency` bị chặn khi Trip đã có `Expense` **hoặc** `SettlementPayment` → `409 TRIP_CURRENCY_LOCKED` (FEAT-01 S7). Đổi được thì ngân sách bị xóa, vì đó là số tiền theo tiền tệ cũ.

**Đổi ngày** chờ Liveblocks nên mất vài giây. Dời, kéo dài hoặc rút ngắn là một bước. Vừa dời vừa đổi số ngày chạy hai bước, mỗi bước một transaction (plan 41 L-D26); nếu bước hai lỗi thì gửi lại cùng request sẽ làm nốt. Ngày bị bỏ còn điểm dừng hay ghi chú → `409 DATE_SHRINK_CONFLICT`; lịch đang đồng bộ → `503 DATE_CHANGE_SYNC_PENDING`.

**Response:** `200`.

---

## `PUT /api/v1/trips/:tripId/cover`

Chọn hoặc bỏ ảnh bìa tuyển sẵn của Trip (M9-F5, `docs/plans/26-m9-trip-covers-plan.md` §3.3).

**Permission:** User `ACTIVE`, OWNER của Trip. **Không phụ thuộc `planMode`.** Mutation phải qua same-origin check (`403 INVALID_ORIGIN`).

**Request:** strict object, `coverKey` bắt buộc.

```json
{
  "coverKey": "tropical-beach"
}
```

`coverKey` là một key trong `src/shared/covers/catalog.ts` hoặc `null` (bỏ ảnh, quay về marble). Thiếu field, field lạ, chuỗi rỗng, sai hoa/thường hoặc key không có trong catalog → `400 VALIDATION_ERROR`.

**Errors:** chưa đăng nhập `401 AUTH_REQUIRED`; user không `ACTIVE` `403 ACCOUNT_DISABLED`; MEMBER hoặc không phải member `403 FORBIDDEN`; Trip không tồn tại `404 TRIP_NOT_FOUND`.

**Response `200`:** Trip DTO như `GET /api/v1/trips/:tripId` (có `coverKey`, `currentUserRole = OWNER`, `attribution`).

Route chỉ đổi `Trip.coverKey`. `PublicPlan.coverKey` chỉ đổi khi OWNER publish/republish (mục 11).

---

## `PATCH /api/v1/trips/:tripId/plan-mode`

Đổi mode của **Plan**.

**Permission:** OWNER.

**Request:**

```json
{
  "mode": "VIEW"
}
```

Giá trị hợp lệ:

```text
VIEW
EDIT
```

**Behavior:**

- `VIEW`: MEMBER chỉ đọc itinerary/place và vẫn được comment; không có quyền ghi Yjs.
- `EDIT`: MEMBER được ghi Plan/Yjs.
- OWNER luôn giữ quyền ghi Plan.
- Expense Tracking không bị ảnh hưởng.

**Response `200`:**

```json
{
  "tripId": "trip_123",
  "planMode": "VIEW"
}
```

---

## `DELETE /api/v1/trips/:tripId`

Xóa toàn bộ trip/plan.

**Permission:** OWNER.

Trong cùng transaction, nếu Trip có publication thì server đặt publication thành `UNPUBLISHED`, null `sourceTripId`, xóa itinerary read model trước để thỏa Place reference Restrict, rồi xóa Trip. Private child data còn lại cascade theo `docs/02-erd-final.md`; hidden PublicPlan snapshot và các Trip clone đã tồn tại được giữ nguyên.

**Response:** `204 No Content`.

---

# 4. Members & invitation

Invitation v1 dùng **generic signed token**, không có bảng invitation.

Token:

- gắn với một `tripId`;
- có expiration;
- có thể được nhiều authenticated user dùng trong thời gian còn hiệu lực;
- không hỗ trợ revoke từng invitation ở v1.

## `GET /api/v1/trips/:tripId/members`

Lấy danh sách thành viên.

**Permission:** member của trip.

**Response `200`:**

```json
[
  {
    "userId": "user_1",
    "name": "Hoang",
    "nickname": "Hoang",
    "role": "OWNER",
    "joinedAt": "2026-05-01T10:00:00.000Z"
  }
]
```

`name` có thể là `null`; UI dùng `nickname`, provider/local name hoặc safe presentation fallback và không tự expose private email.

---

## `POST /api/v1/trips/:tripId/invites`

Tạo generic signed invite token/link.

**Permission:** OWNER.

Không tạo record trong database.

**Response `201`:**

```json
{
  "token": "<signed-token>",
  "inviteUrl": "https://tripshare.app/invites/accept?token=<signed-token>",
  "expiresAt": "2026-05-08T10:00:00.000Z"
}
```

TTL cụ thể là config của ứng dụng, không hard-code trong API contract này.

Frontend chỉ dùng `/invites/accept?token=...`. Nếu user chưa authenticated, login/register phải preserve return URL bằng local allowlist; sau auth user vẫn phải xác nhận **Join** trước khi client gọi membership POST. Không có flow `/join?...` thứ hai.

---

## `POST /api/v1/invites/accept`

Join trip bằng generic signed token.

**Permission:** authenticated user.

**Request:**

```json
{
  "token": "<signed-token>"
}
```

Server phải:

1. verify signature;
2. verify expiration;
3. lấy `tripId` từ token;
4. nếu có `TripMemberRemoval(tripId, userId)` và `iat * 1000 <= removedAt` → `403 MEMBER_REMOVED` (Đợt H, plan 37 H-D6). Link tạo sau `removedAt` vẫn dùng được. Người tự rời không có dòng này nên link cũ vẫn dùng được;
5. kiểm tra user chưa là member;
6. tạo `TripMember(role = MEMBER)` và xóa dòng `TripMemberRemoval` (nếu có) trong cùng transaction.

**Response `201`:**

```json
{
  "tripId": "trip_123",
  "userId": "user_2",
  "role": "MEMBER",
  "joinedAt": "2026-05-02T09:00:00.000Z"
}
```

Các error chính:

- `INVALID_INVITE_TOKEN`
- `INVITE_EXPIRED`
- `ALREADY_MEMBER`
- `TRIP_NOT_FOUND`
- `MEMBER_REMOVED` (403, `You were removed from this trip. Ask the owner for a new invite link.`)

---

## `DELETE /api/v1/trips/:tripId/members/:userId`

Xóa một MEMBER khỏi trip.

**Permission:** OWNER.

OWNER không dùng route này để tự xóa chính mình.

Việc remove membership không xóa tài khoản User hay dữ liệu lịch sử đã tạo trong trip; các expense/comment/place trước đó vẫn giữ tham chiếu tới User theo ERD.

**Query:** `?confirmBalance=1` (Đợt H, plan 37 H-D2). Không có cờ này mà số dư của member ≠ 0 → `409 OUTSTANDING_BALANCE`, kiểm sau mọi kiểm tra quyền nên không che `FORBIDDEN`, `MEMBER_NOT_FOUND`, `OWNER_CANNOT_BE_REMOVED`. Message: `This member still owes {amount} {currency} in this trip.` hoặc `This member is still owed {amount} {currency} in this trip.` Khoản nợ vẫn nằm trong Settle up sau khi xóa.

Xóa thành công ghi hoặc cập nhật `TripMemberRemoval(tripId, userId, removedAt = now)`: link mời tạo trước thời điểm đó không còn dùng được cho người này.

**Response:** `204 No Content`.

---

## `POST /api/v1/trips/:tripId/leave`

Current user tự rời trip.

**Permission:** MEMBER.

OWNER không được leave ở v1 vì chưa hỗ trợ transfer ownership; muốn kết thúc plan thì OWNER xóa trip.

Không có notification/activity persistence khi member leave trong v1.

Việc leave chỉ xóa `TripMember`; dữ liệu lịch sử user đã tạo trong trip không bị xóa theo. Leave không ghi `TripMemberRemoval`, nên người tự rời vào lại được bằng link cũ còn hạn.

**Query:** `?confirmBalance=1` (Đợt H). Không có cờ này mà số dư ≠ 0 → `409 OUTSTANDING_BALANCE`, message `You still owe {amount} {currency} in this trip.` hoặc `Other members still owe you {amount} {currency} in this trip.`

**Response:** `204 No Content`.

Error đáng chú ý:

```text
OWNER_CANNOT_LEAVE
OUTSTANDING_BALANCE
```

---

# 5. Plan — Places

Place thuộc Plan nên các write route bên dưới chịu ảnh hưởng của `planMode`.

### 5.1 Place DTO and validation contract (M3 baseline; D-M4-03 lifecycle)

Place responses expose only these fields:

```json
{
  "id": "place_1",
  "tripId": "trip_123",
  "name": "My Khe Beach",
  "address": "Da Nang, Vietnam",
  "latitude": 16.0544,
  "longitude": 108.2461,
  "category": "ATTRACTION",
  "addedBy": "user_1",
  "createdAt": "2026-05-02T10:00:00.000Z"
}
```

`address` and `category` are `string | null`. Place has no `rating` or `updatedAt` field. Responses do not embed a Prisma User.

Từ M4, `Place.archivedAt` là trạng thái nội bộ (`null` active, khác `null` archived), không thêm nó vào normal Place DTO đã khóa. Normal list/detail chỉ trả active Place; detail/PATCH/DELETE đối với archived Place trả `404 PLACE_NOT_FOUND`. Internal materializer được resolve archived Place cùng Trip để giữ FK/read-model và chỉ xuất safe removed-place projection, không expose archived Place như active resource.

Create accepts only `name`, `address`, `latitude`, `longitude` and `category`. PATCH accepts the same fields, rejects an empty object and unknown fields, and uses these semantics:

- omitted field preserves the stored value;
- explicit `null` clears only nullable `address` or `category`;
- a whitespace-only optional string normalizes to `null`;
- `name` is trimmed, required, non-blank and at most 160 characters;
- `address` is at most 500 characters after trimming;
- `category` is at most 80 characters after trimming;
- latitude must be finite and within `-90..90`;
- longitude must be finite and within `-180..180`;
- `tripId`, `addedBy`, `createdAt`, auth and User fields are never accepted from the client.

Failure to resolve a Place through the requested Trip returns `404 PLACE_NOT_FOUND` after current-Trip membership authorization.

## `GET /api/v1/trips/:tripId/places`

Lấy các Place active (`archivedAt IS NULL`) của trip; archived Place không nằm trong catalog chọn itinerary.

**Permission:** member của trip.

**Response:** `200`.

---

## `POST /api/v1/trips/:tripId/places`

Thêm place.

**Permission:**

- OWNER: luôn được phép;
- MEMBER: chỉ khi `planMode = EDIT`.

**Request:**

```json
{
  "name": "My Khe Beach",
  "address": "Da Nang, Vietnam",
  "latitude": 16.0544,
  "longitude": 108.2461,
  "category": "ATTRACTION"
}
```

`addedBy` lấy từ authenticated session.

**Response:** `201`.

---

## `GET /api/v1/trips/:tripId/places/:placeId`

Lấy chi tiết place.

**Permission:** member của trip.

**Response:** `200`.

---

## `PATCH /api/v1/trips/:tripId/places/:placeId`

Sửa place.

**Permission:**

- OWNER: luôn được phép;
- MEMBER: chỉ khi `planMode = EDIT`.

**Response:** `200`.

---

## `DELETE /api/v1/trips/:tripId/places/:placeId`

Xóa Place theo UX; từ M4 đây là archive/tombstone, không physical delete row.

**Permission:**

- OWNER: luôn được phép;
- MEMBER: chỉ khi `planMode = EDIT`.

Nếu Place active còn được authoritative Yjs itinerary hiện hành tham chiếu, trả `409`:

```json
{
  "error": {
    "code": "PLACE_IN_USE",
    "message": "Remove this place from the itinerary before deleting it."
  }
}
```

Client phải gỡ Place khỏi itinerary qua authoritative Yjs write path trước. DELETE Place không tự mutate Yjs. Từ M4, service kiểm tra snapshot authoritative tại decision boundary dưới cùng per-Trip serialization key với materializer rồi đặt `archivedAt = now()` nếu không còn reference hiện hành. Stale/buffered authorized Yjs update về sau có thể chứa ID này: đó là tombstone cùng Trip, không phải dangling FK; không restore/activate Place. ID không tái sử dụng; Comment và User relation lịch sử không bị xóa. FK `ItineraryItem.placeId onDelete: Restrict` vẫn bảo vệ physical deletion và Trip cascade; riêng M3 đã triển khai relational guard trước khi realtime có mặt.

**Response:** `204 No Content`.

---

## `GET /api/v1/trips/:tripId/place-search?q=&lat=&lon=`

Tìm địa điểm theo tên để điền form thêm Place (FEAT-01 G1–G6). Route là proxy server-side tới geocoder tương thích Photon (mặc định `https://photon.komoot.io`, đổi qua env tùy chọn `GEOCODING_BASE_URL`); trình duyệt không gọi Photon trực tiếp. Route không tạo hay sửa Place.

**Permission:** User `ACTIVE` là member hiện tại của Trip, mọi `planMode` (tìm kiếm là thao tác đọc; tạo Place vẫn theo quyền `POST /places`). Quyền được kiểm tra **trước** khi gọi upstream; request bị từ chối không gọi ra ngoài.

**Query:**

- `q`: bắt buộc, trim, 3–200 ký tự;
- `lat`, `lon`: tùy chọn, phải đi cùng nhau; `lat` trong `-90..90`, `lon` trong `-180..180`; giá trị rỗng coi như không gửi. Dùng làm location bias (client gửi trung bình tọa độ các Place active của Trip; không có Place thì không gửi). Bias chỉ ảnh hưởng thứ tự kết quả.

Sai → `400 VALIDATION_ERROR`.

**Upstream:** `<GEOCODING_BASE_URL>/api/?q=&limit=5[&lat=&lon=]`, không gửi `lang` để giữ tên địa phương (ví dụ tiếng Việt); khi có kết quả viết hoàn toàn bằng chữ không phải La-tinh (浅草寺) thì hỏi lại một lần với `lang=en` và thay đúng các tên đó (plan 41 L23, lỗi thì giữ tên gốc); timeout 5 s; header `User-Agent: TripShare/0.1 (+APP_URL)`; Next `fetch` với `next: { revalidate: 86400 }` (Data Cache chỉ lưu response `200`, khóa theo URL + headers; route vẫn động vì đọc session).

Khi có `LOCATIONIQ_API_KEY` (plan 41 L-D19): timeout Photon còn 3 s; Photon lỗi hoặc cầu dao đang mở thì hỏi LocationIQ `/v1/autocomplete` (`limit=5`, `viewbox` quanh bias, `bounded=0`), tối đa 1.500 lượt/ngày toàn hệ thống trong trần chung 4.500. Photon trả rỗng thì trả rỗng, không hỏi LocationIQ. Cả hai không trả lời được → `503 GEOCODING_UNAVAILABLE`. Response không đổi.

**Response:** `200`, tối đa 5 kết quả, có thể rỗng:

```json
{
  "results": [
    {
      "name": "My Khe Beach",
      "address": "Vo Nguyen Giap, Son Tra, Da Nang, Vietnam",
      "latitude": 16.0544,
      "longitude": 108.2461,
      "category": "beach"
    }
  ]
}
```

Mapping từ Photon feature:

- `name` = `properties.name`, nếu không có thì `street housenumber`, nếu không có thì `city`; không có cả ba thì bỏ feature;
- `address` = nối `street housenumber`, `district`, `city`, `state`, `country` bằng `", "`, bỏ phần rỗng, phần trùng `name` và phần lặp (so sánh không phân biệt hoa thường); rỗng → `null`;
- `category` = `osm_value` với `_` thay bằng khoảng trắng, hoặc `null`;
- cắt `name` 160, `address` 500, `category` 80 ký tự (khớp `createPlaceSchema`, nên kết quả lưu được nguyên trạng);
- bỏ feature có tọa độ thiếu, không phải số hoặc ngoài khoảng hợp lệ; bỏ kết quả trùng (cùng `name` và tọa độ làm tròn 5 chữ số).

**Errors:**

- `400 VALIDATION_ERROR`: query sai;
- `401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`, `403 FORBIDDEN`, `404 TRIP_NOT_FOUND`: như các route Plan khác;
- `503 GEOCODING_UNAVAILABLE`: lỗi mạng, timeout, upstream non-2xx (kể cả `429` throttle) hoặc body không phải GeoJSON FeatureCollection. Dùng 503 (FEAT-01 chọn khi `HttpErrorStatus` chưa có 502; AI-01 thêm 502 cho `AI_DRAFT_FAILED`, place search giữ nguyên 503).

Server không log raw query. Rate limit theo user cho route này thuộc M9 (G9); FEAT-01 chỉ dựa vào auth và debounce phía client.

---

# 6. Plan — Comments

Comment không có edit API ở v1.

`planMode` không chặn việc comment.

### 6.1 Comment DTO and validation contract (M3 locked)

Comment responses expose only:

```json
{
  "id": "comment_1",
  "placeId": "place_1",
  "userId": "user_2",
  "content": "Visit early in the morning.",
  "rating": 5,
  "createdAt": "2026-05-02T10:00:00.000Z",
  "author": {
    "userId": "user_2",
    "name": "Traveler",
    "image": null
  }
}
```

`rating` is `number | null`; `author.name` and `author.image` are `string | null`. The author projection remains readable when the author is no longer a Trip member and never exposes email, password hashes, OAuth Accounts/tokens or AuthTokens.

Create accepts only `content` and optional `rating`. `content` is trimmed, required, non-blank and at most 2,000 characters. When present and non-null, `rating` must be an integer in `1..5`; omission or explicit `null` stores no rating. The server derives `placeId` from the route and `userId` from the authenticated User. Unknown fields are rejected.

Failure to resolve a Comment through the complete requested Trip → Place → Comment chain returns `404 COMMENT_NOT_FOUND`. A Place mismatch returns `404 PLACE_NOT_FOUND`; neither response exposes a resource from another Trip.

Từ M4, normal Comment routes chỉ đi qua active Place (`archivedAt IS NULL`). Khi Place đã archive, normal list/create/delete Comment không expose hay mutate lịch sử; trả `404 PLACE_NOT_FOUND` ở Place boundary. Comment rows vẫn lưu cùng tombstone cho internal history và chỉ bị cascade khi xóa cả Trip.

## `GET /api/v1/trips/:tripId/places/:placeId/comments`

Lấy comment của place.

**Permission:** member của trip.

**Response `200`:**

```json
[
  {
    "id": "comment_1",
    "placeId": "place_1",
    "userId": "user_2",
    "content": "Nên đi lúc sáng sớm.",
    "rating": 5,
    "createdAt": "2026-05-02T10:00:00.000Z",
    "author": {
      "userId": "user_2",
      "name": "Traveler",
      "image": null
    }
  }
]
```

---

## `POST /api/v1/trips/:tripId/places/:placeId/comments`

Thêm comment.

**Permission:** bất kỳ member nào, ở cả `VIEW` và `EDIT`.

**Request:**

```json
{
  "content": "Nên đi lúc sáng sớm.",
  "rating": 5
}
```

`userId` lấy từ authenticated session.

**Validation:**

- `content` bắt buộc, trim, không được chỉ có whitespace và tối đa 2.000 ký tự;
- `rating`, nếu có và khác `null`, phải là integer trong `1..5`.

**Response:** `201` với Comment DTO đầy đủ ở trên.

---

## `DELETE /api/v1/trips/:tripId/places/:placeId/comments/:commentId`

Xóa comment.

**Permission:** chỉ user đã tạo comment đó.

OWNER không được xóa comment của user khác trong v1.

**Response:** `204 No Content`.

Không có:

```text
PATCH /comments/:commentId
```

---

# 7. Plan — Itinerary & realtime

## 7.1 Source of truth

Trong collaborative editing:

```text
Yjs document = authoritative state
```

`Itinerary` và `ItineraryItem` trong PostgreSQL là relational domain/read model được materialize từ Yjs.

Vì vậy v1 **không cung cấp REST CRUD write routes cho `ItineraryItem`**. Nếu đồng thời cho REST và Yjs cùng sửa itinerary sẽ tạo hai write path và nguy cơ lệch source of truth.

Các action như:

- thêm/xóa itinerary item;
- kéo-thả thay đổi `order`;
- di chuyển place giữa các ngày;
- sửa notes/startTime trong collaborative Plan;

được thực hiện qua **Yjs + Liveblocks**.

---

## `GET /api/v1/trips/:tripId/itinerary`

Lấy relational/materialized snapshot của Plan để phục vụ initial load, server-side query hoặc fallback read.

**Permission:** member của trip.

**Response `200`:**

```json
{
  "tripId": "trip_123",
  "planMode": "EDIT",
  "days": [
    {
      "id": "itinerary_day_1",
      "date": "2026-06-10",
      "dayIndex": 1,
      "notes": null,
      "items": [
        {
          "id": "item_1",
          "placeId": "place_1",
          "order": 1,
          "startTime": null,
          "notes": null
        }
      ]
    }
  ]
}
```

Snapshot này không trở thành một write contract độc lập; Yjs vẫn là source of truth cho collaborative writes.

Từ M4, nếu item tham chiếu archived Place cùng Trip do stale authorized Yjs update, read model giữ item/FK và trình bày trạng thái an toàn “Removed place”, không resolve nó như active Place hoặc expose Comment cũ. Chi tiết presentation DTO/component được chốt trong M4 implementation; ID không tồn tại hoặc cross-Trip phải làm materialization fail atomically.

---

## `POST /api/v1/trips/:tripId/realtime-auth`

Cấp authorization cho Liveblocks room/Yjs document của trip.

**Permission:** member của trip.

Server xác định quyền từ role + `planMode`:

```text
OWNER                  → read + write
MEMBER + planMode EDIT → read + write
MEMBER + planMode VIEW → read only
```

Client không được tự yêu cầu mức permission.

**Response:** token/auth payload cần thiết cho Liveblocks client.

Khi OWNER đổi `planMode`, quyền realtime của MEMBER phải phản ánh mode mới. Chi tiết lifecycle/re-auth sẽ được định nghĩa trong `docs/07-realtime-sync.md`.

---

# 8. Stretch goal — Route optimization

> **Đã bỏ (2026-10-25):** route optimization (M10) không còn trong lộ trình — quyết định của user, thay bằng AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Phần dưới giữ làm lịch sử thiết kế; không triển khai.

Route optimization v1 chỉ tối ưu **quãng đường**, không xét:

- giờ mở cửa;
- time window;
- thời lượng tham quan.

API chỉ **preview**, không tự ghi thứ tự mới.

## `POST /api/v1/trips/:tripId/itineraries/:itineraryId/route-preview`

Tính thứ tự gợi ý cho các place của một ngày.

**Permission:** bất kỳ member nào, kể cả MEMBER khi `planMode = VIEW`, vì đây là read/compute operation.

Để tránh phụ thuộc vào độ trễ materialization từ Yjs sang relational model, request truyền danh sách place hiện tại mà client muốn optimize:

```json
{
  "startPlaceId": "place_1",
  "placeIds": ["place_1", "place_2", "place_3", "place_4"]
}
```

Server phải verify `startPlaceId` nằm trong `placeIds`, tất cả ID là duy nhất và mọi Place thuộc đúng trip.

**Response `200`:**

```json
{
  "itineraryId": "itinerary_day_1",
  "startPlaceId": "place_1",
  "originalOrder": ["place_1", "place_2", "place_3", "place_4"],
  "optimizedOrder": ["place_1", "place_3", "place_2", "place_4"],
  "originalDistanceKm": 18.4,
  "optimizedDistanceKm": 13.1,
  "improvementPercent": 28.8
}
```

### Apply kết quả

API **không có route Apply riêng**.

Khi user chọn Apply:

- OWNER luôn có thể apply;
- MEMBER chỉ apply khi `planMode = EDIT`;
- client ghi `optimizedOrder` vào authoritative Yjs document qua realtime write path.

Nhờ vậy route optimization không tạo write path thứ hai bên cạnh Yjs.

---

# 9. Expense Tracking

Expense Tracking là tab độc lập với Plan.

`planMode = VIEW | EDIT` **không ảnh hưởng các route expense**.

## 9.1 Split contract

Ba `splitType`:

```text
EQUAL
PERCENTAGE
CUSTOM
```

Mọi `userId` trong split và `paidBy` phải là member của trip tại thời điểm request.

`paidBy` **không bắt buộc** xuất hiện trong danh sách người chịu khoản chi.

Ví dụ A có thể trả hộ một khoản chỉ chia cho B và C.

### EQUAL

Client chỉ gửi user:

```json
{
  "splitType": "EQUAL",
  "splits": [{ "userId": "user_b" }, { "userId": "user_c" }]
}
```

Server tự tính `ExpenseSplit.amount`.

Nếu phép chia phát sinh phần lẻ, service vẫn phải đảm bảo tổng các `ExpenseSplit.amount` bằng đúng `Expense.amount`. Quy tắc phân bổ phần dư/rounding cụ thể được chốt ở tài liệu service/thuật toán, không tự quyết trong API contract này.

### PERCENTAGE

```json
{
  "splitType": "PERCENTAGE",
  "splits": [
    { "userId": "user_b", "percentage": 40 },
    { "userId": "user_c", "percentage": 60 }
  ]
}
```

Tổng percentage phải bằng `100`.

### CUSTOM

```json
{
  "splitType": "CUSTOM",
  "splits": [
    { "userId": "user_b", "amount": "80000" },
    { "userId": "user_c", "amount": "120000" }
  ]
}
```

Tổng split amount phải bằng `Expense.amount`.

---

## `GET /api/v1/trips/:tripId/expenses`

Lấy expense của trip.

**Permission:** member của trip.

**Response:** `200`.

---

## `POST /api/v1/trips/:tripId/expenses`

Tạo expense.

**Permission:** bất kỳ member nào, không phụ thuộc `planMode`.

**Request ví dụ — CUSTOM:**

```json
{
  "paidBy": "user_a",
  "amount": "200000",
  "description": "Dinner",
  "category": "FOOD",
  "splitType": "CUSTOM",
  "expenseDate": "2026-06-10T19:30:00.000Z",
  "splits": [
    {
      "userId": "user_b",
      "amount": "80000"
    },
    {
      "userId": "user_c",
      "amount": "120000"
    }
  ]
}
```

`createdBy` lấy từ authenticated session.

Service tạo `Expense` và toàn bộ `ExpenseSplit` trong cùng transaction.

**Response:** `201`.

---

## `GET /api/v1/trips/:tripId/expenses/:expenseId`

Lấy chi tiết expense.

**Permission:** member của trip.

**Response `200`:**

```json
{
  "id": "expense_1",
  "tripId": "trip_123",
  "paidBy": "user_a",
  "createdBy": "user_b",
  "amount": "200000",
  "description": "Dinner",
  "category": "FOOD",
  "splitType": "CUSTOM",
  "expenseDate": "2026-06-10T19:30:00.000Z",
  "splits": [
    {
      "userId": "user_b",
      "amount": "80000",
      "percentage": null
    },
    {
      "userId": "user_c",
      "amount": "120000",
      "percentage": null
    }
  ]
}
```

---

## `PATCH /api/v1/trips/:tripId/expenses/:expenseId`

Sửa expense.

**Permission:** `Expense.createdBy`; hoặc OWNER của trip khi `createdBy` không còn là member hiện tại (khoản chi mồ côi; Đợt H, plan 37 H-D4). Người tạo còn trong trip (kể cả đã rời rồi vào lại) thì chỉ người tạo. Vi phạm → `403 NOT_RESOURCE_OWNER`. OWNER sửa thì `createdBy` không đổi.

Không phụ thuộc `planMode`.

Có thể sửa:

- `paidBy`;
- `amount`;
- `description`;
- `category`;
- `splitType`;
- `expenseDate`;
- `splits`.

Nếu thay đổi split-related field, service validate lại và cập nhật `Expense` + `ExpenseSplit` trong cùng transaction.

Chỉ người trả/người chia **được thêm mới** so với bản trước phải là member hiện tại (plan 37 H-D5). Giữ nguyên người đã rời (làm payer hoặc người chia) thì được, kể cả khi đổi số tiền hoặc cách chia. Thêm người không còn là member → `422 INVALID_SPLIT`.

**Response:** `200`.

---

## `DELETE /api/v1/trips/:tripId/expenses/:expenseId`

Xóa expense.

**Permission:** `Expense.createdBy`; hoặc OWNER khi `createdBy` không còn là member hiện tại (khoản chi mồ côi; Đợt H, H-D4). OWNER không override expense của member còn trong trip. Vi phạm → `403 NOT_RESOURCE_OWNER`.

Không phụ thuộc `planMode`.

**Response:** `204 No Content`.

---

# 10. Settlement / debt simplification

Settlement được tính **live** từ `Expense` + `ExpenseSplit` + `SettlementPayment` hiện tại; kết quả settlement không được lưu. `SettlementPayment` (FEAT-01) chỉ ghi nhận "A đã trả B đúng toàn bộ số tiền của một giao dịch gợi ý". Thuật toán và danh sách ổn định: `docs/06-debt-simplification-revised.md` §2, §3A.

## `GET /api/v1/trips/:tripId/settlement`

Tính net balance, tập giao dịch hoàn trả còn lại, danh sách payment đã ghi nhận và số liệu reduction.

**Permission:** member của trip, User `ACTIVE`.

Không phụ thuộc `planMode`.

**Response `200`:**

```json
{
  "currency": "VND",
  "balances": [
    { "userId": "user_a", "balance": "200000" },
    { "userId": "user_b", "balance": "0" },
    { "userId": "user_c", "balance": "-120000" }
  ],
  "transfers": [{ "fromUserId": "user_c", "toUserId": "user_a", "amount": "120000" }],
  "payments": [
    {
      "id": "cm1payment",
      "fromUserId": "user_b",
      "toUserId": "user_a",
      "amount": "80000",
      "createdBy": "user_b",
      "createdAt": "2026-10-19T08:30:00.000Z"
    }
  ],
  "reduction": { "directCount": 4, "simplifiedCount": 2 }
}
```

- `balances`: balance từ Expense **cộng** payment (`from += amount`, `to -= amount`). `balance > 0`: user cần nhận tiền; `balance < 0`: user cần trả tiền.
- `transfers`: danh sách ổn định. Greedy chạy trên balance chỉ từ Expense, rồi payment được phát lại theo `(createdAt ASC, id ASC)`: payment khớp chính xác một dòng thì chỉ bỏ dòng đó, không khớp (expense đã đổi sau lần tick) thì tính lại từ balance tại thời điểm đó. Khi expense không đổi, tick một dòng chỉ làm dòng đó biến mất, các dòng khác giữ nguyên thứ tự.
- `payments`: mọi `SettlementPayment` của trip, mới nhất trước (`createdAt DESC, id DESC`). `amount` theo precision của `Trip.currency`. Có thể chứa user đã rời trip hoặc `DELETED`/`BANNED`.
- `reduction.directCount`: số khoản nợ trực tiếp (mỗi split khác người trả với amount > 0). `reduction.simplifiedCount`: số giao dịch greedy sinh ra **chỉ từ Expense**, không tính payment, nên không đổi khi mọi người tick dần.

Kết quả được tính lại ở mỗi request nên tự phản ánh expense/payment vừa thay đổi. API không khẳng định đây là số transaction tối ưu tuyệt đối.

## `POST /api/v1/trips/:tripId/settlement/payments`

Đánh dấu một giao dịch gợi ý là đã trả (tick).

**Permission:** User `ACTIVE`, member hiện tại của trip, và là `fromUserId` hoặc `toUserId` của giao dịch. Không phụ thuộc `planMode`. Mutation phải qua same-origin check.

**Request:**

```json
{
  "fromUserId": "user_b",
  "toUserId": "user_a",
  "amount": "80000"
}
```

- strict object; `fromUserId`, `toUserId` non-empty và khác nhau; `amount` là decimal text (`^(0|[1-9]\d*)(\.\d+)?$`). Sai format → `400 VALIDATION_ERROR`.
- Server khóa User `FOR SHARE` rồi Trip `FOR UPDATE`, tính lại danh sách transfer hiện tại bằng đúng hàm của `GET`, và chỉ ghi khi `(fromUserId, toUserId, amount)` khớp chính xác một dòng (so theo minor units của `Trip.currency`). Không có trả một phần hay số tiền tự nhập.
- `createdBy` = user hiện tại; `createdAt` do database gán (`clock_timestamp()`).

**Response `201`:**

```json
{
  "id": "cm1payment",
  "fromUserId": "user_b",
  "toUserId": "user_a",
  "amount": "80000",
  "createdBy": "user_b",
  "createdAt": "2026-10-19T08:30:00.000Z"
}
```

**Errors:**

| Code                           | HTTP | Khi nào                                                                                                                                                        |
| ------------------------------ | ---: | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`             |  400 | body sai format, `fromUserId == toUserId`, field thừa                                                                                                          |
| `INVALID_ORIGIN`               |  403 | origin không hợp lệ                                                                                                                                            |
| `AUTH_REQUIRED`                |  401 | không có session                                                                                                                                               |
| `ACCOUNT_DISABLED`             |  403 | User không còn `ACTIVE`                                                                                                                                        |
| `TRIP_NOT_FOUND`               |  404 | Trip không tồn tại                                                                                                                                             |
| `FORBIDDEN`                    |  403 | không phải member hiện tại, hoặc không phải payer/payee của giao dịch                                                                                          |
| `SETTLEMENT_CHANGED`           |  409 | không khớp giao dịch gợi ý hiện tại (expense hoặc payment vừa đổi, tick trùng đồng thời, amount không biểu diễn được theo currency); client tải lại settlement |
| `UNSUPPORTED_EXPENSE_CURRENCY` |  422 | currency của Trip không được Expense Tracking hỗ trợ                                                                                                           |

## `DELETE /api/v1/trips/:tripId/settlement/payments/:paymentId`

Bỏ tick: xóa vật lý một payment. Không có route sửa payment.

**Permission:** User `ACTIVE`, member hiện tại của trip, và là `fromUserId` hoặc `toUserId` của payment. Không phụ thuộc `planMode`. Mutation phải qua same-origin check. Cùng thứ tự khóa với `POST`.

**Response:** `204 No Content`.

**Errors:** `INVALID_ORIGIN` (403, origin không hợp lệ), `AUTH_REQUIRED` (401), `ACCOUNT_DISABLED` (403), `TRIP_NOT_FOUND` (404), `FORBIDDEN` (403, không phải member hiện tại hoặc không phải payer/payee), `SETTLEMENT_PAYMENT_NOT_FOUND` (404, payment không tồn tại hoặc thuộc Trip khác). Membership được kiểm tra trước nên non-member luôn nhận `403`.

---

# 11. Community — Publish, Explore, Clone

Community route chỉ thao tác trên persisted `PublicPlan`, không public trực tiếp private Trip. Public representation dùng chung:

```json
{
  "id": "plan_123",
  "title": "3 days in Da Nang",
  "description": "Food and city highlights",
  "destination": "Da Nang",
  "durationDays": 3,
  "author": {
    "name": "An Nguyen"
  },
  "publishedAt": "2026-05-04T09:30:00.000Z",
  "coverKey": "coral-sea",
  "snapshot": {
    "schemaVersion": 1,
    "notes": "- Bring cash
- Book the boat early",
    "places": [
      {
        "key": "place_1",
        "name": "Cầu Rồng",
        "address": "Da Nang",
        "latitude": 16.0611,
        "longitude": 108.2276,
        "category": "sightseeing"
      }
    ],
    "days": [
      {
        "dayIndex": 1,
        "notes": "City center",
        "items": [
          {
            "placeKey": "place_1",
            "order": 0,
            "startTime": "08:30",
            "notes": "Arrive early"
          }
        ]
      }
    ]
  }
}
```

`description`, `address`, `category`, day/item `notes` và `startTime` có thể là `null` hoặc bị bỏ khỏi JSON. Snapshot chỉ dùng relative `dayIndex` và snapshot-local `key`; không chứa ngày lịch hay private database IDs.

## `POST /api/v1/trips/:tripId/publication`

First publish hoặc republish Plan hiện tại. Metadata trong request là public metadata authoritative; UI có thể prefill từ Trip.

**Permission:** Trip OWNER có `User.status = ACTIVE`.

**Request:**

```json
{
  "title": "3 days in Da Nang",
  "description": "Food and city highlights",
  "destination": "Da Nang"
}
```

`title` và `destination` là non-empty string; `description` optional. Client không gửi `durationDays`, `authorId`, `status`, `publishedAt` hoặc snapshot.

Service đọc authoritative Plan state, tạo snapshot version 1, derive `durationDays` từ `days`, và loại Expense, ExpenseSplit, TripMember, private Comment, Yjs/Liveblocks state, ownership field, ngày lịch cùng private metadata.

- Chưa có publication: tạo record `PUBLISHED`, trả `201 Created`.
- Đã có publication: giữ `PublicPlan.id`/`createdAt`, thay metadata và snapshot, đặt `PUBLISHED`, cập nhật `authorNameSnapshot`, `publishedAt`, `updatedAt`, trả `200 OK`.
- Private edits sau publish không tự mutate snapshot.
- M9-F5: trong cùng transaction publish (sau khi khóa Trip), server copy `Trip.coverKey` hiện tại sang `PublicPlan.coverKey`. Đổi ảnh bìa Trip sau đó không đổi `PublicPlan.coverKey` cho tới lần republish kế tiếp.

Response là public representation ở trên (có `coverKey`) cộng `status`, `createdAt`, `updatedAt`. Management response không expose `sourceTripId`.

---

## `GET /api/v1/trips/:tripId/publication`

Đọc publication để quản lý từ ngữ cảnh Trip nguồn, kể cả record đang `UNPUBLISHED`.

**Permission:** Trip OWNER có `User.status = ACTIVE`.

**Response:** `200 OK`, dùng cùng management representation của publish. Nếu Trip chưa từng publish, trả `404 PUBLICATION_NOT_FOUND`.

---

## `DELETE /api/v1/trips/:tripId/publication`

Đặt publication hiện có thành `UNPUBLISHED` và giữ metadata/snapshot.

**Permission:** Trip OWNER có `User.status = ACTIVE`.

**Response:** `204 No Content`. Nếu Trip chưa từng publish, trả `404 PUBLICATION_NOT_FOUND`. Gọi lại khi record đã `UNPUBLISHED` vẫn trả `204` để operation idempotent.

---

## `GET /api/v1/public-plans`

Explore các public plan đang `PUBLISHED`.

**Permission:** public; không cần authentication hoặc Trip membership.

**Query:**

```text
q?             PostgreSQL full-text token search trên title, destination, description
destination?   case-insensitive exact destination filter
durationDays?  positive integer, exact duration filter
sort?          `newest` (mặc định) hoặc `likes`; giá trị khác trả `400 VALIDATION_ERROR`
cursor?        opaque cursor do response trước trả về; phải đi cùng `sort` đã tạo ra nó
limit?         mặc định 20, tối đa 50
```

`durationDays <= 0`, `limit <= 0` hoặc `limit > 50` trả `400` theo error shape chung.

`sort=newest` (mặc định) theo `(publishedAt DESC, id DESC)`; `sort=likes` (Đợt B) theo `(likeCount DESC, id DESC)` với cursor riêng (`v: 2`). Cursor của sort này dùng cho sort kia trả `400 INVALID_CURSOR`. Khi like đổi giữa hai trang, một plan có thể lặp hoặc lệch một chỗ. Cursor encode cặp `(publishedAt, id)` nhưng client phải coi cursor là opaque. Trang kế tiếp dùng keyset predicate:

```text
publishedAt < cursor.publishedAt
OR (publishedAt = cursor.publishedAt AND id < cursor.id)
```

**Response `200`:**

```json
{
  "items": [
    {
      "id": "plan_123",
      "title": "3 days in Da Nang",
      "description": "Food and city highlights",
      "destination": "Da Nang",
      "durationDays": 3,
      "author": { "name": "An Nguyen" },
      "publishedAt": "2026-05-04T09:30:00.000Z",
      "coverKey": "coral-sea",
      "engagement": { "likeCount": 12, "viewCount": 340, "commentCount": 3, "cloneCount": 5 }
    }
  ],
  "nextCursor": "opaque_cursor_or_null"
}
```

List item không chứa `snapshot`; có `coverKey` (key catalog hoặc `null`, M9-F5) lấy từ `PublicPlan`, không join Trip nguồn. `nextCursor` là `null` khi không còn dữ liệu. Cursor malformed hoặc không khớp contract trả `400 INVALID_CURSOR`.

Client phải bỏ cursor và tải lại từ trang đầu khi đổi `q` hoặc filter. Republish có thể đưa một plan lên trước cursor hiện tại; client refresh Explore để thấy thứ tự mới.

`engagement.commentCount` chỉ tính bình luận đang hiển thị; `cloneCount` đếm Trip clone còn tồn tại; cả hai tính khi đọc.

---

## `GET /api/v1/public-plans/:publicPlanId`

Đọc chi tiết public plan từ persisted snapshot.

**Permission:** public; không cần authentication hoặc Trip membership.

**Response:** `200 OK`, dùng public representation đầy đủ ở đầu mục 11, thêm `engagement` (như list) và `likedByMe` (`true`/`false` khi đã đăng nhập, `null` với khách). Plan không tồn tại hoặc đang `UNPUBLISHED` đều trả `404 PUBLIC_PLAN_NOT_FOUND`; không expose hidden status. Route không query hoặc expose private Trip, members, expenses, comments hay Liveblocks room state.

---

## Like, lượt xem và bình luận của public plan (Đợt B)

Mọi route ghi: same-origin (`403 INVALID_ORIGIN`); plan không tồn tại hoặc `UNPUBLISHED` trả `404 PUBLIC_PLAN_NOT_FOUND`. Giới hạn tốc độ dùng `RateLimitBucket` (`429 RATE_LIMITED` kèm `Retry-After`). Mọi transaction khóa `User` trước `PublicPlan`.

### `PUT` / `DELETE /api/v1/public-plans/:publicPlanId/like`

**Permission:** user `ACTIVE` (`401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`). Tác giả được like plan của mình. Idempotent. Giới hạn 60 yêu cầu/phút/người.

**Response `200`:** `{ "liked": true, "likeCount": 13 }` (`liked: false` cho DELETE). `likeCount` đổi trong cùng transaction với hàng like; `PublicPlan.updatedAt` không đổi.

### `POST /api/v1/public-plans/:publicPlanId/views`

**Permission:** public (khách và người đăng nhập), same-origin. **Luôn `204` không body**, dù lượt xem có được tính hay không (không cho dò plan ẩn, bot, giới hạn). Tính 1 lượt/người/plan/ngày UTC; không tính tác giả, User-Agent rỗng hoặc của bot; vượt 120 lượt/giờ (người đăng nhập theo user, khách theo IP) thì không đếm.

### `GET /api/v1/public-plans/:publicPlanId/comments?cursor=&limit=`

**Permission:** public. `limit` mặc định 20, tối đa 50 (`400 VALIDATION_ERROR`); cursor sai `400 INVALID_CURSOR`. Mới nhất trước, keyset `(createdAt, id)`. Ẩn bình luận đã xóa và của tác giả `BANNED`.

```json
{
  "items": [
    {
      "id": "cmt_1",
      "content": "Go early to beat the heat!",
      "createdAt": "2026-11-03T08:00:00.000Z",
      "author": { "name": "Lan", "deleted": false, "avatarSeed": "9f2c4a7e1b3d5806" },
      "isMine": false,
      "canDelete": false
    }
  ],
  "nextCursor": null
}
```

`author.name` là **"Deleted user"** (`deleted: true`) với tài khoản `DELETED`, "Traveler" khi tên rỗng. `avatarSeed` là băm một chiều của userId. `isMine`/`canDelete` tính theo người xem (`canDelete`: là tác giả bình luận hoặc tác giả plan). Không trả userId, email, ảnh.

### `POST /api/v1/public-plans/:publicPlanId/comments`

**Permission:** user `ACTIVE`; 10 bình luận/giờ/người. **Request:** `{ "content": "…" }` strict, trim, 1–1000 ký tự, văn bản thuần (`400 VALIDATION_ERROR` / `INVALID_JSON`). **Response `201`:** một `PublicCommentDto` như trên (`isMine` và `canDelete` là `true`).

### `DELETE /api/v1/public-plans/:publicPlanId/comments/:commentId`

**Permission:** user `ACTIVE` là tác giả bình luận **hoặc** tác giả plan; người khác `403 FORBIDDEN`. Bình luận không thuộc plan này hoặc không tồn tại: `404 COMMENT_NOT_FOUND`. **Xóa mềm** (`deletedAt`), idempotent, `204`.

Không có route sửa hay trả lời bình luận plan công khai. Báo cáo: `POST /public-plans/:id/reports` (plan 41 L14) nhận `{ reason, note?, commentId?, photoUrl? }`, tối đa một trong hai field cuối; `photoUrl` là URL ảnh công khai (L21: id ảnh không lộ ra ngoài), không thấy → `404 PHOTO_NOT_FOUND`.

---

## `POST /api/v1/public-plans/:publicPlanId/clone`

Clone stable `PublicPlan` snapshot thành một private Trip mới và độc lập.

**Permission:** authenticated user có `User.status = ACTIVE`; source phải đang `PUBLISHED`.

**Request:**

```json
{
  "startDate": "2026-06-10",
  "currency": "VND",
  "name": "My Da Nang trip"
}
```

`startDate` bắt buộc. `currency` optional, mặc định `VND`; `name` optional, mặc định `PublicPlan.title`. `Trip.destination` lấy từ `PublicPlan.destination` và không nhận override trong clone request v1. Server tính `endDate = startDate + (durationDays - 1 ngày)`. Mỗi `startTime` `HH:mm` được ghép với ngày clone tương ứng mà không đổi giờ địa phương.

Clone tạo atomically Trip `planMode = EDIT`, OWNER TripMember cho cloner, Place/Itinerary/ItineraryItem IDs mới và YjsDocument mới khớp read model. Không copy Expense, ExpenseSplit, source TripMember, private Comment, source Yjs bytes/room identity hoặc ownership metadata.

Trip clone lưu `sourcePublicPlanId`, `sourceAuthorId`, `sourceAuthorNameSnapshot` và nhận `coverKey = PublicPlan.coverKey` (M9-F5; không đọc ảnh bìa hiện tại của Trip nguồn). Lifecycle về sau của source không mutate clone. Attribution có link khi source còn `PUBLISHED`; nếu source bị ẩn thì chỉ hiện tên snapshot.

**Response:** `201 Created`.

```json
{
  "id": "trip_clone_123",
  "name": "My Da Nang trip",
  "destination": "Da Nang",
  "startDate": "2026-06-10",
  "endDate": "2026-06-12",
  "currency": "VND",
  "planMode": "EDIT",
  "currentUserRole": "OWNER",
  "attribution": {
    "publicPlanId": "plan_123",
    "authorName": "An Nguyen",
    "publicLinkAvailable": true
  }
}
```

Plan không tồn tại hoặc đang `UNPUBLISHED` đều trả `404 PUBLIC_PLAN_NOT_FOUND`.

---

## `POST /api/v1/plan-drafts`

Sinh một bản nháp lịch trình bằng AI (AI-01, plan 29). Không lưu gì vào DB; client giữ bản nháp và gửi lại snapshot qua `POST /api/v1/plan-drafts/trips` khi tạo Trip. Route là nơi duy nhất gọi nhà cung cấp AI và (cho bản nháp) Photon; trình duyệt không gọi cả hai.

**Permission:** user `ACTIVE`, same-origin (`403 INVALID_ORIGIN`). Tính năng chỉ bật khi có `AI_API_KEY` và cấu hình `AI_*` hợp lệ (`docs/10-deployment.md`, "Bản nháp AI").

**Request** (`planDraftRequestSchema`, strict; body tối đa 16 KiB như các route khác):

```json
{
  "destination": "Đà Lạt",
  "days": 3,
  "interests": ["cafe", "nature"],
  "pace": "balanced",
  "budget": "moderate",
  "group": "friends",
  "note": "Có trẻ nhỏ"
}
```

- `destination`: trim, 2–120 ký tự; `days`: số nguyên 1–7;
- `interests`: 1–5 giá trị khác nhau trong `food`, `cafe`, `nature`, `beach`, `history`, `culture`, `shopping`, `nightlife`, `photography`, `adventure`, `family`;
- `language`: tùy chọn, `en` hoặc `vi`; ngôn ngữ của title, summary, theme, reason, tips (plan 41 L23; bỏ trống = `vi`). Client gửi ngôn ngữ của trang;
- `pace`: `relaxed` | `balanced` | `packed`; `budget`: `budget` | `moderate` | `premium`; `group`: `solo` | `couple` | `friends` | `family`;
- `note`: tùy chọn, trim, ≤ 500 ký tự; rỗng coi như không gửi.

**Thứ tự xử lý:**

1. same-origin → session `ACTIVE` + body hợp lệ → có `AI_API_KEY` (không có → `503 AI_UNAVAILABLE`, chưa đếm lượt; cấu hình `AI_*` sai → `500 INTERNAL_ERROR` có log, chưa đếm lượt);
2. rate limit, trước mọi lần gọi ra ngoài: đếm trước 5/giờ và 15/ngày theo user; chỉ khi cả hai qua mới đếm 100/ngày toàn hệ thống (subject `"global"`), nên request bị chặn bởi giới hạn user không làm tốn lượt chung (AI-01 V1, M1). Mỗi request tính đúng 1 lượt cho mỗi rule được đếm; lần gọi lại AI không tính thêm; lượt bị lỗi do AI vẫn tính;
3. Photon tra điểm đến (không bias, tối đa 5 ứng viên). Chọn theo thứ tự: ứng viên đầu tiên là vùng (tỉnh, bang, vùng, county, country, mọi ranh giới `boundary`) hoặc thành phố (city, town, municipality) **có `extent`**; nếu không có thì vùng/thành phố đầu tiên; nếu không có nữa thì ứng viên đầu tiên (E1 lần 2: "Bangkok" ra làng ở Indonesia trước thủ đô Thái Lan). Không có ứng viên → `422 DESTINATION_NOT_FOUND`, chưa gọi AI. Tên hiển thị (`destination` của DTO, tiêu đề dự phòng) là chữ người dùng nhập (đã trim), không phải tên địa phương của Photon ("東京都");
4. gọi AI một lần; JSON không đọc được hoặc sai schema (sai hình dạng, sai số ngày, ngày không có điểm) → gọi lại **tối đa 1 lần**, kèm lỗi đầu tiên; lần gọi lại không tính thêm lượt. Vẫn lỗi → `502 AI_DRAFT_FAILED`. Mỗi lần gọi có thể thêm 1 request khi nhà cung cấp trả 5xx nhanh (xem `503 AI_UNAVAILABLE` dưới), nên một bản nháp gửi tối đa 4 request HTTP tới nhà cung cấp;
5. Photon tra từng điểm bằng `searchQuery` (bias theo tâm điểm đến, tối đa 5 ứng viên) và lấy **ứng viên đầu tiên nằm trong bán kính** (bước 6), không phải kết quả đầu tiên (E1 lần 2: "Đại Nội Huế" đúng nằm thứ 3). Không có ứng viên nào trong bán kính (hoặc không có ứng viên) thì tra thêm bằng `name`. Vẫn không có ứng viên trong bán kính → giữ ứng viên đầu tiên tìm được để báo `TOO_FAR`; không có ứng viên nào → `NOT_FOUND`;
6. bỏ điểm không tìm thấy (`NOT_FOUND`) hoặc ngoài bán kính điểm đến (`TOO_FAR`). Bán kính = nửa đường chéo `extent` của điểm đến + 20 km, kẹp trong 80–150 km (Wave F F-D10, 2026-11-18; trước đó 30–150 km); điểm đến không có `extent` dùng sàn 80 km (ví dụ thành phố là node OSM, như Đà Lạt), trừ khi điểm đến là **vùng** không có `extent` thì sàn 150 km (`REGION_WITHOUT_EXTENT_FLOOR_KM`, E1 lần 2: Hà Giang). Không còn điểm nào → lỗi (Wave F, xem dưới; trước Wave F: còn < 50% → `502`). Ngày bị lọc hết vẫn giữ với `items` rỗng và nằm trong `emptyDays`.

Wave E (plan 34): `geocodeCandidates` dùng **LocationIQ** (`LOCATIONIQ_API_KEY`, mặc định `https://eu1.locationiq.com`) khi có key và chưa chạm trần 4.500 request/ngày; LocationIQ lỗi, không có kết quả (404), hoặc (với `withinKm`) không có kết quả nào trong bán kính quanh bias thì thử **Photon** cho đúng điểm đó. Không có key → chỉ Photon như trước. `searchPlaces` và `suggestDestinations` vẫn chỉ dùng Photon. Ở bước 5 `withinKm` = bán kính điểm đến. Lỗi và mã trả về không đổi.

Wave G (plan 36 §4.1): gợi ý điểm đến (`suggestDestinations`, `GET /api/v1/destinations/suggest`) chỉ nhận thành phố/thị trấn, tỉnh/bang/nước, ranh giới hành chính và ranh giới cũ (`boundary=historic`), đảo, quần đảo, vịnh; bỏ phường/xã (trừ khi chỉ còn chúng), sân bay, và (khi gõ ≥ 3 ký tự) tên không chứa chữ đã gõ (bỏ dấu, không phân biệt hoa thường, bỏ khoảng trắng); các ứng viên cùng một nơi (cùng tên gốc sau khi bỏ "Province", "City", "Tỉnh", …, cách ≤ 80 km hoặc nằm trong khung của nhau) gộp thành một dòng với `extent` rộng nhất. Shape `DestinationSuggestionDto` không đổi.

Wave F (plan 35): mỗi điểm dừng được hỏi LocationIQ tối đa ba cách, theo thứ tự và chỉ khi cách trước không cho kết quả dùng được (404, rỗng, hoặc mọi kết quả ngoài bán kính): `searchQuery`, rồi tên gốc kèm điểm đến `"<name>, <điểm đến>"`, rồi chỉ `<name>`; sau đó mới tới Photon theo `searchQuery`. Mỗi request lấy một ô của `geocodePacer` (≥ 550 ms) và một lượt của trần 4.500/ngày. Photon ở vai dự phòng có timeout 3 s (5 s khi là nguồn duy nhất) và cầu dao theo instance: 2 lỗi liên tiếp thì bỏ qua Photon 60 s ở những chỗ có nguồn khác; `searchPlaces` không bị cầu dao chặn. `suggestDestinations` hỏi Photon trước; Photon lỗi hoặc cầu dao đang mở thì hỏi LocationIQ `/v1/autocomplete` (`accept-language=en`, chỉ thành phố/vùng), cả hai lỗi mới `503`. Khi người dùng gõ điểm đến tự do (không chọn gợi ý), bán kính dùng `extent` rộng nhất trong các ứng viên vùng/thành phố chứa điểm đã chọn ("Hà Giang": thành phố 30 km → tỉnh, trần 150 km). Bỏ ngưỡng 50%: còn ≥ 1 điểm thì trả `200` với danh sách `dropped`; 0 điểm thì `503 GEOCODING_UNAVAILABLE` nếu có lookup hỏng vì hạ tầng (Photon lỗi hoặc bị cầu dao bỏ qua), không thì `502 AI_DRAFT_FAILED`. Route, DTO và mã lỗi không đổi.

Mọi request geocoder của một bản nháp (bước 3, 5 và lần tra lại bằng `name`) đi tuần tự, bắt đầu cách nhau ≥ `GEOCODE_PACING.intervalMs` = 550 ms (Wave E; trước đó 500 ms) (giãn cách tính theo từng bản nháp). Cả bản nháp có hạn chót `DRAFT_DEADLINE.ms` = 270 s tính từ lúc bắt đầu: không request Photon nào bắt đầu sau hạn, khi đó trả `503 GEOCODING_UNAVAILABLE`.

**Response:** `200` `PlanDraftDto`:

```json
{
  "title": "3 ngày Đà Lạt: cafe và thiên nhiên",
  "destination": "Đà Lạt",
  "durationDays": 3,
  "snapshot": {
    "schemaVersion": 1,
    "notes": "…",
    "places": [
      {
        "key": "place_1",
        "name": "Hồ Xuân Hương",
        "address": "Phường 1, Đà Lạt, Lâm Đồng, Việt Nam",
        "latitude": 11.94508,
        "longitude": 108.44872,
        "category": "lake"
      }
    ],
    "days": [
      {
        "dayIndex": 1,
        "notes": "Trung tâm thành phố",
        "items": [{ "placeKey": "place_1", "order": 0, "startTime": "07:00", "notes": "… Khoảng 90 phút." }]
      }
    ]
  },
  "dropped": [{ "dayIndex": 2, "name": "Quán X", "reason": "NOT_FOUND" }],
  "emptyDays": [],
  "interestCoverage": { "cafe": 2, "nature": 4 },
  "generatedAt": "2026-10-25T09:00:00.000Z"
}
```

**Errors:**

- `400 VALIDATION_ERROR` / `400 INVALID_JSON`: body sai; `413 REQUEST_TOO_LARGE`: body > 16 KiB;
- `401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`, `403 INVALID_ORIGIN`;
- `422 DESTINATION_NOT_FOUND`: Photon không có kết quả cho điểm đến;
- `429 RATE_LIMITED` + `Retry-After`;
- `502 AI_DRAFT_FAILED`: output bị cắt (`finish_reason = length`, không gọi lại), model từ chối (`refusal` / `content_filter`), JSON/schema lỗi cả 2 lần, hoặc không còn điểm nào mà không có lỗi geocoder (Wave F; trước đó: còn < 50% điểm);
- `503 AI_UNAVAILABLE`: thiếu `AI_API_KEY`, nhà cung cấp trả 429, lỗi kết nối/timeout (90 s mỗi lần gọi), hoặc status ≥ 500 hai lần liền (lần đầu trả về trong 10 s thì gọi lại 1 lần sau 2 s; 5xx chậm hơn không gọi lại). SDK không tự thử lại (`AI_SDK_MAX_RETRIES = 0`);
- `503 GEOCODING_UNAVAILABLE`: geocoder lỗi (Wave E: LocationIQ rồi cả Photon dự phòng đều lỗi, hoặc không có key mà Photon lỗi; khi tra điểm đến hoặc tra từng điểm), không còn điểm nào trong khi Photon dự phòng lỗi hoặc bị cầu dao bỏ qua (Wave F), hoặc bản nháp chạm hạn chót 270 s;
- cấu hình `AI_*` sai và lỗi khác của nhà cung cấp (ví dụ 400/401 do cấu hình sai) → `500 INTERNAL_ERROR` và được log.

`export const maxDuration = 300`. Server không log `destination`, `note`, prompt hay output của AI.

**Tiến độ dạng stream (Wave G, plan 36 G-D8).** Request có `Accept: application/x-ndjson` nhận `200` với `content-type: application/x-ndjson; charset=utf-8`, mỗi dòng một sự kiện JSON: `{ type: "destination" }`, `{ type: "ai", stops }`, `{ type: "places", checked, total }` (mỗi điểm đã tra), rồi `{ type: "done", draft: PlanDraftDto }` hoặc `{ type: "error", status, code, message }` với đúng status/code/message của câu trả lời JSON (lỗi ngoài dự kiến → `500 INTERNAL_ERROR`, được log). Lỗi trước khi bắt đầu (origin, đăng nhập, body, rate limit, thiếu `AI_API_KEY`) vẫn là câu trả lời JSON thường, kể cả khi đã xin stream. Không có header đó → một JSON `PlanDraftDto` như trước.

---

## Ảnh của Trip (Đợt D, plan 33)

Tối đa **10 ảnh** mỗi Trip. Từ plan 41 L21 **mọi thành viên được tải ảnh**; MEMBER chỉ sửa/xóa ảnh của mình (`403 FORBIDDEN` với ảnh người khác), OWNER quản lý mọi ảnh và thứ tự (người không phải thành viên của Trip có thật nhận `403 FORBIDDEN`, Trip không tồn tại `404 TRIP_NOT_FOUND`, khách `401`, sai origin `403`).

- `GET /trips/:tripId/photos` → `200 TripPhotoDto[]` theo `position`: `{ id, url, width, height, caption, position, createdAt, mine, addedBy, shareable, blocked }`. Không có `storageKey` hay id người tải (`addedBy` là tên hiển thị).
- `POST /trips/:tripId/photos?width=&height=`: body là **byte ảnh** (`Content-Type: image/webp` hoặc `image/jpeg`, ≤ 1,5 MB, kích thước 1–4096 do trình duyệt đo sau khi thu nhỏ). Thứ tự xử lý: same-origin → user → kho ảnh có (`503 PHOTO_STORAGE_UNAVAILABLE`, **không đếm hạn mức**) → query hợp lệ (`400`) → hạn mức user (20/giờ, 40/ngày; `429` + `Retry-After`) → hạn mức chung 60/ngày (chỉ đếm khi hạn mức user qua) → đọc body có giới hạn (`413`) → service: là thành viên, loại file (`415 PHOTO_UNSUPPORTED_TYPE`), byte khớp loại, **không còn EXIF/XMP** và kích thước hợp lệ (`400 PHOTO_INVALID`), chưa đủ 10 ảnh (`409 PHOTO_LIMIT_REACHED`), tổng dung lượng ≤ 900 MB (`503 PHOTO_STORAGE_FULL`) → lưu file → ghi dòng (khóa Trip; nếu ghi lỗi thì xóa file) → `201 TripPhotoDto`. `maxDuration = 30`.
- `PATCH /trips/:tripId/photos/:photoId`: `{ caption?: string | null, shareable?: boolean }` (strict, ít nhất một field; caption trim, "" → null, ≤ 80 ký tự); `404 PHOTO_NOT_FOUND` cho ảnh không thuộc Trip. `shareable: true` chỉ người tải ảnh được bật (`403`), có hiệu lực ở lần publish kế tiếp; `false` thì người tải hoặc OWNER, gỡ khỏi trang công khai ngay. Ảnh admin đã gỡ → `409 PHOTO_BLOCKED`.
- `PUT /trips/:tripId/photos/order`: `{ photoIds: string[] }` phải đúng bằng tập ảnh hiện có (`409 PHOTO_ORDER_MISMATCH`), id trùng `400`; trả danh sách mới. Không đổi thứ tự công khai.
- `DELETE /trips/:tripId/photos/:photoId` → `204`: xóa dòng, dồn `position` và `publishedPosition`, sau commit mới xóa file (lỗi xóa file chỉ log). Có hiệu lực ngay trên trang công khai.
- `GET /api/v1/dev-photos/[...key]`: chỉ phục vụ file của driver `local` (dev và E2E, `PHOTO_STORAGE_DRIVER=local`); `404` ở mọi trường hợp khác, luôn `404` ở production.

Công khai: `POST /trips/:tripId/publication` đánh số `publishedPosition` dày từ 0 cho các ảnh `shareable` theo `position` (ảnh khác về null) và trả `publishedPhotoIds`. `GET /public-plans` có `coverPhoto` (ảnh công khai đầu tiên hoặc null); `GET /public-plans/:id` có `photos: { url, width, height, caption }[]`. Trip DTO có `coverPhoto` (ảnh `position = 0`). Bản clone không có ảnh.


## `POST /api/v1/assistant/chat`

Trợ lý AI (Wave C, plan 32): hỏi đáp du lịch và cách dùng TripShare, trả lời **streaming**. Lượt hỏi đáp trọn vẹn được lưu vào lịch sử của người hỏi (plan 41 L24).

**Request:** `assistantChatRequestSchema` (`community/domain/assistant.ts`), strict: `messages` 1–10 phần tử (`user` ≤ 1000 ký tự, `assistant` ≤ 8000; tin cuối phải là `user`), `tripId` tùy chọn, `conversationId` tùy chọn (cuộc đang viết tiếp; id không phải của mình thì tạo cuộc mới). Body tối đa 96 KB (`413`).

**Thứ tự xử lý:** same-origin (`403`) → user ACTIVE (`401`/`403`) → body hợp lệ (`400`) → có provider AI (`503` "The assistant is temporarily unavailable. Try again later.", không đếm hạn mức) → nếu có `tripId`: đọc Trip bằng `getTripForUser`/`listPlaces`/`getMaterializedItinerary` (`403 FORBIDDEN`, `404 TRIP_NOT_FOUND`, **trước** hạn mức và trước khi gọi AI) → hạn mức theo user (15/giờ, 50/ngày; `429` + `Retry-After`) → trần chung 150/ngày (chỉ đếm khi hạn mức user qua) → gọi AI.

**Response 200:** `application/x-ndjson; charset=utf-8`, `cache-control: no-store`, `x-content-type-options: nosniff`, `maxDuration = 120`. Mỗi dòng một JSON theo thứ tự `delta*` → `places?` → `saved?` → `done` | `error` (`{"type":"saved","conversationId"}`; không có khi lưu lỗi, trả lời vẫn trọn vẹn): `{"type":"delta","text"}`, `{"type":"places","places":[{name,address,latitude,longitude,category,mapUrl,alreadyInTrip?}]}`, `{"type":"error","code":"AI_UNAVAILABLE","message"}`. Địa điểm là marker `[[Tên|Khu vực]]` AI viết, được server tìm trên Photon tuần tự (cách nhau 500 ms, ngân sách 8 giây, tối đa 5), chỉ giữ kết quả có **tên khớp** với tên AI nhắc (`placeNamesMatch`); không khớp thì bỏ thẻ. Khi có `tripId`, `alreadyInTrip` đánh dấu địa điểm Trip đã có (cùng tên chuẩn hóa hoặc ≤ 75 m). Provider từ chối trước khi stream → `503 AI_UNAVAILABLE` JSON thường; lỗi giữa chừng hoặc trả lời rỗng → một dòng `error` rồi đóng.

Dữ liệu Trip gửi cho AI: tên, điểm đến, ngày, địa điểm (tên, địa chỉ, loại, tọa độ), các ngày và mục lịch, ghi chú cắt 200 ký tự, tối đa 12.000 ký tự. Không bao giờ gửi chi phí, thành viên, bình luận, email hay id.

### Lịch sử trò chuyện (plan 41 L24)

User ACTIVE; chỉ thấy của mình, id của người khác trả `404 CONVERSATION_NOT_FOUND` như không tồn tại. `cache-control: no-store`; DELETE cần same-origin.

- `GET /api/v1/assistant/conversations` → `{ conversations: { id, title, updatedAt }[] }`, mới nhất trước, tối đa 30.
- `DELETE /api/v1/assistant/conversations` → `204`: xóa tất cả.
- `GET /api/v1/assistant/conversations/:id` → `{ id, title, tripId, updatedAt, messages: { role, content, places }[] }`.
- `DELETE /api/v1/assistant/conversations/:id` → `204`.

## `POST /api/v1/plan-drafts/trips`

AI-01: tạo private Trip mới từ bản nháp (`PlanDraftDto.snapshot`) mà client nhận từ `POST /api/v1/plan-drafts`. Server không lưu bản nháp, nên client gửi lại snapshot và server kiểm lại toàn bộ.

**Permission:** authenticated user có `User.status = ACTIVE`; same-origin (`403 INVALID_ORIGIN`).

**Rate limit:** `RATE_LIMITS.planDraftCreate`, 20 request/giờ/user, đếm sau khi xác thực và trước khi đọc body.

**Request:** `createTripFromDraftSchema` (`src/modules/community/domain/plan-draft.ts`), strict. Body tối đa **256 KiB** (`maxBytes` riêng của route khi gọi `parseJsonBody`; bản nháp 7 ngày có ghi chú khoảng 20–50 KB, vượt giới hạn chung 16 KiB). Các route khác giữ 16 KiB.

```json
{
  "title": "3 ngày ở Đà Lạt",
  "destination": "Đà Lạt",
  "snapshot": { "schemaVersion": 1, "notes": "…", "places": [], "days": [] },
  "startDate": "2026-06-10",
  "name": "Đà Lạt với nhóm",
  "currency": "VND"
}
```

`title` (1–160) và `destination` (1–120) bắt buộc. `startDate` bắt buộc; `name` optional, mặc định `title`; `currency` optional, mặc định `VND`. `snapshot` theo `planDraftSnapshotSchema`: `publicPlanSnapshotV1Schema` + 1–7 ngày đánh số 1..N, ≤ 60 place với key duy nhất, ≤ 8 item mỗi ngày đánh `order` 0..n-1, mỗi `placeKey` phải có trong `places`, giới hạn độ dài name/address/category và notes (trip ≤ 4000, ngày ≤ 500, item ≤ 1000). Một ngày có `items` rỗng là hợp lệ. Server tính `endDate = startDate + (số ngày - 1)`.

Trip được tạo atomically giống clone (Trip `planMode = EDIT`, OWNER TripMember, Place/Itinerary/ItineraryItem IDs mới, YjsDocument khớp read model, `notes` toàn trip vào Yjs `root.notes`), nhưng `description = null`, `coverKey = null` (marble) và không có `sourcePublicPlanId`/`sourceAuthorId`/`sourceAuthorNameSnapshot`. Trip không giữ liên kết nào tới bản nháp.

**Response:** `201 Created`, cùng hình dạng với `POST /api/v1/trips` (Trip DTO, `currentUserRole = "OWNER"`, `attribution = null`).

**Errors:** `400 VALIDATION_ERROR` / `400 INVALID_JSON`, `401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`, `403 INVALID_ORIGIN`, `413 REQUEST_TOO_LARGE` (body > 256 KiB), `429 RATE_LIMITED` (có `Retry-After`). Lỗi validation không ghi gì vào database.

---

# 12. Route summary

## Trips & members

| Method | Route                                   | Permission    |
| ------ | --------------------------------------- | ------------- |
| GET    | `/api/v1/trips`                         | Authenticated |
| POST   | `/api/v1/trips`                         | Authenticated |
| GET    | `/api/v1/trips/:tripId`                 | Trip member   |
| PATCH  | `/api/v1/trips/:tripId`                 | OWNER         |
| PATCH  | `/api/v1/trips/:tripId/plan-mode`       | OWNER         |
| PUT    | `/api/v1/trips/:tripId/cover`           | ACTIVE OWNER  |
| DELETE | `/api/v1/trips/:tripId`                 | OWNER         |
| GET    | `/api/v1/trips/:tripId/members`         | Trip member   |
| POST   | `/api/v1/trips/:tripId/invites`         | OWNER         |
| POST   | `/api/v1/invites/accept`                | Authenticated |
| DELETE | `/api/v1/trips/:tripId/members/:userId` | OWNER         |
| POST   | `/api/v1/trips/:tripId/leave`           | MEMBER only   |

## Plan

| Method | Route                                                          | Permission                                      |
| ------ | -------------------------------------------------------------- | ----------------------------------------------- |
| GET    | `/api/v1/trips/:tripId/places`                                 | Trip member                                     |
| POST   | `/api/v1/trips/:tripId/places`                                 | OWNER or MEMBER+EDIT                            |
| GET    | `/api/v1/trips/:tripId/places/:placeId`                        | Trip member                                     |
| GET    | `/api/v1/trips/:tripId/place-search`                           | ACTIVE Trip member, any `planMode`              |
| PATCH  | `/api/v1/trips/:tripId/places/:placeId`                        | OWNER or MEMBER+EDIT                            |
| DELETE | `/api/v1/trips/:tripId/places/:placeId`                        | OWNER or MEMBER+EDIT                            |
| GET    | `/api/v1/trips/:tripId/places/:placeId/comments`               | Trip member                                     |
| POST   | `/api/v1/trips/:tripId/places/:placeId/comments`               | Trip member                                     |
| DELETE | `/api/v1/trips/:tripId/places/:placeId/comments/:commentId`    | Comment creator                                 |
| GET    | `/api/v1/trips/:tripId/itinerary`                              | Trip member                                     |
| POST   | `/api/v1/trips/:tripId/realtime-auth`                          | Trip member; server derives realtime permission |
| POST   | `/api/v1/trips/:tripId/itineraries/:itineraryId/route-preview` | Trip member; stretch goal                       |

## Expense Tracking

| Method | Route                                                  | Permission                                  |
| ------ | ------------------------------------------------------ | ------------------------------------------- |
| GET    | `/api/v1/trips/:tripId/expenses`                       | Trip member                                 |
| POST   | `/api/v1/trips/:tripId/expenses`                       | Trip member                                 |
| GET    | `/api/v1/trips/:tripId/expenses/:expenseId`            | Trip member                                 |
| PATCH  | `/api/v1/trips/:tripId/expenses/:expenseId`            | Expense creator                             |
| DELETE | `/api/v1/trips/:tripId/expenses/:expenseId`            | Expense creator                             |
| GET    | `/api/v1/trips/:tripId/settlement`                     | Trip member                                 |
| POST   | `/api/v1/trips/:tripId/settlement/payments`            | Trip member; payer or payee of the transfer |
| DELETE | `/api/v1/trips/:tripId/settlement/payments/:paymentId` | Trip member; payer or payee of the payment  |

## Community

| Method | Route                                      | Permission                                               |
| ------ | ------------------------------------------ | -------------------------------------------------------- |
| POST   | `/api/v1/trips/:tripId/publication`        | ACTIVE OWNER; first publish/republish                    |
| GET    | `/api/v1/trips/:tripId/publication`        | ACTIVE OWNER; gồm trạng thái ẩn                          |
| DELETE | `/api/v1/trips/:tripId/publication`        | ACTIVE OWNER; soft unpublish                             |
| GET    | `/api/v1/public-plans`                     | Public                                                   |
| GET    | `/api/v1/public-plans/:publicPlanId`       | Public                                                   |
| POST   | `/api/v1/public-plans/:publicPlanId/clone` | Authenticated ACTIVE user                                |
| PUT    | `/api/v1/public-plans/:publicPlanId/like`  | Authenticated ACTIVE user; same-origin                   |
| DELETE | `/api/v1/public-plans/:publicPlanId/like`  | Authenticated ACTIVE user; same-origin                   |
| POST   | `/api/v1/public-plans/:publicPlanId/views` | Public; same-origin; luôn `204`                          |
| GET    | `/api/v1/public-plans/:publicPlanId/comments` | Public                                                |
| POST   | `/api/v1/public-plans/:publicPlanId/comments` | Authenticated ACTIVE user; same-origin                |
| DELETE | `/api/v1/public-plans/:publicPlanId/comments/:commentId` | ACTIVE comment author or plan author; soft delete |
| POST   | `/api/v1/plan-drafts`                      | Authenticated ACTIVE user; same-origin; cần `AI_API_KEY` |
| POST   | `/api/v1/plan-drafts/trips`                | Authenticated ACTIVE user; same-origin                   |
| POST   | `/api/v1/assistant/chat`                                 | Authenticated ACTIVE user; same-origin; cần `AI_API_KEY` |
| GET, DELETE | `/api/v1/assistant/conversations` và `/:id`          | Authenticated ACTIVE user, chỉ dữ liệu của mình; DELETE same-origin |
| GET    | `/api/v1/trips/:tripId/photos`                           | Thành viên Trip                                          |
| POST   | `/api/v1/trips/:tripId/photos?width=&height=`            | Thành viên; same-origin; cần kho ảnh (`BLOB_READ_WRITE_TOKEN`) |
| PATCH  | `/api/v1/trips/:tripId/photos/:photoId`                  | OWNER hoặc người tải ảnh; same-origin |
| PUT    | `/api/v1/trips/:tripId/photos/order`                     | OWNER; same-origin                                       |
| DELETE | `/api/v1/trips/:tripId/photos/:photoId`                  | OWNER hoặc người tải ảnh; same-origin |

---

# 13. Những route cố ý không có trong v1

### Không có REST write CRUD cho `ItineraryItem`

Không có:

```text
POST   /itinerary-items
PATCH  /itinerary-items/:id
DELETE /itinerary-items/:id
```

Lý do: Yjs là authoritative write path.

### Không có update comment

Không có:

```text
PATCH /comments/:commentId
```

Comment chỉ create/delete. Điều này áp dụng cả cho bình luận trên plan công khai (Đợt B); không có route báo cáo.

### Không có settlement persistence

Không có:

```text
POST /settlements
PATCH /settlements/:id
```

Settlement tính live.

### Không có invitation CRUD

Không có bảng invitation nên không có:

```text
GET    /invites
DELETE /invites/:id
```

Signed token chỉ được issue và accept.

### Không có notification/activity API

Thông báo member leave được hoãn sang phiên bản sau.

---

# 14. Invariants service layer phải enforce

Các invariant quan trọng mà Route Handler không nên tự implement rải rác:

1. `Trip.createdBy` luôn tương ứng với `TripMember(role = OWNER)`.
2. OWNER không được leave trip ở v1.
3. Chỉ OWNER đổi `planMode`, invite/remove member và delete trip.
4. `planMode` chỉ ảnh hưởng Plan; không ảnh hưởng Expense Tracking.
5. MEMBER ở `VIEW` không được ghi itinerary/place/Yjs nhưng vẫn được comment và route-preview.
6. OWNER luôn được ghi Plan bất kể `planMode`.
7. Comment không edit; chỉ creator được delete.
8. `Expense.createdBy` được lấy từ session và chỉ creator được update/delete.
9. `Expense.paidBy` có thể khác `Expense.createdBy`.
10. `paidBy` và mọi user trong split phải là member của trip.
11. EQUAL/PERCENTAGE/CUSTOM phải normalize thành `ExpenseSplit.amount`.
12. PERCENTAGE tổng bằng 100%; CUSTOM tổng amount bằng Expense.amount.
13. `paidBy` không bắt buộc xuất hiện trong splits.
14. Settlement luôn tính live; chỉ `SettlementPayment` (giao dịch đã trả đủ) được lưu. Chỉ payer/payee (member hiện tại, `ACTIVE`) được tạo/xóa payment; payment không được publish hoặc clone.
15. Collaborative itinerary writes chỉ đi qua Yjs/Liveblocks.
16. ~~Route optimization chỉ preview; Apply cập nhật Yjs từ client nếu user có write permission.~~ Đã bỏ 2026-10-25 (plan 29 D10).
17. `Trip.startDate <= Itinerary.date <= Trip.endDate`.
18. Mỗi trip chỉ dùng một currency trong v1.
19. Mọi protected route phải xác nhận current User vẫn có `status = ACTIVE` trước khi authorization.
20. Chuyển sang `DELETED` phải atomically đổi status, tombstone email, invalidate AuthToken và unlink/delete OAuth Account; chuyển sang `BANNED` phải giữ nguyên email/OAuth identity và invalidate token.
21. Public read chỉ dùng `PublicPlan` snapshot và không cấp quyền vào Trip/Yjs nguồn.
22. Publish phải loại Expense, ExpenseSplit, SettlementPayment, TripMember, private Comment và private auth/realtime state.
23. Clone tạo entity/ID/YjsDocument độc lập; thay đổi clone không mutate PublicPlan hoặc Trip nguồn.
24. Một Trip nguồn có tối đa một `PublicPlan`; republish giữ ID và thay snapshot.
25. Explore/detail/clone chỉ đọc `PUBLISHED`; public request tới hidden plan trả `404`.
26. Explore latest dùng cursor `(publishedAt, id)`, mặc định 20 và tối đa 50 item.
27. PublicPlan chỉ lưu relative day; optional `startTime` dùng `HH:mm` và không chứa ngày nguồn.
28. Hard-delete Trip nguồn phải atomically unpublish publication và null `sourceTripId` trước khi cascade; disable author phải unpublish mọi publication của author.
29. Mọi Trip có `destination` non-empty; clone lấy giá trị này từ `PublicPlan.destination`.
30. Calendar dates dùng `YYYY-MM-DD`/PostgreSQL `DATE`; không dùng UTC-midnight timestamp.
31. Place active còn được authoritative itinerary hiện hành tham chiếu trả `409 PLACE_IN_USE`; từ M4, DELETE archive row thay vì physical delete và không mutate Yjs. Archived same-Trip reference là tombstone hợp lệ; missing/cross-Trip reference invalid. FK read model vẫn dùng Restrict cho physical deletion.
