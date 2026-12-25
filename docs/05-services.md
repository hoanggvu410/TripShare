# TripShare — Service Layer

Tài liệu này định nghĩa service layer cho TripShare v1.

Nguồn tham chiếu:
- `docs/01-overview-final.md`
- `docs/02-erd-final.md`
- `docs/03-api-routes.md`
- `docs/04-auth-permissions.md`

Mục tiêu:
- tách business logic khỏi Next.js Route Handlers;
- xác định rõ trách nhiệm của từng service;
- xác định transaction boundary;
- xác định service nào được truy cập Prisma, Liveblocks và Yjs;
- tránh đưa HTTP-specific logic hoặc UI logic vào service;
- giữ kiến trúc đủ đơn giản cho quy mô 20–30 user nhưng có đường mở rộng rõ ràng.

---

# 1. Kiến trúc tổng quát

TripShare v1 dùng kiến trúc:

```text
Client
  ↓
Next.js Route Handler
  ↓
Service Layer
  ↓
Prisma / PostgreSQL
Liveblocks / Yjs
External providers
```

Không có Repository layer trong v1.

```text
Route Handler
    ↓
Service
    ↓
Prisma
    ↓
PostgreSQL
```

Lý do:
- quy mô nhỏ;
- business domain chưa đủ phức tạp để cần thêm abstraction;
- Prisma đã cung cấp một data-access abstraction đủ mạnh;
- tránh tạo thêm boilerplate chỉ để bọc lại các Prisma query.

Nếu sau này hệ thống lớn hơn, Repository layer có thể được thêm khi có nhu cầu:
- thay đổi data source;
- query logic phức tạp và tái sử dụng nhiều;
- cần mock data-access độc lập;
- cần cache/query abstraction riêng.

---

# 2. Không có caching layer trong v1

TripShare v1 không dùng:

```text
Redis
application cache
distributed cache
```

Các dữ liệu authorization/business quan trọng được đọc trực tiếp từ PostgreSQL:

```text
User.status
TripMember.role
Trip.planMode
Expense.createdBy
Comment.userId
```

Điều này giúp tránh stale permission.

Ví dụ:

```text
OWNER remove MEMBER
        ↓
TripMember bị xóa
        ↓
request tiếp theo query DB
        ↓
MEMBER mất quyền ngay
```

Với quy mô 20–30 user, direct database queries là đủ.

Ngoại lệ duy nhất (FEAT-01): `placeSearchService` gọi Photon bằng Next `fetch` với `next: { revalidate: 86400 }`, nên Next Data Cache giữ response Photon `200` cho cùng URL tối đa một ngày. Cache này chỉ chứa dữ liệu bản đồ công khai, không chứa dữ liệu authorization/business; quyền vẫn đọc trực tiếp từ PostgreSQL trước mỗi lần tìm kiếm. Không thêm Redis hay bảng cache.

Caching chỉ được cân nhắc khi có nhu cầu thực tế như:
- traffic lớn;
- repeated expensive queries;
- distributed rate limiting;
- job queue;
- session revocation store;
- analytics/read-heavy workload.

---

# 3. Route Handler responsibility

Route Handler chỉ chịu trách nhiệm HTTP-level.

Ví dụ:

```text
request
  ↓
parse params/body
  ↓
validate request shape
  ↓
resolve authenticated user
  ↓
call service
  ↓
map result/domain error → HTTP response
```

Route Handler không chứa business logic như:
- permission matrix;
- membership rules;
- expense split calculation;
- settlement algorithm;
- Yjs synchronization;
- trip creation transaction.

---

# 4. Validation strategy

Validation chia thành hai lớp.

## Route-level validation

Dùng Zod để validate format/schema của request.

Ví dụ:
- field bắt buộc;
- string/number/enum;
- ISO date;
- decimal string;
- array shape.

Ví dụ:

```text
amount phải là decimal string
splitType ∈ EQUAL | PERCENTAGE | CUSTOM
mode ∈ VIEW | EDIT
```

## Service-level validation

Service validate business rules.

Ví dụ:

```text
startDate <= endDate
Trip destination phải non-empty
User phải thuộc Trip
PERCENTAGE tổng = 100
CUSTOM tổng = Expense.amount
MEMBER + VIEW không được sửa Plan
Expense chỉ createdBy được sửa
```

Rule:

```text
Zod = input shape
Service = domain/business correctness
```

---

# 5. Service return convention

Service không trả:

```text
Response
NextResponse
HTTP status code
```

Service chỉ:
- trả domain data;
- hoặc throw/return domain error.

Route Handler map domain error sang HTTP.

Ví dụ:

```text
expenseService.updateExpense()
        ↓
throw NOT_RESOURCE_OWNER
        ↓
Route Handler
        ↓
403
```

Điều này giúp service:
- không phụ thuộc HTTP;
- dễ unit test;
- có thể tái sử dụng từ server action/background process sau này.

---

# 6. Service implementation style

Service dùng function-based API.

Ví dụ:

```ts
createTrip()
updateTrip()
deleteTrip()

createExpense()
updateExpense()
deleteExpense()
```

Không dùng class-style:

```ts
new TripService()
```

Lý do:
- ít state nội bộ;
- phù hợp functional TypeScript;
- đơn giản với Next.js;
- dễ test;
- giảm boilerplate.

---

# 7. Service catalog

TripShare v1 gồm:

```text
authService
emailService
tripService
memberService
placeService
placeSearchService
commentService
itineraryService
realtimeService
itinerarySyncService
expenseService
settlementService
settlementPaymentService
routeOptimizationService
publicPlanService
clonePlanService
planDraftTripService
planDraftService
```

Các service được chia theo domain/responsibility thay vì gộp thành một `planService` lớn.

## Vị trí trong code (REF-01)

Từ REF-01, service nằm trong `src/modules/<module>/server/` và được module khác/`src/app` import qua `@/modules/<module>/server` (xem `docs/plans/21-ref-01-modular-monolith-plan.md`). Không có repository layer; service vẫn gọi Prisma trực tiếp.

| Module | Services |
|---|---|
| `collaboration` | `realtime-service`, `realtime-lock`, `permission-cutover-service`, Liveblocks client |
| `identity` | `auth-service`, `email-service`, credentials crypto, NextAuth adapter; request/session helpers qua `@/modules/identity/session` |
| `trips` | `trip-service`, `member-service`, `trip-currency-guard`, invite token |
| `expenses` | `expense-service`, `expense-locks`, `settlement-service`, `settlement-payment-service` |
| `planning` | `place-service`, `place-search-service`, `comment-service`, `itinerary-service`, `itinerary-sync-service`, `date-change-service`, `date-intent-service`, `plan-access`, `plan-materialization` |
| `community` | `public-plan-service`, `clone-plan-service`, `snapshot-trip`, `plan-draft-trip-service`, `plan-draft-service`, `plan-draft-prompt`, `ai-client` (AI-01; `community` gọi `planning` qua `geocodeCandidates`) |

---

# 8. authService

## Responsibility

Quản lý account lifecycle:

```text
register
Google OAuth account resolution/linking
email verification
login-related account checks
forgot/reset password
soft delete User
ban/account state checks
```

Authentication session/JWT integration có thể nằm ở Auth.js configuration, nhưng các business rule về User phải đi qua `authService`.

## Functions dự kiến

```ts
registerWithEmail()
verifyEmail()
resolveGoogleAccount()
requestPasswordReset()
resetPassword()
softDeleteUser()
assertActiveUser()
issueAuthToken()
consumeAuthToken()
```

## Register Email/Password

Flow:

```text
validate input
   ↓
check email availability
   ↓
hash password
   ↓
create User
   ↓
issue verification token
   ↓
send verification email
```

User chưa verify email không được login.

`issueAuthToken()` tạo random raw token, lưu cryptographic hash cùng `userId`, `type`, `expiresAt`, rồi chỉ trả raw token cho email-delivery boundary. Không log hoặc persist raw token.

Commit User/AuthToken trước khi gọi Resend; không giữ database transaction mở qua network request. Nếu gửi thất bại, trả delivery error có thể retry và cho phép user yêu cầu link mới.

Password hash/verify dùng Argon2id. Baseline là `m = 19456 KiB`, `t = 2`, `p = 1`; benchmark trên Vercel runtime trước production và lưu encoded hash chứa algorithm parameters để có thể nâng cost về sau.

M1 có thể enforce resend/reset cooldown bằng DB state; edge/provider rate limiting là production hardening và không chặn local/test development. Không thêm Redis, worker hoặc queue chỉ cho auth rate limiting.

## Google OAuth

Nếu verified Google email:
- chưa tồn tại → tạo User;
- trùng ACTIVE email/password account → link cùng User;
- trùng BANNED email → từ chối;
- DELETED account đã tombstone email nên email gốc có thể tạo User mới.

Google provider identity được lưu trong Auth.js `Account`; unique `(provider, providerAccountId)` ngăn link trùng. JWT session không tạo `Session` row.

`User.name` nullable. Nếu provider không trả name, service không fabricate persisted name từ email; UI/DTO layer dùng safe display fallback khi cần.

Nếu ACTIVE local User cùng canonical email chưa verify, verified Google profile được link vào cùng User nhưng transaction phải set `passwordHash = null`, mark email verified từ provider evidence, invalidate verification/reset AuthToken cũ rồi link `Account`. Password chưa verify không được giữ usable; muốn dùng password về sau phải qua verified recovery/reset. Nếu provider identity thuộc BANNED Account thì từ chối; DELETED lifecycle đã unlink Account nên identity đó có thể tạo/link User ID mới.

## Verify email / Reset password

`consumeAuthToken()` hash raw token nhận từ request và thực hiện transaction:

```text
find AuthToken by tokenHash + expected type
→ require usedAt IS NULL and expiresAt > now
→ require User.status = ACTIVE
→ apply emailVerified or passwordHash change
→ set AuthToken.usedAt = now
```

Conditional update/transaction phải bảo đảm hai request đồng thời chỉ một request consume thành công. Token của type này không được dùng cho flow còn lại. Reset password không revoke JWT session đang tồn tại trong v1.

## Soft delete

Khi chuyển User sang:

```text
DELETED
```

service phải:
1. tạo tombstone email unique;
2. thay email gốc bằng tombstone;
3. set `status = DELETED`;
4. set `usedAt = now` cho mọi AuthToken chưa dùng của User;
5. delete/unlink mọi Auth.js `Account` thuộc User;
6. giữ nguyên User row và các foreign key lịch sử.

Các bước ghi DB trên nằm trong một transaction. Migration M1 chưa có `PublicPlan`; hook chuyển publication sang `UNPUBLISHED` chỉ được thêm trong M6 cùng bảng thật và sau đó trở thành một phần của cùng lifecycle transaction. Không tạo bảng/hook giả thuộc milestone sau chỉ để M1 pass.

Không hard delete User.

## Ban

V1 không có admin API/UI.

Ban là thao tác vận hành trực tiếp DB, trong một transaction:

```text
status = BANNED
all unused AuthToken where userId = User.id → usedAt = now
giữ nguyên email và Auth.js Account identity
```

Từ M6, transaction này đồng thời unpublish mọi `PublicPlan` của User. M1 không có bảng đó và không scaffold trước.

Email gốc vẫn giữ để ngăn đăng ký lại.

---

# 8.1 emailService

## Responsibility

Gửi verification/reset email qua Resend và giữ SDK/provider concern ngoài `authService`.

```ts
sendVerificationEmail()
sendPasswordResetEmail()
```

Input chỉ nhận recipient và link đã tạo; service không đọc/ghi Prisma, không log raw token và không chứa auth business rules. Development có thể dùng test recipient/provider mode, nhưng production phải cấu hình verified sender/domain.

---

# 9. tripService

## Responsibility

Quản lý lifecycle và metadata của Trip:

```text
create trip
get trip
list trips
update trip metadata
update planMode
update cover (M9-F5)
delete trip
```

## Functions dự kiến

```ts
createTrip()
listTripsForUser()
getTrip()
updateTrip()
updatePlanMode()
updateTripCover()
deleteTrip()
```

## createTrip()

Đây là một transaction boundary.

Input bắt buộc `name`, `destination`, `startDate`, `endDate`; `destination` là nhãn human-readable và không thay thế các `Place` của Trip. `description` và `currency` là optional. `startDate`/`endDate` là calendar-date string `YYYY-MM-DD`, được lưu PostgreSQL `DATE` và không chuyển qua UTC timestamp.

Trong một database transaction:

```text
1. create Trip
2. create TripMember(role = OWNER)
3. create YjsDocument
```

Nếu bất kỳ bước nào fail:

```text
rollback toàn bộ
```

Invariant:

```text
Trip.createdBy
==
TripMember.userId với role OWNER
```

`planMode` mặc định:

```text
EDIT
```

`currency` mặc định:

```text
VND
```

## updateTrip()

Chỉ OWNER.

Có thể sửa:
- name;
- description;
- destination;
- startDate;
- endDate;
- currency.

Đổi `currency` bị chặn (`409 TRIP_CURRENCY_LOCKED`) khi Trip đã có `Expense` hoặc `SettlementPayment`; guard `assertTripCurrencyChangeAllowed` khóa Trip `FOR UPDATE` rồi đếm cả hai bảng (trips gọi Prisma trực tiếp, không import module expenses).

Không dùng hàm này để đổi `planMode`.

`getTrip()` trả attribution `null` với Trip tạo trực tiếp. Với Trip clone, service lấy `sourceAuthorNameSnapshot` và kiểm tra trạng thái hiện tại của source PublicPlan để tính `publicLinkAvailable`; lineage không được dùng cho authorization.

## updatePlanMode()

Chỉ OWNER.

```text
VIEW
EDIT
```

Sau khi đổi mode, realtime permission của MEMBER phải phản ánh trạng thái mới.

Chi tiết connection refresh nằm trong `docs/07-realtime-sync.md`.

## updateTripCover()

M9-F5. Chỉ ACTIVE OWNER, **không phụ thuộc `planMode`**. Route `PUT /api/v1/trips/:tripId/cover` validate `{ coverKey: catalog key | null }` bằng `updateTripCoverSchema` (catalog thuần `src/shared/covers/catalog.ts`).

Trong một transaction: kiểm tra User `ACTIVE` và membership OWNER (`requireMembership(..., true)`), rồi cập nhật `Trip.coverKey` và trả Trip DTO. Service không đụng `PublicPlan`; ảnh bìa public chỉ đổi khi republish.

## deleteTrip()

Chỉ OWNER.

Trong một database transaction, service tìm publication có `sourceTripId = tripId`; nếu có, đặt `status = UNPUBLISHED` và `sourceTripId = null`, rồi xóa Trip root record. Snapshot ẩn và các Trip clone đã tạo được giữ nguyên.

Database xử lý private child data bằng FK cascade:

```text
Trip
 ↓
TripMember
Place
  ↓ Comment
Itinerary
  ↓ ItineraryItem
Expense
  ↓ ExpenseSplit
YjsDocument
```

Không tự viết logic xóa từng bảng con ở service; chỉ xử lý publication linkage trước khi xóa root.

Database cascade là source of truth cho deletion graph.

---

# 10. memberService

## Responsibility

Quản lý membership trong trip:

```text
list members
issue invite
accept invite
remove member
leave trip
```

## Functions dự kiến

```ts
listMembers()
createInviteToken()
acceptInvite()
removeMember()
leaveTrip()
```

## createInviteToken()

Chỉ OWNER.

Tạo generic signed token:

```text
tripId
expiry
signature
```

Không persist invitation record trong v1.

## acceptInvite()

Flow:

```text
verify token
   ↓
verify expiry
   ↓
check User ACTIVE
   ↓
check Trip exists
   ↓
TripMemberRemoval có và iat * 1000 <= removedAt? → 403 MEMBER_REMOVED (Đợt H)
   ↓
check not already member
   ↓
create TripMember(MEMBER) + delete TripMemberRemoval (một transaction)
```

## removeMember()

Chỉ OWNER.

Không được remove OWNER.

Chữ ký (Đợt H): `removeTripMember(ownerId, tripId, targetUserId, options: DepartureOptions)` với `DepartureOptions = { confirmBalance: boolean; readBalance: ReadMemberBalance }`. `trips` không import `expenses`: route trong `src/app` truyền `readMemberBalance` của expenses vào. Trong `authorize` của permission cutover, sau mọi kiểm tra quyền: số dư ≠ 0 mà `!confirmBalance` → `409 OUTSTANDING_BALANCE`. `readMemberBalance` đọc thường, không khóa dòng (cảnh báo chỉ để báo); tiền tệ không hỗ trợ hoặc số dư 0 → `null`.

Action:

```text
DELETE TripMember
UPSERT TripMemberRemoval(tripId, userId, removedAt = now)
```

Dữ liệu lịch sử của user không bị xóa:

```text
Expense
Comment
Place
```

vẫn giữ reference đến User.

Membership mất hiệu lực ngay từ request tiếp theo.

## leaveTrip()

Chỉ MEMBER.

OWNER không được leave vì v1 chưa có transfer ownership.

Chữ ký (Đợt H): `leaveTrip(userId, tripId, options: DepartureOptions)`, cùng cảnh báo số dư như `removeMember()`. Leave không ghi `TripMemberRemoval`.

Action:

```text
DELETE TripMember
```

Dữ liệu lịch sử vẫn giữ nguyên.

Không tạo Notification/Activity ở v1.

---

# 11. placeService

## Responsibility

CRUD Place trong Plan.

## Functions dự kiến

```ts
listPlaces()
getPlace()
createPlace()
updatePlace()
deletePlace()
```

## Permission

```text
OWNER
→ always write

MEMBER + EDIT
→ write

MEMBER + VIEW
→ read only
```

`addedBy` lấy từ authenticated user.

Client không được tự chọn `addedBy`.

M3 đã dùng relational guard tạm thời. Từ M4, `listPlaces()`/`getPlace()` và catalog chọn item chỉ expose `archivedAt IS NULL`; `updatePlace()`/`deletePlace()` resolve Place active, archived trả `404 PLACE_NOT_FOUND`. `deletePlace()` kiểm tra authoritative Yjs hiện hành dưới cùng per-Trip serialization key với sync. Nếu còn tham chiếu, trả `409 PLACE_IN_USE`; nếu không, đặt `archivedAt = now()` và trả 204, không physical delete Place, Comment hay historical User relation. DELETE không tự sửa Yjs. Archived ID không được tái sử dụng hoặc restore trong v1; tạo cùng địa điểm thật phải tạo ID mới. Stale reference về sau chỉ là known same-Trip tombstone, không phục hồi Place. FK `ItineraryItem.placeId onDelete: Restrict` vẫn bảo vệ accidental physical deletion và Trip cascade, không phải cơ chế C07 cuối cùng.

---

# 11.1 placeSearchService

## Responsibility

Tìm địa điểm theo tên qua geocoder tương thích Photon cho form thêm Place (FEAT-01 G1–G6). Không đọc hay ghi Place; không write database.

Code: `src/modules/planning/server/place-search-service.ts`, export qua `@/modules/planning/server`.

## Functions

```ts
searchPlaces(userId, tripId, query) // query đã parse bằng placeSearchQuerySchema ở route
mapPhotonResponse(body)             // thuần: FeatureCollection → tối đa 5 PlaceSearchResultDto
mapPhotonFeature(feature)           // thuần: một feature → DTO hoặc null
```

## Flow

```text
prisma.$transaction(requirePlanAccess(tx, userId, tripId))   // đọc, write = false, mọi planMode
        ↓ (bị từ chối → AppError hiện có, không gọi upstream)
URL = <GEOCODING_BASE_URL>/api/?q=&limit=5[&lat=&lon=]       // không gửi lang
        ↓
fetch(url, { User-Agent, Accept: application/json,
             signal: AbortSignal.timeout(5000),
             next: { revalidate: 86400 } })
        ↓ (lỗi mạng / timeout / non-2xx / JSON sai → 503 GEOCODING_UNAVAILABLE)
map + cắt độ dài + bỏ tọa độ sai + dedupe → { results }
```

Có `LOCATIONIQ_API_KEY` thì timeout Photon là 3 s và lỗi Photon (hoặc cầu dao mở) chuyển sang `locationIqPlaces` trước khi trả 503 (plan 41 L-D19; log `place_search`, không ghi query).

`GEOCODING_BASE_URL` đọc qua `getGeocodingEnvironment()` (`src/shared/env/server.ts`); `APP_URL` cho User-Agent đọc qua `getAuthEnvironment()`. Mapping chi tiết: `docs/03-api-routes.md` route `place-search`.

## Privacy

Service không log query. Mọi request đi ra từ IP server, nên Photon chỉ thấy query và IP server, không thấy danh tính user. Throttle của Photon public ảnh hưởng mọi user cùng lúc; xử lý theo `docs/10-deployment.md` mục Geocoding.

---

# 12. commentService

## Responsibility

Comment trên Place.

## Functions dự kiến

```ts
listComments()
createComment()
deleteComment()
```

Không có:

```ts
updateComment()
```

## Permission

Mọi Trip member:
- read;
- create comment.

Delete:

```text
Comment.userId == currentUser.id
```

OWNER không override comment của user khác.

`planMode` không ảnh hưởng comment.

Từ M4, normal Comment routes cần active Place; archived Place trả `404 PLACE_NOT_FOUND` tại Place boundary. Archive không xóa Comment row hoặc historical User relation; internal history vẫn được giữ cho tới khi Trip bị xóa.

---

# 13. itineraryService

## Responsibility

Xử lý relational/read-model của itinerary.

Service này không phải collaborative write path chính.

## Functions dự kiến

```ts
getMaterializedItinerary()
getItineraryDay()
validateItineraryDate()
```

Có thể hỗ trợ các query cần cho:
- server-side rendering;
- route optimization;
- analytics/read;
- fallback read.

Không tạo REST CRUD write API riêng cho `ItineraryItem`.

Collaborative write phải đi qua Yjs.

---

# 14. realtimeService

## Responsibility

`realtimeService` là authorization gateway cho Liveblocks/Yjs.

Nó trả lời:

```text
User này có được vào realtime room không?
User này được read hay write?
```

## Functions dự kiến

```ts
authorizeRealtimeRoom()
getRealtimePermission()
```

## Flow

```text
authenticated user
       ↓
assert User ACTIVE
       ↓
query TripMember
       ↓
query Trip.planMode
       ↓
derive realtime permission
       ↓
issue Liveblocks auth
```

Mapping:

```text
OWNER
→ read + write

MEMBER + EDIT
→ read + write

MEMBER + VIEW
→ read only
```

Client không được tự chọn permission.

Server luôn derive permission từ DB.

---

# 15. itinerarySyncService

## Responsibility

Tách khỏi `realtimeService`.

Nó xử lý:

```text
Yjs authoritative state
       ↓
snapshot persistence
       ↓
relational materialization
       ↓
PostgreSQL
```

## Functions dự kiến

```ts
persistYjsSnapshot()
materializeItinerary()
```

## Vì sao tách riêng

`realtimeService` giải quyết:

```text
authorization
```

`itinerarySyncService` giải quyết:

```text
data synchronization
```

Đây là hai trách nhiệm khác nhau.

## Source of truth

Trong collaborative editing:

```text
Yjs = authoritative state
```

PostgreSQL:

```text
Itinerary
ItineraryItem
```

là relational/read model.

Không cho phép REST writes và Yjs writes cùng mutate itinerary độc lập.

## Sync timing

Sync dùng debounce 2 giây; snapshot persistence và relational materialization chạy trong cùng sync cycle. Failure/retry contract nằm trong `docs/07-realtime-sync.md`.

---

# 16. expenseService

## Responsibility

Quản lý Expense và ExpenseSplit:

```text
list/get expense
create expense
update expense
delete expense
split validation
split normalization
```

## Functions dự kiến

```ts
listExpenses()
getExpense()
createExpense()
updateExpense()
deleteExpense()
normalizeSplits()
validateSplits()
```

## Ownership

```text
Expense.createdBy
```

quyết định ai được update/delete.

Không dùng:

```text
paidBy
OWNER role
```

để xác định ownership.

Rule:

```text
expense.createdBy == currentUser.id
```

OWNER không override expense của user khác.

## createExpense()

Đây là transaction boundary.

Flow:

```text
validate paidBy membership
validate split users membership
normalize split
validate totals
        ↓
BEGIN TRANSACTION
        ↓
create Expense
create ExpenseSplit[]
        ↓
COMMIT
```

Nếu tạo bất kỳ split nào fail:

```text
rollback Expense
```

## updateExpense()

Cũng là transaction boundary.

Flow:

```text
load Expense
   ↓
check createdBy
   ↓
validate new payload
   ↓
normalize splits
   ↓
BEGIN TRANSACTION
   ↓
update Expense
replace/update ExpenseSplit
   ↓
COMMIT
```

Không để trạng thái:

```text
Expense mới
+
ExpenseSplit cũ
```

tồn tại nếu update giữa chừng fail.

## Split normalization

### EQUAL

Input:

```text
userIds
```

Service tính amount từng người.

Nếu có rounding remainder:

```text
sum ExpenseSplit.amount
==
Expense.amount
```

phải luôn đúng.

Quy tắc phân bổ remainder chi tiết được định nghĩa ở tài liệu thuật toán/service implementation sau.

### PERCENTAGE

Invariant:

```text
sum percentage = 100
```

Service tính:

```text
amount = expenseAmount * percentage
```

và xử lý rounding sao cho tổng amount vẫn bằng Expense.amount.

### CUSTOM

Invariant:

```text
sum split.amount
==
Expense.amount
```

## Membership invariant

Tại thời điểm create/update:

```text
paidBy
```

và mọi:

```text
ExpenseSplit.userId
```

phải là member của trip.

`paidBy` không bắt buộc nằm trong split list.

---

# 17. settlementService

## Responsibility

Settlement service:

```text
read
calculate
return
```

Không write database.

## Functions

```ts
getSettlement(userId, tripId)                       // public API của module
readTripSettlement(transaction, tripId, currency)  // nội bộ module, dùng chung với settlementPaymentService
```

Domain thuần (`src/modules/expenses/domain/settlement.ts`):

```ts
simplifyBalances(balances)                                   // greedy §3 docs/06, không đổi
calculateSettlement(currency, memberIds, expenses, payments) // balances + danh sách ổn định
countBaselineObligations(expenses)                           // reduction.directCount
```

## Flow

```text
assert ACTIVE user, Trip tồn tại, member hiện tại
        ↓
một transaction RepeatableRead:
query TripMember + Expense/ExpenseSplit + SettlementPayment
        ↓
Expense-only balances (validate split và tổng = 0)
        ↓
simplifyBalances() → plan
        ↓
phát lại payment theo (createdAt ASC, id ASC):
  khớp dòng → bỏ dòng đó; không khớp → simplifyBalances(running)
        ↓
balances (Expense + payment), transfers, payments (mới nhất trước),
reduction { directCount, simplifiedCount (chỉ từ Expense) }
```

Route chỉ gọi:

```ts
getSettlement(user.id, tripId)
```

## Persistence

Không lưu kết quả settlement. Mỗi request tính lại từ current data, nên create/update/delete Expense và tạo/xóa SettlementPayment tự phản ánh vào lần đọc tiếp theo. Danh sách ổn định và lý do dùng `clock_timestamp()`: `docs/06-debt-simplification-revised.md` §3A.

---

# 17.1 settlementPaymentService

## Responsibility

Tạo và xóa `SettlementPayment` (tick / bỏ tick một giao dịch gợi ý). Không có sửa payment.

## Functions

```ts
createSettlementPayment(actorId, tripId, input) // 201, SettlementPaymentDto
deleteSettlementPayment(actorId, tripId, paymentId) // 204
```

## createSettlementPayment()

Trong một `prisma.$transaction`:

1. `lockActiveActor` — User `FOR SHARE` (`AUTH_REQUIRED` / `ACCOUNT_DISABLED`);
2. `lockTrip` — Trip `FOR UPDATE`, lấy currency (`TRIP_NOT_FOUND`);
3. actor là member hiện tại (`403 FORBIDDEN`);
4. actor là `fromUserId` hoặc `toUserId` (`403 FORBIDDEN`, "Only the payer or the receiver can mark this transfer.");
5. `readTripSettlement` (cùng hàm với `getSettlement`); `(from, to, amount)` phải khớp chính xác một transfer theo minor units, nếu không → `409 SETTLEMENT_CHANGED`;
6. insert với `createdBy = actorId`; `createdAt` do database gán (`clock_timestamp()`), service không tự gán.

Thứ tự khóa User → Trip giống `createExpense`/`updateExpense`/`deleteExpense` (hai hàm khóa nằm trong `expense-locks.ts`), nên tick, ghi Expense và đổi currency được tuần tự hóa trên hàng Trip và không deadlock. Hai tick đồng thời cùng một giao dịch: một `201`, một `409`.

## deleteSettlementPayment()

Cùng thứ tự khóa; actor là member hiện tại (`403`); `findFirst({ id: paymentId, tripId })` không có → `404 SETTLEMENT_PAYMENT_NOT_FOUND`; actor không phải payer/payee → `403 FORBIDDEN`; xóa vật lý.

## Historical data

Payment của member đã rời trip hoặc user `DELETED`/`BANNED` được giữ (FK `Restrict`); bên còn lại của giao dịch vẫn tick/bỏ tick được nếu là member hiện tại và `ACTIVE`. Xóa Trip cascade payment. Publish và clone không đọc bảng này.

---

# 18. routeOptimizationService

> **Đã bỏ (2026-10-25):** route optimization (M10) không còn trong lộ trình — quyết định của user, thay bằng AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Phần dưới giữ làm lịch sử thiết kế; không triển khai.

Đây là stretch feature.

## Responsibility

Tính route preview theo khoảng cách.

Không mutate Plan.

## Functions dự kiến

```ts
previewRoute()
calculateDistanceMatrix()
optimizeOrder()
```

## Input

Danh sách Place thuộc một ngày/trip.

Service verify:

```text
mọi placeId thuộc đúng trip
```

## Output

```text
originalOrder
optimizedOrder
originalDistance
optimizedDistance
```

Không write:
- Yjs;
- ItineraryItem;
- PostgreSQL order.

Apply result được thực hiện ở client qua Yjs nếu user có realtime write permission.

---

# 19. publicPlanService

## Responsibility

```text
publish/republish public-safe Plan snapshot
read publication management state, kể cả UNPUBLISHED
unpublish while retaining snapshot
Explore/list and public detail for PUBLISHED only
unpublish all publications when author is disabled
```

## Functions dự kiến

```ts
publishPlan()
getTripPublication()
unpublishPlan()
listPublicPlans()
listDestinationSuggestions()
getPublicPlan()
unpublishPlansForAuthor()
```

## Publish/republish

```text
assert ACTIVE User
→ assert Trip OWNER
→ read current authoritative Plan state
→ project snapshot v1 with relative Day 1..N and snapshot-local place keys
→ validate public-safe shape and derive durationDays
→ create or update the one PublicPlan for sourceTripId
```

OWNER gửi `title`, `destination`, optional `description`; UI có thể prefill chúng từ `Trip.name`, `Trip.destination` và `Trip.description`. Service không nhận `durationDays`, `snapshot`, author/status/timestamps từ client. Snapshot version 1 có `places[]` và `days[]` như ERD. `days[].dayIndex` phải liên tục từ 1 đến `durationDays`; mỗi `placeKey` trong item phải trỏ tới một `places[].key`. Optional `startTime` phải là local 24-hour `HH:mm` và không chứa source date/timezone.

Projector chỉ allowlist trường public; phải loại:

```text
Expense / ExpenseSplit
TripMember
private Comment
YjsDocument bytes / Liveblocks credentials or room state
private Trip/Place/Itinerary IDs and ownership fields
source calendar dates / private-only metadata
```

First publish tạo `PUBLISHED` record và `publishedAt = now`; republish giữ `id`/`createdAt`, thay metadata/snapshot/`authorNameSnapshot`, đặt `PUBLISHED` và cập nhật `publishedAt`/`updatedAt`. Implement bằng atomic upsert theo unique `sourceTripId` để concurrent first-publish không tạo hai row. Snapshot và metadata thay cùng một DB write; không có publication version row. Private Yjs edit không tự mutate publication.

M9-F5: sau khi khóa Trip (`FOR UPDATE`), publish đọc `Trip.coverKey` và ghi vào `PublicPlan.coverKey` trong cùng upsert, cả first publish lẫn republish. Đổi ảnh bìa Trip sau đó không mutate publication cho tới republish. Management DTO, list item và detail đều có `coverKey`.

## Unpublish và management read

`unpublishPlan()` chỉ dành cho ACTIVE OWNER, chuyển `status` sang `UNPUBLISHED`, giữ metadata/snapshot/`publishedAt`; gọi lại trên record đã ẩn vẫn thành công. `getTripPublication()` trả cả record ẩn cho ACTIVE OWNER khi Trip nguồn còn tồn tại. Trip chưa từng publish trả `PUBLICATION_NOT_FOUND`.

`unpublishPlansForAuthor()` là thao tác DB dùng chung trong account lifecycle transaction. Direct DB ban operation cũng phải update mọi publication của author trong cùng transaction. Không có public endpoint hoặc admin API cho thao tác này.

## Explore và public detail

`listPublicPlans()` chỉ query `status = PUBLISHED`, dùng `plainto_tsquery('simple', q)` trên vector của `title`, `destination`, `description`, filter destination case-insensitive exact và `durationDays` exact. PostgreSQL thực hiện search/filter/sort bằng các index trong ERD. Sort cố định `(publishedAt DESC, id DESC)`; cursor opaque chứa cặp đó, dùng keyset predicate cho trang sau. `limit` mặc định 20, tối đa 50. List trả public metadata (gồm `coverKey`), không trả snapshot.

`listDestinationSuggestions()` (M9-F7) trả tối đa 4 điểm đến để gợi ý dưới ô tìm Explore: nhóm PublicPlan `PUBLISHED` theo `lower(destination)` (lấy cách viết của bản publish mới nhất), sắp theo số plan giảm dần rồi thời điểm publish mới nhất; nếu thiếu thì bù bằng danh sách cố định `Đà Nẵng`, `Hội An`, `Tokyo`, `Paris` (`src/modules/community/domain/destinations.ts`), bỏ trùng không phân biệt hoa thường. Chỉ đọc, không có route riêng; trang `/discover` gọi trực tiếp.

`listPublicPlans()` nhận `sort` (`newest` mặc định | `likes`, Đợt B): `likes` sắp `(likeCount DESC, id DESC)` với cursor `v: 2`; mỗi trang gắn `engagement` từ `loadPublicPlanEngagement()`. `getPublicPlan(id, viewerUserId?)` trả thêm `engagement` và `likedByMe`.

`getPublicPlan()` chỉ trả persisted `PUBLISHED` metadata/snapshot. Plan ẩn và không tồn tại đều thành `PUBLIC_PLAN_NOT_FOUND`; không join Trip nguồn hoặc Liveblocks room.

---

# 19b. publicPlanEngagementService và publicPlanCommentService (Đợt B)

`community/server/public-plan-engagement-service.ts`:

- `setPublicPlanLike(userId, publicPlanId, liked)`: một transaction. Khóa `User` (`FOR SHARE`, yêu cầu `ACTIVE`) **rồi** `PublicPlan` (`FOR UPDATE`, yêu cầu `PUBLISHED`); chèn (`ON CONFLICT DO NOTHING`) hoặc xóa hàng `PublicPlanLike`; nếu hàng đổi thì `likeCount ± 1` bằng SQL thô (không dùng `prisma.publicPlan.update` để `updatedAt` không đổi). Idempotent.
- `recordPublicPlanView(...)`: bỏ qua bot/User-Agent rỗng; `viewerKey` = sha256 rút gọn của `u:<userId>` hoặc `g:<ip>|<ua>`; một câu SQL (CTE) chỉ cộng `viewCount` khi chèn được hàng `PublicPlanView` mới và người xem không phải tác giả; 1% lượt gọi xóa hàng `day < hôm nay − 1`.
- `loadPublicPlanEngagement(rows)`: hai truy vấn gom nhóm chạy song song cho `commentCount` (bỏ bình luận đã xóa và của `BANNED`) và `cloneCount` (`Trip.sourcePublicPlanId`).

`community/server/public-plan-comment-service.ts`: `listPublicPlanComments` (public, keyset mới nhất trước, ẩn đã xóa và `BANNED`), `createPublicPlanComment` (khóa `User` rồi `PublicPlan` `FOR SHARE`), `deletePublicPlanComment` (khóa hàng bình luận `FOR UPDATE`; tác giả bình luận hoặc tác giả plan; đặt `deletedAt`, không đổi `content`). Thứ tự khóa luôn `User` → `PublicPlan` → `PublicPlanComment`, khớp `withAccountPermissionCutover` (ban/xóa tài khoản).

---

# 20. clonePlanService

Clone stable `PublicPlan` snapshot thành một private Trip độc lập.

```text
assert authenticated ACTIVE User
→ read PUBLISHED PublicPlan snapshot
→ validate startDate and optional name/currency
→ compute endDate from durationDays
→ allocate new Trip/Place/Itinerary IDs
→ create Trip
→ create OWNER TripMember for cloner
→ copy public Place/Plan content, mapping Day 1..N to clone dates
→ initialize new YjsDocument from remapped Plan state
→ persist matching relational read model
```

Input là calendar date `startDate` (`YYYY-MM-DD`) bắt buộc; `name` optional mặc định `PublicPlan.title`; `currency` optional mặc định `VND`, không copy currency từ Trip nguồn. Trip clone luôn lấy `destination = PublicPlan.destination`; v1 không nhận destination override trong clone input. `endDate = startDate + (durationDays - 1 ngày)` bằng date arithmetic, không qua UTC timestamp. `HH:mm` được ghép với ngày clone tương ứng, giữ nguyên local wall-clock time.

Trip mới có `planMode = EDIT`, `createdBy = cloner.id`, `sourcePublicPlanId`, `sourceAuthorId`, `sourceAuthorNameSnapshot` và `coverKey = PublicPlan.coverKey` (M9-F5, đọc từ row PublicPlan đã khóa). Cloner là OWNER và thành viên duy nhất lúc tạo. Không reuse private/source ID hoặc Yjs bytes/room identity; không copy Expense, ExpenseSplit, source TripMember, private Comment hoặc private ownership metadata. Chỉnh sửa Trip clone không mutate PublicPlan hoặc Trip nguồn.

Attribution display chỉ link tới source khi source còn `PUBLISHED`; khi source ẩn, vẫn hiện tên snapshot nhưng không link. Lineage không cấp quyền vào nguồn. Source unpublish/republish/delete hoặc author disable không mutate Trip clone đã tạo.

---

# 20.1 snapshot-trip và planDraftTripService (AI-01)

`createTripFromSnapshot(transaction, { userId, snapshot, startDate, name, description, destination, currency, coverKey, attribution | null })` (`community/server/snapshot-trip.ts`) là phần ghi dùng chung, tách nguyên văn từ `clonePublicPlan`. Nó chạy trong transaction của caller và không kiểm quyền; caller khóa và kiểm actor (và source) trước.

```text
compute endDate = startDate + (snapshot.days.length - 1)
→ allocate new Place/Itinerary/ItineraryItem IDs
→ create Trip (planMode EDIT, createdBy = userId, source* từ attribution hoặc null)
→ create OWNER TripMember
→ create Places
→ create Itinerary + items cho từng ngày (kể cả ngày rỗng)
→ create YjsDocument từ cùng Plan state
```

`clonePublicPlan` giữ nguyên thứ tự khóa (`User` theo `id` rồi `PublicPlan`), validation, lỗi và `CloneTripDto`; nó gọi hàm trên với attribution của source. `durationDays` của source luôn bằng `snapshot.days.length` vì `validateSnapshot` đã kiểm.

`createTripFromDraft(userId, input)` (`community/server/plan-draft-trip-service.ts`):

```text
transaction (timeout 30 s):
  lock User row FOR UPDATE → 401 AUTH_REQUIRED nếu không có, 403 ACCOUNT_DISABLED nếu không ACTIVE
  → createTripFromSnapshot(name = input.name ?? input.title, description null, coverKey null, attribution null)
  → đọc lại Trip trong cùng transaction → Trip DTO như createTrip()
```

Input đã qua `createTripFromDraftSchema` (route `POST /api/v1/plan-drafts/trips` đọc body tối đa 256 KiB). Service không gọi AI hay Photon và không lưu bản nháp.

---

# 20.2 planDraftService (AI-01)

`src/modules/community/server/plan-draft-service.ts`: `generatePlanDraft(userId, input, provider = getAiProvider(), { onProgress? })` → `PlanDraftDto` (Wave G: `onProgress` nhận `destination`, `ai`, `places`; listener lỗi không làm hỏng bản nháp); `streamPlanDraft(userId, input, provider)` → `ReadableStream` NDJSON cho route khi client xin stream. Không dùng DB, không transaction. Route (`POST /api/v1/plan-drafts`) đã kiểm origin, user `ACTIVE`, body và rate limit (rule user trước, rule toàn hệ thống sau) trước khi gọi.

```text
geocodeCandidates(destination)                  → chọn vùng/thành phố có extent > vùng/thành phố > đầu tiên;
                                                  không có: 422 DESTINATION_NOT_FOUND (chưa gọi AI)
                                                  radius = DEFAULT_REGION_RADIUS, hoặc sàn 150 km cho vùng không extent
provider.generateJson(system, user, schema)     → parseAiPlanDraft
  AiInvalidJsonError hoặc parse lỗi             → gọi lại 1 lần, user message + issue đầu tiên
  vẫn lỗi                                       → 502 AI_DRAFT_FAILED
geocodeCandidates(searchQuery, tâm, { withinKm, alternateQueries: ["<name>, <điểm đến>", name], beforeAlternate: pace })
                                                → ứng viên đầu tiên trong bán kính (Wave F: LocationIQ theo searchQuery,
                                                  rồi tên gốc kèm điểm đến, rồi chỉ tên gốc, rồi Photon);
                                                  ItemGeocode FOUND/NOT_FOUND
buildPlanDraft({ …, radius })                   → lọc TOO_FAR theo regionRadiusKm, gộp trùng, đánh key/order
isPlanDraftUsable (keptItemCount > 0, Wave F)   → sai: 503 GEOCODING_UNAVAILABLE nếu Photon dự phòng lỗi/bị bỏ qua,
                                                  không thì 502 AI_DRAFT_FAILED
```

Mọi lần gọi `geocodeCandidates` của một bản nháp (điểm đến, từng điểm, lần tra lại bằng `name`) đi qua `geocodePacer`: tuần tự, bắt đầu cách nhau ≥ `GEOCODE_PACING.intervalMs` (550 ms, Wave E: dưới 2 request/giây của LocationIQ free), và không bắt đầu sau hạn chót `DRAFT_DEADLINE.ms = 270_000` tính từ lúc bắt đầu bản nháp (→ `503 GEOCODING_UNAVAILABLE`), để Photon chậm không đẩy request quá `maxDuration` 300 s. Tên hiển thị của điểm đến là chữ người dùng nhập, không phải tên Photon.

Một dòng log `plan_draft` mỗi request (outcome, số lần gọi, thời gian, số điểm đề xuất/giữ/bỏ, số ngày trống, điểm đến có `extent` không; Wave F thêm `nameLookups`, `nameFound`, `photonFailed`, `photonSkipped`).

Wave F (plan 35): `geocodePacer` cấp ô cho từng request (kể cả các truy vấn tên gốc qua `beforeAlternate`); lỗi quá hạn là `GeocodingTooSlowError`, không lookup nào nuốt được. `findDestination` dùng `extent` rộng nhất trong các ứng viên vùng/thành phố chứa điểm đã chọn (`widestExtentAround`); đường `destinationPlace` (người dùng chọn gợi ý) không áp dụng.

**Lớp provider** (`community/server/ai-client.ts`, file duy nhất import package `openai`):

- `interface AiProvider { generateJson(system, userJson, schema: AiJsonSchema): Promise<unknown> }`: trả JSON đã parse (chưa kiểm zod). `AiInvalidJsonError` (rỗng/không phải JSON, gọi lại được); `AppError 502 AI_DRAFT_FAILED` khi `finish_reason = length` hoặc refusal/`content_filter`; `AppError 503 AI_UNAVAILABLE` khi `RateLimitError`, `APIConnectionError` (gồm timeout) hoặc status ≥ 500 (sau 1 lần gọi lại, xem dưới); lỗi khác (400/401) giữ nguyên → 500 có log.
- `createOpenAiCompatibleProvider({ provider, apiKey, baseUrl, model })`: SDK `openai` với `maxRetries: AI_SDK_MAX_RETRIES` (= 0, SDK không tự thử lại), timeout 90 s mỗi request, `max output 8000`; `response_format` và tham số theo `PROVIDER_OPTIONS[AI_PROVIDER]`. Status ≥ 500 trả về trong `AI_SERVER_ERROR_RETRY.maxFailedAfterMs` (10 s) được gọi lại **1 lần** sau `delayMs` (2 s), cùng request (E1 lần 2: Gemini 503 trả về sau 1,5–5,3 s); 429, timeout, lỗi kết nối và 5xx chậm không gọi lại, nên trường hợp xấu nhất vẫn trong `maxDuration`. Một bản nháp gửi tối đa 4 request HTTP tới nhà cung cấp (2 lần gọi × 2 lần thử): 100 bản nháp/ngày (D2) → tối đa 400 request, dưới RPD 500 của project free tier. Mỗi lần thất bại ghi một dòng `ai_provider_unavailable` (`attempt`, `status`, `retrying`); dòng `ai_completion` có `attempts`.
- `getAiProvider()`: đọc `getAiEnvironment()`; thiếu `AI_API_KEY` → `503 AI_UNAVAILABLE`; cấu hình `AI_*` sai → lỗi cấu hình, route trả 500 có log. `isPlanDraftEnabled()` (`src/shared/env/server.ts`) trả false cả khi thiếu key lẫn khi cấu hình sai (log `env:ai`), nên trang và lối vào bị ẩn.
- `PROVIDER_OPTIONS`:

| `AI_PROVIDER` | Base URL mặc định | Model mặc định | JSON | Tham số |
|---|---|---|---|---|
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai/` | `gemini-3.5-flash-lite` | `json_schema` strict | `max_tokens`, `temperature 0.4`, `reasoning_effort: "low"` |
| `openai` | `https://api.openai.com/v1` | `gpt-5.4-nano` | `json_schema` strict | `max_completion_tokens`, không `temperature`, `reasoning_effort: "none"` |
| `deepseek` | `https://api.deepseek.com` | `deepseek-flash` | `json_object` | `max_tokens`, `temperature 0.4`, `reasoning_effort: "none"` |
| `groq` | `https://api.groq.com/openai/v1` | `openai/gpt-oss-20b` | `json_schema` strict | `max_tokens`, `temperature 0.4`, `reasoning_effort: "low"` |
| `openrouter` | `https://openrouter.ai/api/v1` | `openai/gpt-6-luna` | `json_schema` strict | `max_tokens`, không `temperature` (gpt-6-luna không nhận), `reasoning: { effort: "low" }` ("none" bị từ chối), `provider.require_parameters`; `AI_FALLBACK_MODELS` gửi thành `models`; header `HTTP-Referer`, `X-Title`. Code có sẵn, chưa bật (cần credit trả trước) |
| `custom` | bắt buộc `AI_BASE_URL` | bắt buộc `AI_MODEL` | `json_object` | `max_tokens`, `temperature 0.4`, không tham số reasoning |

Mặc định `gemini` / `gemini-3.5-flash-lite`, chỉ free tier (D12, chốt sau E1 lần 3). **Model dự phòng (Wave E, plan 34 E-D5):** `AI_FALLBACK_MODELS` (tối đa 3, production `gemini-3.1-flash-lite`). Với provider gọi trực tiếp, `withModelFallback` gọi model kế tiếp (cùng key, cùng request) khi model trước trả 429/402/5xx/lỗi kết nối **trong ≤ 10 s**; lỗi chậm (timeout) không chuyển model, để bản nháp ở trong `maxDuration`; model cuối giữ lần thử lại 5xx nhanh như trước. 404/400 không chuyển. Log `ai_provider_unavailable` có `nextModel`; `ai_completion`/`ai_stream` có `servedModel`. 402 (hết credit) cũng trả `503 AI_UNAVAILABLE`.

**Prompt** (`community/server/plan-draft-prompt.ts`): system prompt cố định (không ngày giờ/id; test ghim bằng SHA-256, đổi prompt phải cập nhật hash và chạy lại E1), gồm luật plan 29 §5.3, mô tả từng trường schema bằng chữ và ví dụ Đà Lạt 2 ngày (từ `scripts/sample-plans-data.mjs`). User message = yêu cầu đã kiểm tra dưới dạng JSON; lần gọi lại thêm dòng "Your previous answer was rejected: <issue>".

**Geocoding** (`planning/server/place-search-service.ts`, `community` import qua `@/modules/planning/server`): Wave E (plan 34): `geocodeCandidates` dùng **LocationIQ** (`LOCATIONIQ_API_KEY`, mặc định `https://eu1.locationiq.com`) khi có key và chưa chạm trần 4.500 request/ngày; LocationIQ lỗi, không có kết quả (404), hoặc (với `withinKm`) không có kết quả nào trong bán kính quanh bias thì thử **Photon** cho đúng điểm đó. Không có key → chỉ Photon như trước. `searchPlaces` vẫn chỉ dùng Photon; Wave G: `suggestDestinations` lọc và gộp ứng viên bằng `planning/server/destination-suggest.ts` (`pickSuggestions`, `classifyPhotonTags`, `classifyLocationIq`, `matchesTyped`, `isWardName`, `isAirportName`, `baseName`; plan 36 §4.1); `suggestDestinations` từ Wave F dùng LocationIQ autocomplete (`locationIqDestinations`) khi Photon lỗi hoặc cầu dao mở. Chữ ký `geocodeCandidates(query, bias?, { withinKm?, onSource?, alternateQueries?, beforeAlternate?, onOutcome? })` (Wave F: các truy vấn LocationIQ thay thế trước Photon; Photon dự phòng timeout 3 s `PHOTON_BACKED_TIMEOUT_MS`; cầu dao `PHOTON_BREAKER` 2 lỗi / 60 s, `resetPhotonBreaker` cho test; `onOutcome` báo `alternate` và `photon`); mỗi lần tra ghi một dòng `geocode` (`source`: `locationiq` | `photon` | `photon_fallback`, `reason`, `durationMs`), log `plan_draft` thêm `geocodeSources`. Client `planning/server/locationiq-client.ts` (`locationIqCandidates`, `mapLocationIqResult`; 429 "Rate Limited Second" thử lại 1 lần sau 1,1 s; `boundingbox` là [nam, bắc, tây, đông], xác nhận bằng response thật); helper chung ở `geocode-common.ts`. Cấu hình `LOCATIONIQ_*` sai → tắt LocationIQ (log `env:locationiq`). Phần dưới mô tả nhánh Photon: `geocodeCandidates(query, bias?)` → tối đa 5 kết quả Photon dùng được, đúng thứ tự Photon (cùng request, mapping, khử trùng và Data Cache với `searchPlaces`), mỗi kết quả có `name`, `address`, tọa độ, `category`, `extent` và `kind`; truy vấn rỗng hoặc không có kết quả → `[]`; không cần quyền Trip; lỗi → `503 GEOCODING_UNAVAILABLE`. `extent` của Photon là `[minLon, maxLat, maxLon, minLat]` (đối chiếu response thật "Lam Dong", 2026-10-25), đổi sang `{ west, south, east, north }`; chỉ feature từ way/relation (ví dụ tỉnh) mới có, thành phố là node (Đà Lạt) thì `extent = null`. `kind` (`mapPhotonPlaceKind`): `region` = `place` state/province/region/county/country hoặc mọi `osm_key=boundary` (gồm `boundary=historic`, như "Tỉnh Hà Giang"); `city` = city/town/municipality; `locality` = village, hamlet, suburb, quarter, neighbourhood, …; dự phòng theo `type` của Photon; còn lại `other`.

---

# 21. Transaction boundaries

Các operation bắt buộc transaction:

## Create Trip

```text
Trip
+ OWNER TripMember
+ YjsDocument
```

## Create Expense

```text
Expense
+ ExpenseSplit[]
```

## Update Expense

```text
Expense
+ ExpenseSplit changes
```

## Clone PublicPlan

Các database record của Trip clone phải được tạo atomically:

```text
new Trip
+ OWNER TripMember
+ remapped Places / itinerary read model
+ initialized YjsDocument
```

## Create Trip from plan draft (AI-01)

Cùng tập record với clone, trong một transaction, không có attribution:

```text
new Trip
+ OWNER TripMember
+ Places / itinerary read model
+ initialized YjsDocument
```

## Publish/republish PublicPlan

Một atomic create/update ghi relational metadata cùng JSON snapshot; không để metadata và snapshot ở hai version khác nhau.

## Delete source Trip

```text
PublicPlan.status = UNPUBLISHED, sourceTripId = null (nếu có)
+ delete Itinerary/ItineraryItem read model trước để thỏa Place reference Restrict
+ delete Trip; remaining private child rows cascade
```

## Disable author

```text
User.status = DELETED + tombstone email
  + delete/unlink Auth.js Account
  hoặc User.status = BANNED + giữ email gốc
  + giữ Auth.js Account
+ all authored PublicPlan.status = UNPUBLISHED
+ all unused AuthToken.usedAt = now
```

Các operation đơn-record vẫn phải dùng constraint và authorization re-check phù hợp nhưng không mặc định cần pessimistic lock:

```text
create Comment
delete Comment
create Place
update Place
remove Member
leave Trip
```

Delete Trip dùng transaction cho publication linkage và explicit itinerary read-model deletion trước; DB cascade xử lý các private child rows còn lại.

Không áp dụng universal `User → Trip` lock order cho mọi mutable request. Mặc định dùng transaction, unique/FK/check constraints, authorization re-check trong mutation boundary và conditional writes. Chỉ dùng stronger locking/isolation khi concurrency case cụ thể cần, đặc biệt one-time AuthToken consume, concurrent register, token replacement và invite acceptance.

---

# 22. Permission helpers

Không nên lặp permission logic ở mọi service.

Có thể tạo helper/domain authorization functions dùng chung:

```ts
assertTripMember()
assertTripOwner()
assertPlanWritable()
assertResourceOwner()
assertPublicPlanAuthor()
```

Ví dụ:

```text
placeService.updatePlace()
        ↓
assertTripMember()
        ↓
assertPlanWritable()
```

Expense:

```text
expenseService.updateExpense()
        ↓
assertTripMember()
        ↓
assertResourceOwner(expense.createdBy)
```

Các helper này không phải service độc lập bắt buộc; chúng là shared domain utilities.

---

# 23. Prisma access rules

Trong v1:

```text
Service → Prisma
```

được phép.

Route Handler không nên query business data trực tiếp bằng Prisma nếu query đó liên quan domain logic.

Không nên:

```text
Route Handler
→ prisma.expense.find...
→ permission check
→ prisma.expense.update...
```

Nên:

```text
Route Handler
→ expenseService.updateExpense()
```

Một số auth/framework integration query nhỏ có thể là ngoại lệ, nhưng business mutation phải đi qua service.

---

# 24. Dependency direction

Dependency nên đi một chiều:

```text
Route
 ↓
Service
 ↓
Prisma / Liveblocks / Yjs / providers
```

Không:

```text
Service → Route Handler
```

Không để service import:

```text
NextResponse
Request
Response
```

---

# 25. Error handling

Service tạo domain errors.

Ví dụ:

```text
AUTH_REQUIRED
ACCOUNT_DISABLED
NOT_TRIP_MEMBER
OWNER_ONLY
PLAN_READ_ONLY
NOT_RESOURCE_OWNER
INVALID_SPLIT
INVALID_DATE_RANGE
ALREADY_MEMBER
```

Route Handler chịu trách nhiệm map:

```text
Domain Error
→ HTTP status
→ standard error response
```

Error response contract giữ theo `03-api-routes.md`.

---

# 26. Testing strategy theo service

## Unit test

Ưu tiên unit test cho:

```text
expense split normalization
settlement calculation
permission helpers
route optimization heuristic
token validation
```

## Integration test

Ưu tiên integration test cho transaction/database behavior:

```text
createTrip()
createExpense()
updateExpense()
removeMember()
acceptInvite()
softDeleteUser()
publishPlan()
clonePublicPlan()
createTripFromDraft()
```

## E2E

Dùng Playwright cho flow cross-layer:

```text
register/login
create trip
invite/join
Plan VIEW/EDIT
expense tracking
settlement
multi-user realtime
publish/explore/clone PublicPlan
```

---

# 27. Những gì chưa cần trong v1

Không có:

```text
Repository layer
Redis
application-level cache
event bus
message queue
microservices
CQRS framework
background job framework
vector database / embedding pipeline
```

AI-01 chỉ thêm một `AiProvider` OpenAI-compatible cho bản nháp lịch trình (§20.2); không có embedding, vector store hay RAG.

Các abstraction này chỉ thêm khi có requirement thực tế.

---

# 28. Service summary

| Service | Responsibility chính | DB write |
|---|---|---:|
| `authService` | account lifecycle/auth business rules | ✅ |
| `emailService` | gửi verification/reset email qua Resend | ❌ |
| `tripService` | Trip lifecycle/mode | ✅ |
| `memberService` | membership/invite/leave/remove | ✅ |
| `placeService` | Place CRUD | ✅ |
| `commentService` | Comment create/read/delete | ✅ |
| `itineraryService` | relational itinerary reads | chủ yếu ❌ |
| `realtimeService` | Liveblocks/Yjs authorization | ❌ |
| `itinerarySyncService` | Yjs persistence/materialization | ✅ |
| `expenseService` | Expense + ExpenseSplit | ✅ |
| `settlementService` | live settlement calculation | ❌ |
| `routeOptimizationService` | route preview heuristic | ❌ |
| `publicPlanService` | publish/unpublish lifecycle, Explore và public-safe reads | ✅ |
| `clonePlanService` | clone PublicPlan thành private Trip độc lập | ✅ |
| `planDraftTripService` | tạo private Trip từ snapshot bản nháp AI (dùng chung `snapshot-trip` với clone) | ✅ |
| `planDraftService` | sinh bản nháp lịch trình bằng AI, kiểm địa điểm trên Photon; không lưu bản nháp | ❌ |
| `assistantService` | `startAssistantReply`: dựng system prompt (kèm TRIPSHARE_GUIDE và khối TRIP DATA nếu có), stream trả lời, tìm địa điểm trên Photon và lọc theo tên khớp, đánh dấu `alreadyInTrip`; `loadAssistantTripContext` đọc Trip qua `getTripForUser`/`listPlaces`/`getMaterializedItinerary`. `assistant-history-service` (plan 41 L24): `saveAssistantTurn`, `list/get/deleteAssistantConversation(s)` | ✅ |
| `tripPhotoService` | ảnh của Trip: `listTripPhotos`, `uploadTripPhoto` (kiểm quyền thành viên, loại file, EXIF, giới hạn 10 ảnh và 900 MB, lưu file qua `PhotoStorage`, ghi dòng trong khóa Trip, dọn file nếu ghi lỗi), `updateTripPhoto`, `reorderTripPhotos`, `deleteTripPhoto` (xóa file sau commit); `deleteTrip` xóa file sau khi cutover. `PhotoStorage` (`shared/storage/photo-storage.ts`): driver `blob` (`@vercel/blob`) và `local` (dev/E2E); L21: `assertPhotoEditor`, `blockPublicPhoto` (admin gỡ ảnh công khai) | ✅ |

---

# 29. Invariants xuyên suốt service layer

1. Business logic không nằm trong Route Handler.
2. Route dùng Zod cho request shape; Service validate business rule.
3. Service không trả HTTP Response.
4. Service dùng function-based API.
5. Service truy cập Prisma trực tiếp trong v1.
6. Không có Repository/Redis/cache trong v1.
7. Trip creation là một transaction.
8. Expense + ExpenseSplit create/update là một transaction.
9. Trip delete unpublish/null publication linkage trong transaction rồi dùng DB cascade cho private children.
10. User soft delete không làm mất historical data.
11. Member leave/remove không xóa historical data.
12. `realtimeService` chỉ xử lý realtime authorization.
13. `itinerarySyncService` xử lý Yjs persistence/materialization.
14. Yjs là authoritative collaborative state.
15. Không tạo REST write path cạnh tranh với Yjs cho itinerary.
16. Expense ownership dựa vào `createdBy`.
17. Settlement chỉ read + calculate, không persist.
18. ~~Route optimization chỉ preview, không mutate Plan.~~ Đã bỏ 2026-10-25 (plan 29 D10).
19. Dynamic permission luôn đọc từ trạng thái hiện tại trong DB.
20. PublicPlan là snapshot tách khỏi live Trip/Yjs và không chứa private/expense/member data.
21. Public read không cấp quyền vào Trip nguồn.
22. Clone remap toàn bộ ID và tạo Trip/YjsDocument độc lập.
23. Không thêm repository, Redis, queue, worker hoặc AI infrastructure cho Community v1.
24. `PublicPlan` là relational metadata + JSON snapshot v1; một Trip nguồn có tối đa một publication.
25. Explore chỉ query `PUBLISHED`, latest keyset cursor `(publishedAt, id)`, limit 20 mặc định/tối đa 50.
26. Unpublish ẩn nhưng giữ snapshot; republish giữ ID và thay nội dung.
27. Disable author unpublish mọi publication; source Trip delete unpublish/null linkage atomically.
28. Verification/reset raw token không được persist; consume token và đổi User phải atomic, đúng type, chưa dùng và chưa hết hạn.
29. Auth service commit token trước khi gọi `emailService`; không giữ DB transaction qua Resend request.
30. Password dùng Argon2id với cost không thấp hơn baseline và phải benchmark trên production-equivalent runtime.
