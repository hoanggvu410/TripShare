# TripShare — Community Decisions

Tài liệu này khóa các quyết định sản phẩm và kiến trúc cho Community v1. Nó thay thế các mục Community còn unresolved trong `TRIPSHARE-CODEX-HANDOFF.md`.

Phạm vi Community v1:

```text
Publish Plan
Explore Public Plans
Clone Public Plan
```

Các quyết định này đã được phản ánh thành physical schema/API/service/test contract trong `docs/02`–`docs/05`, `docs/09` và thứ tự triển khai trong `docs/plans/12-implementation-plan.md`.

---

# 1. Product boundary

Community tập trung vào reusable travel plans, không phải social network.

```text
Private Trip
    ↓ OWNER publish
PublicPlan snapshot
    ↓ public Explore / read
    ↓ authenticated clone
New independent private Trip
```

Không có trong v1:

```text
likes
public comments
follow system
DM/chat
notification/activity feed
algorithmic social feed
social graph
uploaded cover image/media
```

Ngoại lệ M9-F5 (user duyệt 2026-10-20, `docs/plans/26-m9-trip-covers-plan.md`): OWNER chọn một **ảnh bìa tuyển sẵn** từ catalog cố định (`coverKey`), không upload, không URL ngoài. Xem mục 3.1.

---

# 2. PublicPlan storage

Quyết định: **hybrid storage**.

```text
relational metadata
+
JSON Plan/Place snapshot
```

Metadata cần query/filter/sort nằm trong relational columns. Nội dung Plan và Place ổn định để public read/clone nằm trong một versioned JSON snapshot.

## 2.1 Relational metadata

Physical ERD tiếp theo phải biểu diễn tối thiểu:

| Field | Contract |
|---|---|
| `id` | PublicPlan ID ổn định |
| `sourceTripId` | nullable internal FK; Unique khi có giá trị |
| `authorId` | FK tới User đã publish |
| `authorNameSnapshot` | tên tác giả tại lần publish/republish gần nhất |
| `title` | required, searchable |
| `description` | optional, searchable |
| `destination` | required, searchable/filterable |
| `durationDays` | required positive integer, filterable |
| `status` | `PUBLISHED` hoặc `UNPUBLISHED` |
| `snapshot` | JSON public-safe Plan/Place snapshot |
| `coverKey` | M9-F5: key ảnh bìa catalog hoặc `NULL`; copy từ Trip khi publish/republish |
| `publishedAt` | thời điểm publish/republish gần nhất; dùng cho sort latest |
| `createdAt` | thời điểm tạo PublicPlan lần đầu |
| `updatedAt` | thời điểm record thay đổi gần nhất |

Một Trip nguồn có tối đa một `PublicPlan` record. Republish không tạo ID hoặc version record mới.

`sourceTripId` và `authorId` là internal metadata; public response không cần expose private Trip ID.

## 2.2 Snapshot contract

Snapshot phải có `schemaVersion` để hỗ trợ đọc/migrate dữ liệu về sau.

Logical shape:

```text
snapshot
├── schemaVersion
├── notes? (trip-wide notes, M9-F7; chỉ có khi Plan có note lúc publish)
├── places[]
│   ├── snapshot-local key
│   ├── name
│   ├── address?
│   ├── latitude
│   ├── longitude
│   └── category?
└── days[]
    ├── dayIndex
    ├── notes?
    └── items[]
        ├── snapshot-local place key
        ├── order
        ├── startTime? (local HH:mm, ví dụ 08:30)
        └── notes?
```

`notes` cấp gốc là trường tùy chọn thêm ngày 2026-10-22 (M9-F7), giữ `schemaVersion: 1`: snapshot publish trước đó không có `notes` vẫn hợp lệ. Publish/republish copy `root.notes` của Yjs; sửa note sau publish không lên public tới khi republish; clone ghi lại `notes` vào Yjs của Trip mới.

Snapshot không dùng private `Trip`, `Place`, `Itinerary` hoặc `ItineraryItem` IDs làm public identity. Publish tạo snapshot-local keys; clone luôn remap thành database IDs mới.

`startTime` là optional local wall-clock time 24 giờ `HH:mm`, không chứa ngày hoặc timezone của Trip nguồn.

Snapshot không chứa:

```text
Expense
ExpenseSplit
TripMember
private Comment
YjsDocument bytes
Liveblocks room/auth state
createdBy / addedBy private ownership fields
private-only Trip metadata
exact calendar dates
```

---

# 3. Public metadata authoring

OWNER nhập:

```text
title
destination
description (optional)
```

UI có thể prefill `title`, `destination` và `description` từ `Trip.name`, `Trip.destination` và `Trip.description`, nhưng payload OWNER gửi là public metadata authoritative.

`durationDays` được derive từ snapshot day structure; client không tự gán giá trị mâu thuẫn.

Community v1 không có upload ảnh. Đợt D (plan 33) thêm ảnh của Trip (bảng `TripPhoto`, file ở Vercel Blob): mọi ảnh của Trip công khai khi publish/republish theo thứ tự `publishedPosition`, ảnh đầu là ảnh bìa; ảnh thêm hoặc đổi thứ tự sau đó chờ lần republish, xóa ảnh có hiệu lực ngay; clone không mang ảnh; DTO công khai chỉ có `url`, kích thước và chú thích.

## 3.1 Ảnh bìa tuyển sẵn (M9-F5)

- Ảnh bìa gắn với Trip (`Trip.coverKey`); chỉ OWNER chọn/bỏ qua `PUT /api/v1/trips/:tripId/cover`, không phụ thuộc `planMode`.
- Publish và republish copy `Trip.coverKey` hiện tại sang `PublicPlan.coverKey` trong cùng transaction publish. Giống snapshot, đổi ảnh bìa Trip sau publish **không** đổi ảnh public cho tới lần republish; UI quản lý publication gợi ý republish khi hai giá trị khác nhau.
- Clone copy `PublicPlan.coverKey` sang Trip mới (không đọc Trip nguồn).
- `coverKey` là key catalog công khai, đi qua allowlist hiện có như một trường thêm vào; Explore list, public detail và management DTO đều trả nó. Key không còn trong catalog → UI hiện marble.

---

# 4. Date model

PublicPlan dùng relative days:

```text
Day 1
Day 2
...
Day N
```

Không publish ngày lịch cụ thể của Trip nguồn.

Clone request bắt buộc có `startDate`. Service tính:

```text
Trip.endDate
=
startDate + (durationDays - 1 day)
```

Mỗi public `dayIndex` được ánh xạ sang ngày tương ứng của Trip clone.

Khi clone, service ghép `startTime` `HH:mm` với ngày clone tương ứng và giữ nguyên giờ địa phương.

---

# 5. Publication lifecycle

## 5.1 First publish

OWNER publish lần đầu:

```text
create PublicPlan
status = PUBLISHED
publishedAt = now
```

Publish đọc authoritative Plan state hiện tại và persist một public-safe snapshot. Public read không đọc live Yjs state.

## 5.2 Republish

Republish:

```text
keep PublicPlan.id
replace metadata + snapshot
status = PUBLISHED
publishedAt = now
```

Không giữ publication version history trong v1.

Private Yjs edits không tự động mutate PublicPlan. Chỉ OWNER republish mới thay snapshot công khai.

## 5.3 Unpublish

Unpublish:

```text
status = UNPUBLISHED
retain metadata + snapshot
```

`UNPUBLISHED` record:

- không xuất hiện trong Explore;
- không đọc được qua public detail;
- không clone được;
- vẫn đọc được qua publication-management flow của OWNER khi Trip nguồn còn tồn tại;
- có thể được republish bằng cùng `PublicPlan.id`.

Public request tới một `UNPUBLISHED` plan trả `404` để không expose hidden publication state.

Không có permanent PublicPlan deletion flow trong v1.

## 5.4 Source Trip hard delete

Trước khi hard-delete Trip nguồn, cùng transaction phải:

```text
PublicPlan.status = UNPUBLISHED
PublicPlan.sourceTripId = null
delete Trip
```

Snapshot được giữ ẩn. Vì Trip nguồn không còn tồn tại, publication không thể republish qua Trip-management flow.

## 5.5 Author disabled

Khi author chuyển sang `DELETED` hoặc `BANNED`, tất cả PublicPlan của author phải chuyển sang `UNPUBLISHED` trong cùng account-lifecycle operation.

Các Trip đã clone trước đó vẫn tồn tại và độc lập.

---

# 6. Explore v1

Explore chỉ query `PublicPlan.status = PUBLISHED`.

Supported behavior:

```text
text search:
title + destination + description

filters:
destination
durationDays

sort:
latest
```

`latest` sort theo lần publish/republish gần nhất:

```text
publishedAt DESC
id DESC as deterministic tie-break
```

Explore dùng opaque keyset cursor dựa trên cặp `(publishedAt, id)`, mặc định 20 item và tối đa 50 item mỗi trang.

Republish hoặc reactivate một publication cập nhật `publishedAt` và đưa plan trở lại vị trí tương ứng trong latest order.

Không có `popular` sort trong v1 vì không có likes/view/clone ranking signal được khóa.

Text search dùng PostgreSQL full-text search với cấu hình `simple` trên `title`, `destination`, `description`. Không thêm vector database, embeddings hoặc AI retrieval cho v1.

---

# 7. Permissions

| Action | Permission |
|---|---|
| Publish/republish | authenticated `ACTIVE` OWNER của Trip nguồn |
| Read publication management state | authenticated `ACTIVE` OWNER của Trip nguồn |
| Unpublish | authenticated `ACTIVE` OWNER của Trip nguồn |
| Explore/list PublicPlan | public |
| Read `PUBLISHED` PublicPlan | public |
| Clone `PUBLISHED` PublicPlan | authenticated `ACTIVE` user |
| Mutate another author's PublicPlan | denied |

Trip MEMBER không được publish/unpublish. Public read không cấp quyền vào Trip nguồn hoặc Liveblocks room.

---

# 8. Clone contract

Clone input cần tối thiểu:

```text
startDate
currency? = VND
name? = PublicPlan.title
```

User được chọn currency; server dùng `VND` khi bỏ qua. Không copy currency của Trip nguồn.

Clone phải tạo atomically:

```text
new Trip
new OWNER TripMember for cloner
new Place rows
new Itinerary / ItineraryItem read model
new initialized YjsDocument
```

Rules:

1. `Trip.planMode = EDIT`.
2. `Trip.destination = PublicPlan.destination`; clone input v1 không override destination.
3. Mọi Trip/Place/Itinerary/ItineraryItem ID đều mới.
4. Yjs state dùng ID đã remap và khớp relational read model.
5. Cloner là thành viên duy nhất lúc tạo và có role `OWNER`.
6. Editing clone không mutate PublicPlan hoặc Trip nguồn.
7. Unpublish/delete/republish nguồn sau đó không mutate clone đã tạo.
8. `Trip.coverKey = PublicPlan.coverKey` (M9-F5).

Không clone:

```text
Expense
ExpenseSplit
source TripMember
private Comment
private ownership metadata
source YjsDocument bytes/room identity
```

---

# 9. Clone attribution

Trip clone lưu lineage tối thiểu:

```text
sourcePublicPlanId
sourceAuthorId
sourceAuthorNameSnapshot
```

Attribution display:

- nếu PublicPlan nguồn còn `PUBLISHED`: hiển thị tên và link tới public plan;
- nếu nguồn `UNPUBLISHED`: vẫn hiển thị `sourceAuthorNameSnapshot`, không tạo public link;
- tên snapshot không tự đổi khi tác giả đổi profile;
- author `DELETED`/`BANNED` hoặc Trip nguồn bị xóa không xóa attribution khỏi clone đã tồn tại.

Các lineage field không cấp bất kỳ quyền nào vào PublicPlan hoặc Trip nguồn.

---

# 10. API surface v1

Các route Community đã được khóa trong `docs/03-api-routes.md`:

```text
POST   /api/v1/trips/:tripId/publication
GET    /api/v1/trips/:tripId/publication
DELETE /api/v1/trips/:tripId/publication

GET    /api/v1/public-plans
GET    /api/v1/public-plans/:publicPlanId
POST   /api/v1/public-plans/:publicPlanId/clone
```

`POST publication` thực hiện first publish hoặc republish cùng `PublicPlan.id`. `DELETE publication` thực hiện soft unpublish, không xóa row.

---

# 11. Future AI compatibility

Community v1 chuẩn bị dữ liệu cho hướng mở rộng:

```text
PublicPlan relational metadata + versioned snapshot
→ searchable/indexable representation
→ future embeddings/vector retrieval
→ future LLM answer/recommendation
→ citation to PublicPlan/Place snapshot
```

AI chỉ index `PUBLISHED` public/community data theo mặc định. `UNPUBLISHED` plans phải bị loại khỏi public search index khi AI được triển khai.

Chưa chọn và chưa triển khai trong v1:

```text
embedding provider
vector store
LLM provider
RAG pipeline
indexing/sync infrastructure
AI API
```

---

# 12. Required invariants

1. PublicPlan là snapshot độc lập, không phải public view của Trip.
2. Public read không query private Trip/Yjs state.
3. Publish không chứa expense/member/private comment/auth/realtime data.
4. Private edits không tự động mutate published snapshot.
5. Một Trip nguồn có tối đa một PublicPlan record.
6. Republish giữ PublicPlan ID và thay snapshot.
7. Unpublish giữ snapshot nhưng chặn Explore/read/clone.
8. Public dates luôn là relative Day 1…N.
9. Clone yêu cầu authenticated `ACTIVE` user và `startDate`.
10. Clone tạo entity IDs, YjsDocument và room identity độc lập.
11. Clone transaction phải rollback toàn bộ nếu một bước fail.
12. PublicPlan của `DELETED`/`BANNED` author phải bị unpublish.
13. Hard-delete Trip nguồn phải unpublish và null `sourceTripId` trước khi delete.
14. Existing clones không bị mutate bởi lifecycle của nguồn.
15. Attribution không cấp authorization.
16. Community v1 không có upload ảnh, likes hoặc public comments; ảnh bìa chỉ là key catalog tuyển sẵn (M9-F5), chỉ đổi trên PublicPlan khi publish/republish. *Cập nhật Đợt D:* Trip có thể có tối đa 10 ảnh do OWNER tải; ảnh đầu thắng ảnh bìa catalog; toggle công khai từng ảnh để sau.
17. Explore v1 không cần AI/vector infrastructure.
18. Explore dùng cursor `(publishedAt, id)`, mặc định 20 và tối đa 50 item.
19. Public item time chỉ lưu optional local `HH:mm`, không mang ngày/timezone nguồn.

---

# 13. Decisions locked

```text
Storage:
hybrid relational metadata + JSON Plan/Place snapshot

Publication cardinality:
one PublicPlan per source Trip

Republish:
overwrite snapshot, keep PublicPlan ID

Unpublish:
hide, retain snapshot

Public dates:
relative Day 1..N

Public item time:
optional local HH:mm

Clone dates:
user selects startDate

Explore:
text search + destination/duration filters + latest sort

Explore pagination:
cursor by publishedAt + id; default 20, max 50

Latest:
most recent publish/republish time

Cover:
M9-F5 curated catalog key only (no upload); Trip-owned, copied on publish/republish, kept on clone

Attribution:
store PublicPlan source + original author + author-name snapshot

Hidden-source attribution:
show name snapshot without public link

Likes/public comments:
none in v1

Source Trip deletion:
auto-unpublish, retain hidden snapshot, null sourceTripId

Author DELETED/BANNED:
auto-unpublish publications

Public metadata:
OWNER input; UI may prefill from Trip

Clone currency:
user-selectable, default VND
```
