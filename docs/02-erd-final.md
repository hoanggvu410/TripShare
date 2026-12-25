# TripShare — Data Model (ERD)

Tài liệu này mô tả 13 bảng vật lý của TripShare v1, gồm authentication persistence, private Trip core và `PublicPlan` của Community. Đây là nguồn tham chiếu khi viết `schema.prisma`.

## Sơ đồ quan hệ

```mermaid
erDiagram
    USER ||--o{ TRIP : creates
    USER ||--o{ ACCOUNT : links
    USER ||--o{ AUTH_TOKEN : owns
    USER ||--o{ TRIP_MEMBER : "tham gia qua"
    TRIP ||--o{ TRIP_MEMBER : has
    TRIP ||--o{ PLACE : contains
    TRIP ||--o{ ITINERARY : has
    TRIP ||--o{ EXPENSE : has
    TRIP ||--|| YJS_DOCUMENT : "đồng bộ qua"
    USER ||--o{ PLACE : adds
    PLACE ||--o{ COMMENT : has
    USER ||--o{ COMMENT : writes
    ITINERARY ||--o{ ITINERARY_ITEM : contains
    PLACE ||--o{ ITINERARY_ITEM : "referenced in"
    USER ||--o{ EXPENSE : pays
    USER ||--o{ EXPENSE : creates
    EXPENSE ||--o{ EXPENSE_SPLIT : "split into"
    USER ||--o{ EXPENSE_SPLIT : owes
    TRIP ||--o{ SETTLEMENT_PAYMENT : records
    USER ||--o{ SETTLEMENT_PAYMENT : "pays (from)"
    USER ||--o{ SETTLEMENT_PAYMENT : "receives (to)"
    USER ||--o{ SETTLEMENT_PAYMENT : marks
    USER ||--o{ PUBLIC_PLAN : authors
    TRIP o|--o| PUBLIC_PLAN : publishes
    PUBLIC_PLAN o|--o{ TRIP : cloned_as
    USER o|--o{ TRIP : attributed_as_source_author

    USER {
        string id PK
        string name "nullable"
        string email UK
        string passwordHash
        datetime emailVerified
        string image
        string status
        datetime createdAt
        datetime updatedAt
    }
    ACCOUNT {
        string id PK
        string userId FK
        string type
        string provider
        string providerAccountId
        string refreshToken
        string accessToken
        int expiresAt
        string tokenType
        string scope
        string idToken
        string sessionState
    }
    AUTH_TOKEN {
        string id PK
        string userId FK
        string type
        string tokenHash UK
        datetime expiresAt
        datetime usedAt
        datetime createdAt
    }
    TRIP {
        string id PK
        string name
        string description
        string destination
        date startDate
        date endDate
        string currency
        string planMode
        string createdBy FK
        string sourcePublicPlanId FK
        string sourceAuthorId FK
        string sourceAuthorNameSnapshot
        string coverKey
        datetime createdAt
        datetime updatedAt
    }
    TRIP_MEMBER {
        string id PK
        string tripId FK
        string userId FK
        string role
        string nickname
        datetime joinedAt
    }
    PLACE {
        string id PK
        string tripId FK
        string name
        string address
        float latitude
        float longitude
        string category
        string addedBy FK
        datetime createdAt
        datetime archivedAt
    }
    COMMENT {
        string id PK
        string placeId FK
        string userId FK
        string content
        int rating
        datetime createdAt
    }
    ITINERARY {
        string id PK
        string tripId FK
        date date
        int dayIndex
        string notes
    }
    ITINERARY_ITEM {
        string id PK
        string itineraryId FK
        string placeId FK
        int order
        datetime startTime
        string notes
    }
    EXPENSE {
        string id PK
        string tripId FK
        string paidBy FK
        string createdBy FK
        decimal amount
        string description
        string category
        string splitType
        datetime expenseDate
        datetime createdAt
    }
    EXPENSE_SPLIT {
        string id PK
        string expenseId FK
        string userId FK
        decimal amount
        float percentage
    }
    SETTLEMENT_PAYMENT {
        string id PK
        string tripId FK
        string fromUserId FK
        string toUserId FK
        decimal amount
        string createdBy FK
        datetime createdAt
    }
    YJS_DOCUMENT {
        string id PK
        string tripId FK UK
        bytes docState
        datetime updatedAt
    }
    PUBLIC_PLAN {
        string id PK
        string sourceTripId FK,UK
        string authorId FK
        string authorNameSnapshot
        string title
        string description
        string destination
        int durationDays
        string status
        json snapshot
        string coverKey
        datetime publishedAt
        datetime createdAt
        datetime updatedAt
    }
```

## Community domain — physical schema

```text
Private Trip + authoritative Yjs Plan
               ↓ OWNER publish
        PublicPlan snapshot
               ↓ public read / clone
        New independent private Trip
```

`PublicPlan` là public artifact tách khỏi live collaborative Trip. Public read không phụ thuộc vào Yjs state tại thời điểm đọc và private Yjs edits sau publish không tự động mutate snapshot.

`PublicPlan` dùng hybrid storage: metadata cần search/filter/sort nằm ở relational columns; Plan và Place công khai nằm trong JSON `snapshot`. Một Trip nguồn có tối đa một `PublicPlan`; republish ghi đè record đó và giữ nguyên `PublicPlan.id`.

Snapshot v1 có shape:

```json
{
  "schemaVersion": 1,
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
```

`key` và `placeKey` là snapshot-local keys, không phải private database IDs. `dayIndex` bắt đầu từ 1 và liên tục đến `durationDays`. `startTime` là optional local wall-clock time theo định dạng 24 giờ `HH:mm`; nó không chứa ngày hoặc timezone và được ghép với ngày tương ứng khi clone.

Public snapshot không chứa:

```text
Expense
ExpenseSplit
TripMember
private Comment
YjsDocument bytes / Liveblocks state
createdBy / addedBy và private-only metadata
exact calendar dates
```

## Chi tiết từng bảng

### User
Tài khoản người dùng hệ thống — độc lập với trip, 1 user có thể tham gia nhiều trip.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| name | String? | optional | display name từ local input/provider khi có; không fabricate persisted name từ email |
| email | String | **Unique** | email đăng nhập; khi `DELETED`, thay bằng tombstone duy nhất |
| passwordHash | String? | optional | Argon2id encoded hash; user đăng nhập Google có thể không có password |
| emailVerified | DateTime? | optional | email/password chỉ được đăng nhập khi field này đã có giá trị |
| image | String? | optional | avatar từ OAuth provider |
| status | Enum(`ACTIVE`, `DELETED`, `BANNED`) | mặc định `ACTIVE` | trạng thái account; không phải role trong trip |
| createdAt | DateTime | | |
| updatedAt | DateTime | | |

### Account

OAuth account record theo Auth.js adapter, dùng để link Google identity vào đúng `User`. Email/password credential vẫn nằm ở `User.passwordHash`; v1 dùng JWT session nên không có bảng `Session`.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| userId | String | **FK → User.id**, `onDelete: Cascade` | |
| type | String | | Auth.js provider account type |
| provider | String | | ví dụ `google` |
| providerAccountId | String | | ID account từ provider |
| refreshToken | String? | optional | provider credential; không expose cho client |
| accessToken | String? | optional | provider credential; không expose cho client |
| expiresAt | Int? | optional | provider token expiry theo adapter contract |
| tokenType | String? | optional | |
| scope | String? | optional | |
| idToken | String? | optional | |
| sessionState | String? | optional | |
| | | **Unique(provider, providerAccountId)** | một provider identity chỉ link một User |

Prisma Client field names/types must match the selected Auth.js adapter contract. Use `@map` only for physical column naming when needed; verify adapter compatibility before migration 001. Do not add `Session` or a second verification-token table merely to copy a template because v1 uses JWT sessions and shared `AuthToken`.

### AuthToken

Một bảng token dùng chung cho email verification và password reset. Raw token chỉ gửi qua email; database chỉ lưu hash.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| userId | String | **FK → User.id**, `onDelete: Cascade` | account mà token được cấp cho |
| type | Enum(`EMAIL_VERIFY`, `PASSWORD_RESET`) | | không được dùng token sai flow |
| tokenHash | String | **Unique** | cryptographic hash của random token; không lưu raw token |
| expiresAt | DateTime | | token hết hạn không được consume |
| usedAt | DateTime? | optional | set atomically khi consume thành công |
| createdAt | DateTime | | |

JWT session không được persist thành row trong v1. `AuthToken` không dùng cho invitation token; invitation vẫn là signed token riêng không có bảng persistence.

### Trip
Một chuyến đi cụ thể — đơn vị gốc mà mọi dữ liệu khác (place, itinerary, expense) đều thuộc về.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| name | String | | |
| description | String? | optional | |
| destination | String | | nhãn điểm đến bắt buộc do user nhập; dùng cho Trip UI và prefill publication, không thay thế `Place` hoặc lưu media |
| startDate | DateTime | `@db.Date` | ngày lịch; API `YYYY-MM-DD`, không mang timezone/timestamp semantics |
| endDate | DateTime | `@db.Date` | ngày lịch; API `YYYY-MM-DD`, không mang timezone/timestamp semantics |
| currency | String | | mã tiền tệ ISO 4217 của trip, mặc định `VND`; v1 chỉ cho phép 1 loại tiền tệ trong mỗi trip |
| planMode | Enum(`VIEW`, `EDIT`) | | mặc định `EDIT`; chỉ kiểm soát quyền chỉnh sửa **Plan**, không ảnh hưởng Expense Tracking |
| createdBy | String | **FK → User.id** | |
| sourcePublicPlanId | String? | **FK → PublicPlan.id**, optional, `onDelete: Restrict` | lineage của Trip clone; null với Trip được tạo trực tiếp |
| sourceAuthorId | String? | **FK → User.id**, optional, `onDelete: Restrict` | tác giả gốc tại thời điểm clone; không cấp quyền vào nguồn |
| sourceAuthorNameSnapshot | String? | optional | tên attribution cố định tại thời điểm clone |
| likeCount | Int | mặc định 0, **Check >= 0** | Đợt B: luôn bằng số hàng `PublicPlanLike` của plan; chỉ đổi trong transaction like/unlike |
| viewCount | Int | mặc định 0, **Check >= 0** | Đợt B: số lượt xem đã dedupe theo (người xem, ngày UTC); không tính lại được |
| coverKey | String? | `VARCHAR(64)`, optional, **không CHECK** | M9-F5: key ảnh bìa trong catalog `src/shared/covers/catalog.ts`; chỉ OWNER đổi qua `PUT /cover`; `NULL` = marble. Server chỉ ghi key có trong catalog; key đã bị bỏ khỏi catalog vẫn được đọc lại và UI fallback marble |
| createdAt | DateTime | | |
| updatedAt | DateTime | | |

### TripMember
Bảng trung gian **User ↔ Trip**, mang theo vai trò và biệt danh trong ngữ cảnh trip đó.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| tripId | String | **FK → Trip.id** | |
| userId | String | **FK → User.id** | |
| role | Enum(`OWNER`, `MEMBER`) | | |
| nickname | String? | optional | biệt danh riêng cho trip này, khác `User.name` |
| joinedAt | DateTime | | |
| | | **Unique(tripId, userId)** | 1 user chỉ có đúng 1 role/nickname trong 1 trip |

### Place
Một địa điểm được thêm vào trip (quán ăn, điểm tham quan, chỗ ở...). Thuộc về đúng 1 trip — không dùng chung giữa các trip khác nhau, vì ghi chú/feedback đi kèm luôn gắn với ngữ cảnh chuyến đi cụ thể.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| tripId | String | **FK → Trip.id** | |
| name | String | | |
| address | String? | optional | |
| latitude | Float | | |
| longitude | Float | | |
| category | String? | optional | quán ăn / điểm tham quan / chỗ ở... |
| addedBy | String | **FK → User.id** | |
| createdAt | DateTime | | |
| archivedAt | DateTime? | optional, mặc định `null` | `null` = active; khác `null` = tombstone/archived từ M4, ID không tái sử dụng |

### Comment
Ghi chú/feedback trên một địa điểm — nhiều người có thể để lại nhiều comment cho cùng 1 place.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| placeId | String | **FK → Place.id** | |
| userId | String | **FK → User.id** | |
| content | String | | |
| rating | Int? | optional | thang 1-5 |
| createdAt | DateTime | | |

### Itinerary
Một ngày cụ thể trong trip.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| tripId | String | **FK → Trip.id** | |
| date | DateTime | `@db.Date` | ngày lịch; API `YYYY-MM-DD`, không mang timezone/timestamp semantics |
| dayIndex | Int | | Ngày 1, Ngày 2... phục vụ sắp xếp/hiển thị |
| notes | String? | optional | ghi chú cấp ngày |
| | | **Unique(tripId, dayIndex)** | không trùng thứ tự ngày trong cùng trip |
| | | **Unique(tripId, date)** | một ngày thực tế chỉ có một itinerary trong cùng trip |

### ItineraryItem
Bảng trung gian **Itinerary ↔ Place**, mang theo thứ tự trong ngày — đây là dữ liệu chính được đồng bộ realtime và sắp xếp lại bởi route optimization.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| itineraryId | String | **FK → Itinerary.id** | |
| placeId | String | **FK → Place.id**, `onDelete: Restrict` | Chặn physical deletion khi read model còn tham chiếu; normal DELETE Place từ M4 chỉ archive, không xóa FK |
| order | Int | | vị trí trong ngày — dùng cho kéo-thả và route optimization |
| startTime | DateTime? | optional | giờ dự kiến ghé thăm |
| notes | String? | optional | |

### Expense
Một khoản chi tiêu trong trip.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| tripId | String | **FK → Trip.id** | |
| paidBy | String | **FK → User.id** | người đã trả; có thể khác người tạo expense |
| createdBy | String | **FK → User.id** | người tạo expense; chỉ user này được sửa/xóa expense trong v1 |
| amount | Decimal | | tổng số tiền |
| description | String | | |
| category | String? | optional | ăn uống / di chuyển / chỗ ở... |
| splitType | Enum(`EQUAL`, `PERCENTAGE`, `CUSTOM`) | | |
| expenseDate | DateTime | | |
| createdAt | DateTime | | |

### ExpenseSplit
Bảng trung gian **Expense ↔ User**, có trọng số (`amount`) — biểu diễn "trong khoản chi này, người X nợ bao nhiêu". Đây là input trực tiếp cho thuật toán debt simplification.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| expenseId | String | **FK → Expense.id** | |
| userId | String | **FK → User.id** | trỏ thẳng User, không qua TripMember (xem phần Quyết định thiết kế bên dưới) |
| amount | Decimal | | số tiền người này nợ trong khoản chi này |
| percentage | Float? | optional | chỉ có giá trị khi `Expense.splitType = PERCENTAGE` |
| | | **Unique(expenseId, userId)** | 1 user chỉ xuất hiện 1 lần trong 1 khoản chi |

### SettlementPayment
Một lần đánh dấu "đã trả" cho **đúng toàn bộ** một giao dịch đang được gợi ý trong settlement (FEAT-01 S1–S8, migration `20261019000000_settlement_payment`). Payment là khoản tiền đã trả thật và được cộng vào balance; không có trả một phần hay số tiền tự nhập.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | cuid |
| tripId | String | **FK → Trip.id**, `onDelete: Cascade` | xóa Trip xóa luôn payment |
| fromUserId | String | **FK → User.id**, `onDelete: Restrict` | người trả; có thể đã rời trip hoặc `DELETED`/`BANNED` |
| toUserId | String | **FK → User.id**, `onDelete: Restrict` | người nhận; **Check `fromUserId <> toUserId`** |
| amount | Decimal(20,4) | **Check > 0** | bằng đúng số tiền của giao dịch gợi ý lúc tick, theo precision của `Trip.currency` |
| createdBy | String | **FK → User.id**, `onDelete: Restrict` | người tick (payer hoặc payee) |
| createdAt | DateTime (timestamptz(3)) | default `clock_timestamp()` | không dùng `now()`; xem quyết định #2 |
| | | **Index(tripId, createdAt DESC, id DESC)** | đọc settlement và thứ tự phát lại |

Hai `CHECK` được thêm bằng SQL trong migration vì Prisma không biểu diễn được:

```sql
ALTER TABLE "SettlementPayment"
  ADD CONSTRAINT "SettlementPayment_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "SettlementPayment_distinct_parties" CHECK ("fromUserId" <> "toUserId");
```

Payment không có sửa (chỉ tạo và xóa vật lý khi bỏ tick), không được publish và không được clone.

### YjsDocument
Snapshot trạng thái CRDT của toàn bộ itinerary trong 1 trip. Trong quá trình collaborative editing, **Yjs document là authoritative state** cho thứ tự và nội dung itinerary được đồng bộ realtime giữa các client.

`Itinerary` và `ItineraryItem` vẫn tồn tại dưới dạng **relational domain/read model** để phục vụ truy vấn, authorization, hiển thị dữ liệu ngoài phiên realtime và các xử lý như route optimization. Việc materialize/synchronize dữ liệu từ Yjs sang relational model được thực hiện có chủ đích ở tầng service/persistence; chi tiết được định nghĩa trong `docs/07-realtime-sync.md`.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | |
| tripId | String | **FK → Trip.id**, **Unique** | 1 trip = đúng 1 document |
| docState | Bytes | | snapshot nhị phân Yjs (`Y.encodeStateAsUpdate`) |
| updatedAt | DateTime | | thời điểm snapshot gần nhất được persist |

### PublicPlan

Public artifact ổn định dùng cho Explore, public detail và clone. Public read chỉ đọc bảng này, không join private Trip hoặc Yjs state.

| Trường | Kiểu | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | ID ổn định qua các lần republish |
| sourceTripId | String? | **FK → Trip.id**, **Unique**, optional, `onDelete: Restrict` | service phải unpublish và null field trước khi hard-delete Trip; không expose public |
| authorId | String | **FK → User.id**, `onDelete: Restrict` | user đã publish; User không hard delete trong v1 |
| authorNameSnapshot | String | | tên tác giả tại lần publish/republish gần nhất |
| title | String | | public metadata, searchable |
| description | String? | optional | public metadata, searchable |
| destination | String | | searchable và filterable |
| durationDays | Int | **Check > 0** | derive từ `snapshot.days`; filterable |
| status | Enum(`PUBLISHED`, `UNPUBLISHED`) | mặc định `PUBLISHED` | first publish tạo `PUBLISHED` |
| snapshot | Json | | public-safe Plan/Place snapshot có `schemaVersion` |
| coverKey | String? | `VARCHAR(64)`, optional, **không CHECK** | M9-F5: copy từ `Trip.coverKey` tại lần publish/republish gần nhất; đổi ảnh bìa Trip sau đó không mutate cột này cho tới republish; clone copy giá trị này sang Trip mới |
| publishedAt | DateTime | | thời điểm publish/republish gần nhất; sort `latest` |
| createdAt | DateTime | | thời điểm publish lần đầu |
| updatedAt | DateTime | | thời điểm record thay đổi gần nhất |

`Unique(sourceTripId)` cho phép nhiều giá trị `NULL` theo semantics của PostgreSQL, nhưng không cho hai publication cùng trỏ một Trip đang tồn tại. JSON shape và cross-field invariants được validate tại service layer trước khi ghi.

Ba lineage field của `Trip` có invariant all-or-none: Trip tạo trực tiếp có cả ba field `NULL`; Trip clone có cả `sourcePublicPlanId`, `sourceAuthorId`, `sourceAuthorNameSnapshot`. Clone service giữ invariant này và database `CHECK` ngăn dữ liệu sai đi qua write path khác.

Migration PostgreSQL phải thêm các `CHECK` mà Prisma schema không biểu diễn trực tiếp:

```sql
-- PublicPlan
CHECK ("durationDays" > 0)
CHECK ("status" <> 'PUBLISHED' OR "sourceTripId" IS NOT NULL)

-- Trip
CHECK (
  ("sourcePublicPlanId" IS NULL AND "sourceAuthorId" IS NULL AND "sourceAuthorNameSnapshot" IS NULL)
  OR
  ("sourcePublicPlanId" IS NOT NULL AND "sourceAuthorId" IS NOT NULL AND "sourceAuthorNameSnapshot" IS NOT NULL)
)
```

`onDelete: Restrict` buộc service thực hiện lifecycle operation đã định nghĩa thay vì vô tình cascade/xóa liên kết nguồn. JSON shape và các invariant tham chiếu bên trong snapshot vẫn do service validate.

## Engagement của PublicPlan (Đợt B, migration `20261103000000_public_plan_engagement`)

Migration chỉ thêm. `commentCount` và `cloneCount` **không có cột**: tính khi đọc (xem `docs/plans/31`, B-D8).

### PublicPlanLike

| Field | Type | Ràng buộc | Ghi chú |
|---|---|---|---|
| publicPlanId | String | **PK (cùng userId)**, FK → PublicPlan.id, `onDelete: Cascade` | |
| userId | String | **PK**, FK → User.id, `onDelete: Restrict` | tài khoản `DELETED`/`BANNED` vẫn giữ like |
| createdAt | Timestamptz(3) | mặc định now | |

Index `(userId)`. Bỏ like = xóa hàng (công tắc bật/tắt).

### PublicPlanView

Chỉ để chống đếm trùng `PublicPlan.viewCount`.

| Field | Type | Ràng buộc | Ghi chú |
|---|---|---|---|
| publicPlanId | String | **PK**, FK → PublicPlan.id, `onDelete: Cascade` | |
| viewerKey | Char(32) | **PK** | 32 hex đầu của sha256(`u:`+userId) hoặc sha256(`g:`+IP+`|`+User-Agent); không lưu IP/UA thô |
| day | Date | **PK** | ngày UTC của lượt xem |

Index `(day)`. Xóa cứng hàng cũ hơn hôm qua (xác suất 1% mỗi lượt xem được ghi); `viewCount` giữ nguyên.

### PublicPlanComment

| Field | Type | Ràng buộc | Ghi chú |
|---|---|---|---|
| id | String | **PK** | cuid |
| publicPlanId | String | FK → PublicPlan.id, `onDelete: Cascade` | |
| authorId | String | FK → User.id, `onDelete: Restrict` | |
| content | Text | **Check** `char_length BETWEEN 1 AND 1000 AND btrim(content) <> ''` | văn bản thuần |
| deletedAt | Timestamptz(3)? | | **xóa mềm**: không bao giờ trả qua API; nội dung giữ để tra soát |
| createdAt | Timestamptz(3) | mặc định now | |

Index `(publicPlanId, createdAt DESC, id DESC)` và `(authorId)`. Khi đọc, ẩn bình luận có `deletedAt` và bình luận của tác giả `BANNED` (không sửa dữ liệu; gỡ cấm thì hiện lại); tác giả `DELETED` hiện tên "Deleted user".

Index mới khác: `PublicPlan(status, likeCount DESC, id DESC)` cho "Most liked"; `Trip(sourcePublicPlanId)` cho `cloneCount`.

## TripPhoto (Đợt D, migration `20261105000000_trip_photo`)

Ảnh của một Trip. File nằm ở Vercel Blob; bảng chỉ giữ thông tin để hiển thị và xóa.

| Field | Type | Ràng buộc | Mô tả |
|---|---|---|---|
| id | String (cuid) | PK | |
| tripId | String | FK → Trip, `ON DELETE CASCADE` | |
| uploadedBy | String | FK → User, `ON DELETE RESTRICT` | Người tải: thành viên bất kỳ của Trip (plan 41 L21; trước đó chỉ OWNER) |
| storageKey | Text | | Pathname trên Blob, dùng cho `del()` |
| url | Text | | URL công khai của file (hậu tố ngẫu nhiên) |
| contentType | VarChar(32) | CHECK `image/webp` hoặc `image/jpeg` | |
| sizeBytes | Int | CHECK > 0 | |
| width, height | Int | CHECK 1..4096 | |
| caption | VarChar(80) | null được | |
| position | Int | CHECK ≥ 0 | Thứ tự trong Trip, 0-based, dày; 0 là ảnh bìa |
| publishedPosition | Int | null được, CHECK ≥ 0 | Thứ tự trên plan công khai, gán cho mọi ảnh **`shareable`** lúc publish/republish, dày từ 0; null = chưa công khai |
| shareable | Boolean | mặc định `true` | L21: người tải cho phép đưa ảnh lên Explore. Ảnh OWNER tải mặc định `true`, ảnh MEMBER tải `false` |
| publicBlockedAt | Timestamptz(3) | null được; CHECK `TripPhoto_blocked_not_shareable` | L21: admin gỡ ảnh khỏi Explore; khi có giá trị thì `shareable = false` và `publishedPosition` null |
| createdAt, updatedAt | Timestamptz(3) | | |

Index `(tripId, position)` và `(tripId, publishedPosition)`. Ảnh công khai của một PublicPlan là các `TripPhoto` của `sourceTripId` có `publishedPosition` khác null; clone không copy ảnh. Hai cột L21 đến từ migration `20261226000000_photo_sharing`.

`ContentReport` (plan 41 L14) có thêm `photoId VARCHAR(64)` (L21, không FK: báo cáo còn lại khi ảnh bị xóa). CHECK `ContentReport_target_check` (migration `20261226010000_content_report_photo_target`): plan → `targetKey = 'PLAN'`; bình luận → `targetKey = commentId`; ảnh → `targetKey = photoId`; không bao giờ có cả `commentId` và `photoId`.

## TripMemberRemoval (Đợt H, migration `20261123000000_trip_member_removal`)

Ghi lại lần OWNER xóa một member, để link mời tạo trước lúc xóa không cho người đó vào lại (plan 37 H-D6). Người tự rời không có dòng nào.

| Field | Type | Ràng buộc | Mô tả |
|---|---|---|---|
| tripId | String | PK (cùng userId), FK → Trip, `ON DELETE CASCADE` | |
| userId | String | PK (cùng tripId), FK → User, `ON DELETE CASCADE` | User chỉ bị xóa mềm nên cascade không xảy ra trong thực tế |
| removedAt | Timestamptz(3) | | App ghi `new Date()` (cùng đồng hồ với `iat` của token mời), không có default ở DB |

Index `(userId)`. Xóa lại cùng người thì cập nhật `removedAt`. `acceptTripInvite` từ chối token có `iat * 1000 <= removedAt` (`403 MEMBER_REMOVED`); vào lại bằng link mới thì dòng này bị xóa trong cùng transaction tạo `TripMember`. Migration chỉ tạo bảng, không đổi dữ liệu cũ.

## AssistantConversation (plan 41 L24, migration `20261226020000_assistant_conversation`)

Một cuộc trò chuyện với trợ lý AI, chỉ người tạo đọc được. Giữ 30 cuộc mới nhất mỗi người, 60 tin mới nhất mỗi cuộc.

| Field | Type | Ràng buộc | Mô tả |
|---|---|---|---|
| id | String (cuid) | PK | |
| userId | String | FK → User, `ON DELETE CASCADE` | Xóa tài khoản cũng xóa dòng (service, vì User chỉ bị xóa mềm) |
| tripId | String? | FK → Trip, `ON DELETE SET NULL` | Trip được chọn khi bắt đầu |
| title | VarChar(80) | | Câu hỏi đầu tiên, rút gọn |
| messages | Jsonb | CHECK là mảng | `{ role, content, places[] }[]` |
| createdAt, updatedAt | Timestamptz(3) | | |

Index `(userId, updatedAt)` và `(tripId)`.

## RateLimitBucket (M9-B2)

| Field | Type | Ràng buộc | Mô tả |
|---|---|---|---|
| key | VarChar(128) | PK (cùng windowStart) | `<rule>:<sha256 của IP/email/user id>`, không lưu giá trị thô |
| windowStart | Timestamptz(3) | PK | Đầu cửa sổ cố định |
| count | Int | default 0 | Số request trong cửa sổ, tăng nguyên tử bằng `INSERT … ON CONFLICT DO UPDATE` |

Index `windowStart` để xóa cửa sổ cũ hơn 24 giờ (xóa ngẫu nhiên ~1% request). Không FK; không dữ liệu nghiệp vụ.

## Quyết định thiết kế đáng chú ý

**1. Một `YjsDocument` cho toàn bộ trip, không tách theo từng ngày.**
Lý do: itinerary cho phép kéo-thả địa điểm **giữa các ngày khác nhau**. Nếu mỗi ngày là 1 document riêng, thao tác này phải đồng bộ 2 document cùng lúc — phức tạp và dễ lỗi hơn nhiều so với việc toàn bộ itinerary nằm trong 1 cấu trúc Yjs duy nhất.

Trong collaborative editing, **Yjs là source of truth**. `Itinerary`/`ItineraryItem` là relational domain/read model được materialize từ trạng thái Yjs theo cơ chế persistence xác định trong `docs/07-realtime-sync.md`; không coi hai representation là hai nguồn dữ liệu độc lập có quyền ghi song song.

**2. `SettlementPayment` ghi nhận giao dịch đã trả; settlement vẫn tính live (FEAT-01, thay quyết định cũ "không có `SettlementRecord`").**
Kết quả chia tiền (`GET /api/v1/trips/:tripId/settlement`) vẫn được tính **live** mỗi lần gọi; không lưu kết quả settlement. Bảng `SettlementPayment` chỉ lưu sự kiện "A đã trả B đúng số tiền của một giao dịch gợi ý". Payment được cộng vào balance (`balance[from] += amount`, `balance[to] -= amount`), nên vấn đề cũ (thêm expense sau khi đã đánh dấu làm kết quả đổi) không còn là mâu thuẫn: tiền đã trả vẫn được tính, phần còn lại được tính lại từ balance hiện tại, kể cả có thể sinh giao dịch chiều ngược lại.

Danh sách giao dịch gợi ý là **danh sách ổn định** (D-FEAT01-S10): greedy chạy trên balance chỉ từ Expense, rồi phát lại payment theo `(createdAt ASC, id ASC)`; payment khớp một dòng thì chỉ bỏ dòng đó. Vì thứ tự phát lại là một phần của thuật toán, `createdAt` mặc định `clock_timestamp()` (thời điểm chạy câu lệnh, sau khi đã giữ khóa Trip) thay vì `now()` (thời điểm transaction bắt đầu), để thứ tự `createdAt` trùng thứ tự commit. Chi tiết: `docs/06-debt-simplification-revised.md` §3A.

**3. `ExpenseSplit.userId` trỏ thẳng `User.id`, không qua `TripMember.id`.**
Giữ đơn giản, tránh thêm 1 lớp join không cần thiết cho quy mô dữ liệu này. Khi cần hiển thị biệt danh (nickname) thay vì tên thật trong kết quả settlement, tầng service join `userId` với `TripMember` theo cặp `(tripId, userId)` để lấy `nickname`, fallback về nullable `User.name` rồi safe presentation label nếu cần. Việc này xử lý ở tầng đọc dữ liệu (service/query), không ảnh hưởng đến cấu trúc bảng và không expose private email không cần thiết.


**4. Invitation dùng signed token, không thêm bảng `TripInvitation` ở v1.**
Owner tạo invite link chứa signed token có thời hạn; v1 không gửi lời mời qua email. Token mang tối thiểu `tripId`, thời điểm hết hạn và dữ liệu cần thiết để xác nhận lời mời; server kiểm tra chữ ký và expiry trước khi tạo `TripMember`. Cách này giữ schema gọn và phù hợp quy mô v1. Revocation từng lời mời chưa được hỗ trợ ở v1; nếu sau này cần audit/revoke invitation riêng lẻ thì mới bổ sung persistence cho invitation.

**5. `Trip.createdBy` và `TripMember.OWNER` phải nhất quán.**
Khi tạo trip, service thực hiện cùng một transaction để tạo `Trip` và dòng `TripMember` với `userId = createdBy`, `role = OWNER`. v1 không hỗ trợ transfer ownership. Invariant này được enforce ở application/service layer vì database schema hiện tại không biểu diễn trực tiếp được quan hệ bắt buộc đó.

**6. Mỗi trip chỉ dùng một loại tiền tệ trong v1.**
`Trip.currency` lưu mã ISO 4217, mặc định `VND`. Tất cả `Expense.amount` và `ExpenseSplit.amount` trong trip được hiểu theo currency này. Đây **không phải multi-currency**: một trip không được trộn nhiều loại tiền tệ; hỗ trợ quy đổi giữa các currency được để dành cho phiên bản sau.

**7. `Itinerary.date` và `dayIndex` cùng tồn tại nhưng phải giữ invariant.**
`dayIndex` phục vụ sắp xếp/hiển thị thuận tiện, còn `date` biểu diễn ngày lịch thực tế. Ba field `Trip.startDate`, `Trip.endDate`, `Itinerary.date` map PostgreSQL `DATE` (`DateTime @db.Date` trong Prisma nếu cần) và API `YYYY-MM-DD`; không serialize thành UTC-midnight timestamp. Service phải đảm bảo `Trip.startDate <= Itinerary.date <= Trip.endDate`, đồng thời schema giữ `Unique(tripId, dayIndex)` và `Unique(tripId, date)` để tránh dữ liệu mâu thuẫn.


**8. `Trip.planMode` chỉ áp dụng cho Plan, không áp dụng cho Expense Tracking.**
`planMode` có hai giá trị `VIEW` và `EDIT`, mặc định `EDIT`. Owner luôn có quyền chỉnh sửa Plan và là người duy nhất được đổi mode. Khi ở `VIEW`, member chỉ được đọc Plan và thêm/xóa comment của chính mình; các thao tác ghi vào itinerary/place/Yjs bị chặn. Khi ở `EDIT`, member được cộng tác chỉnh sửa itinerary/place. Expense Tracking dùng permission riêng và không kiểm tra `planMode`.

**9. `Expense.createdBy` tách biệt với `Expense.paidBy`.**
`paidBy` biểu diễn người thực tế thanh toán; `createdBy` biểu diễn người nhập khoản chi vào hệ thống. Hai user có thể khác nhau. Trong v1, chỉ `createdBy` mới được sửa/xóa expense, kể cả owner cũng không override expense do người khác tạo.

**10. `User` sử dụng soft delete; auth token dùng persistence riêng.**
Không xóa physical row khỏi database vì dữ liệu lịch sử như `Expense`, `SettlementPayment`, `Comment`, `Place` vẫn tham chiếu `User.id`.

Khi chuyển account sang `DELETED`, service phải trong cùng transaction: cập nhật `status`, thay email gốc bằng một tombstone duy nhất, invalidate mọi `AuthToken` chưa dùng và delete/unlink mọi OAuth `Account` thuộc User. Ví dụ tombstone: `deleted+<userId>@tombstone.invalid`. Email gốc và provider identity không còn bị giữ bởi User cũ nên có thể tạo/link một `User` mới. User row và historical domain foreign keys vẫn được giữ.

Khi chuyển account sang `BANNED`, service đổi `status`, invalidate token nhưng giữ nguyên email và OAuth `Account`. Vì `User.email` và `Unique(provider, providerAccountId)` vẫn bị giữ, email/provider identity bị ban không thể tạo hoặc link một `User` mới.

User có account soft delete riêng; từ M4, Place có tombstone/soft delete riêng qua `archivedAt`. `Trip`, `Expense`, `Comment`, `TripMember`, `Itinerary`, `ExpenseSplit`, `SettlementPayment` và `YjsDocument` không có soft-delete flow v1.

Google OAuth identity lưu trong `Account`. Email verification/password reset dùng `AuthToken` đã hash, có expiry và `usedAt` để enforce one-time consumption. JWT session không cần bảng `Session`.

**11. `PublicPlan` là hybrid snapshot, không phải public view của `Trip`.**
Publish đọc authoritative Plan state hiện tại, tạo public-safe JSON snapshot và lưu metadata quan hệ. Private edit không tự cập nhật publication; republish giữ ID, thay metadata/snapshot và cập nhật `publishedAt`. Unpublish đổi `status`, không xóa row.

**12. Public dates và clone lineage không phụ thuộc lịch hoặc ID riêng tư của nguồn.**
Snapshot dùng relative `Day 1…N`, snapshot-local place keys và optional local time `HH:mm`. Clone nhận `startDate`, tạo toàn bộ ID/YjsDocument mới và lưu `sourcePublicPlanId`, `sourceAuthorId`, `sourceAuthorNameSnapshot` để attribution. Upload media và AI/vector infrastructure không thuộc v1 (ảnh bìa tuyển sẵn của M9-F5 xem quyết định 14). Like, lượt xem và bình luận công khai do Đợt B thêm (xem mục "Engagement của PublicPlan").

**13. D-M4-03 — Place tombstone/soft delete.** Migration M4 bổ sung nullable `Place.archivedAt`; migrations 001–003 không sửa. Normal DELETE chỉ đặt `archivedAt = now()` sau khi xác nhận authoritative Yjs hiện không tham chiếu Place; nếu đang tham chiếu, trả `409 PLACE_IN_USE` và client gỡ tham chiếu qua Yjs trước. DELETE không mutate Yjs. Place đã archive không xuất hiện trong catalog/list/detail bình thường, không thể PATCH/chọn cho item mới/restore trong v1; ID không tái sử dụng, tạo lại địa điểm thực tế phải có ID mới. Comment và User relation lịch sử vẫn được giữ. Tham chiếu Yjs về Place đã archive cùng Trip là tombstone hợp lệ, khác với ID không tồn tại hoặc thuộc Trip khác (cả hai invalid); materialized itinerary có thể giữ FK tới row archive để render trạng thái an toàn “Removed place”, không hồi sinh Place. Trip deletion vẫn physical cascade cả active và archived Place sau khi xóa itinerary projection.

**14. M9-F5 — Ảnh bìa tuyển sẵn (`coverKey`).** Migration `20261020000000_trip_cover` thêm `Trip.coverKey` và `PublicPlan.coverKey` (`VARCHAR(64) NULL`), không sửa migration cũ. Không có DB `CHECK` theo catalog để thêm/bớt ảnh chỉ cần sửa `src/shared/covers/catalog.ts`. Giá trị là key catalog công khai, không phải dữ liệu riêng tư và không phải URL; không có bảng media hay upload (`docs/plans/26-m9-trip-covers-plan.md` C1–C9).

## Vì sao các bảng trung gian này tồn tại (không gộp thành field đơn)

| Bảng trung gian | Vì sao không thể thay bằng 1 field đơn |
|---|---|
| `TripMember` | Quan hệ n-n giữa User và Trip (1 user nhiều trip, 1 trip nhiều user), cần mang thêm dữ liệu riêng cho từng cặp (role, nickname) — không thể nhét vào `User` hay `Trip` |
| `ItineraryItem` | Quan hệ n-n giữa Itinerary và Place (1 địa điểm về lý thuyết có thể xuất hiện nhiều ngày, 1 ngày có nhiều địa điểm), cần trọng số riêng là thứ tự (`order`) |
| `ExpenseSplit` | Quan hệ n-n giữa Expense và User (1 khoản chi liên quan nhiều người, 1 người liên quan nhiều khoản chi), cần trọng số là số tiền từng người nợ — không thể suy ra nếu chỉ lưu `paidBy` trên `Expense` |

## Ràng buộc xóa dữ liệu (cascade behavior)

Khi xóa một `Trip` (chỉ OWNER được phép), transaction phải chuyển publication nguồn sang `UNPUBLISHED`, đặt `PublicPlan.sourceTripId = null`, xóa `Itinerary`/`ItineraryItem` read model trước để thỏa `Place ← ItineraryItem onDelete: Restrict`, rồi xóa Trip. Các dữ liệu con còn lại xóa theo cascade: `TripMember`, cả Place active lẫn archived (kéo theo `Comment`), `Expense` (kéo theo `ExpenseSplit`), `SettlementPayment`, `YjsDocument`. Normal DELETE Place không dùng physical cascade. `PublicPlan` và các Trip đã clone không cascade theo Trip nguồn.

`User` không bị hard delete trong v1. Account lifecycle được quản lý bằng `User.status`; không cascade delete `User`. Khi User chuyển sang `DELETED` hoặc `BANNED`, operation đó phải chuyển mọi `PublicPlan` do họ viết sang `UNPUBLISHED`. Xóa một thành viên khỏi trip chỉ xóa dòng `TripMember` tương ứng, không đụng đến tài khoản `User` hay dữ liệu ở các trip khác của họ.

Khi account bị disable, mọi `AuthToken.usedAt IS NULL` của User phải được đánh dấu đã dùng trong cùng lifecycle transaction để chúng không thể được consume sau đó. `DELETED` delete/unlink `Account`; `BANNED` giữ `Account`. Đây là lifecycle operation tường minh, không dựa vào hard-delete/cascade của User.

## Dữ liệu phục vụ route optimization

> **Đã bỏ (2026-10-25):** route optimization (M10) không còn trong lộ trình — quyết định của user, thay bằng AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Phần dưới giữ làm lịch sử thiết kế; không triển khai.

Stretch goal của v1 chỉ tối ưu **quãng đường** giữa các địa điểm trong một ngày. `Place.latitude` và `Place.longitude` là input đủ để xây weighted graph và áp dụng TSP heuristic.

v1 **không tối ưu theo giờ mở cửa, time window hoặc thời lượng tham quan**, vì các ràng buộc này cần mô hình dữ liệu và nguồn dữ liệu phức tạp hơn. Chúng được để dành cho phiên bản sau.

## Index cần cân nhắc thêm (ngoài PK/FK/Unique đã liệt kê)

- `TripMember(userId)` — truy vấn "danh sách trip của user" là thao tác thường xuyên
- `Account(userId)` và `Unique(provider, providerAccountId)` — resolve/link OAuth identity
- `AuthToken(userId, type, usedAt, expiresAt)` — tìm và vô hiệu hóa token theo account/flow; `tokenHash` đã có unique index
- `Expense(tripId)`, `Place(tripId)`, `Itinerary(tripId)` — mọi trang chi tiết trip đều query theo `tripId`
- `SettlementPayment(tripId, createdAt DESC, id DESC)` — settlement đọc mọi payment của trip; `fromUserId`, `toUserId`, `createdBy` có index riêng cho FK `Restrict`
- M4 đo active-Place query với `archivedAt IS NULL`; chỉ thêm partial/composite index nếu cần, không thêm index hoặc trạng thái phụ mặc định.
- `ItineraryItem(itineraryId, order)` — phục vụ sắp xếp hiển thị đúng thứ tự ngay từ query, không sort ở application layer
- `PublicPlan(status, publishedAt DESC, id DESC)` — Explore chỉ lấy publication đang hiện và phân trang latest bằng cursor `(publishedAt, id)`
- expression index B-tree trên `(status, lower(destination), durationDays, publishedAt DESC, id DESC)` — hỗ trợ destination exact case-insensitive, có thể kết hợp duration và latest cursor
- B-tree index trên `(status, durationDays, publishedAt DESC, id DESC)` — hỗ trợ duration filter khi không có destination
- expression index GIN trên `to_tsvector('simple', title || ' ' || destination || ' ' || coalesce(description, ''))` — text search bằng `plainto_tsquery('simple', q)`; tạo bằng SQL migration
- `PublicPlan(authorId, status)` — unpublish toàn bộ publication khi author chuyển sang `DELETED`/`BANNED`
- `PublicPlan(status, likeCount DESC, id DESC)` — Explore `sort=likes` (Đợt B); `Trip(sourcePublicPlanId)` — đếm clone
