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
| `community` | `public-plan-service`, `clone-plan-service` |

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
check not already member
   ↓
create TripMember(MEMBER)
```

## removeMember()

Chỉ OWNER.

Không được remove OWNER.

Action:

```text
DELETE TripMember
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

`getPublicPlan()` chỉ trả persisted `PUBLISHED` metadata/snapshot. Plan ẩn và không tồn tại đều thành `PUBLIC_PLAN_NOT_FOUND`; không join Trip nguồn hoặc Liveblocks room.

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
vector database / embedding pipeline / AI provider
```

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
18. Route optimization chỉ preview, không mutate Plan.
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
