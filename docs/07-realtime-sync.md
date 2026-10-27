# TripShare — Realtime Sync

Tài liệu này định nghĩa realtime architecture cho Plan trong TripShare v1.

Nguồn tham chiếu:
- `docs/02-erd-final.md`
- `docs/03-api-routes.md`
- `docs/04-auth-permissions.md`
- `docs/05-services.md`

---

# 1. Scope

Realtime chỉ áp dụng cho **Plan**:

```text
Itinerary
ItineraryItem
Place ordering / drag-drop
Plan notes
```

Expense Tracking không dùng Yjs/Liveblocks.

Không có file/image upload trong v1.

---

# 2. Core architecture

```text
Client
  ↓
Yjs document
  ↓
Liveblocks room
  ↓
realtimeService
  ↓
itinerarySyncService
  ↓
PostgreSQL
```

Quyết định:
- 1 Liveblocks room / Trip;
- 1 Yjs document / Trip;
- Yjs là authoritative collaborative state;
- PostgreSQL `Itinerary` / `ItineraryItem` là relational read model;
- không có REST write path độc lập cho `ItineraryItem`.

---

# 3. Room identity

Mỗi Trip ánh xạ tới đúng một room.

Ví dụ:

```text
trip:{tripId}
```

Room id phải deterministic từ `tripId`.

Client không tự chọn room ngoài Trip hiện tại.

---

# 4. Yjs document scope

Một Yjs document chứa toàn bộ Plan của Trip.

Không tách document theo ngày.

Lý do kiến trúc:
- hỗ trợ drag-drop giữa các ngày;
- tránh update nhiều documents cho một action;
- giữ một source of truth duy nhất cho Plan realtime.

## 4.1 Canonical document contract

Mọi M2 empty snapshot, M3 fixture và M4 production write dùng cùng contract versioned:

```text
root.schemaVersion = 1
root.notes = optional string; trip-wide notes (M9-F7), trimmed, ≤ 4.000 ký tự, rỗng = xóa key
root.days = Y.Array<Day>

Day:
  id          stable unique ID
  dayIndex    integer bắt đầu từ 1
  date        calendar date YYYY-MM-DD
  notes       optional; production write từ M4
  items       Y.Array<Item>

Item:
  id          stable unique ID, độc lập Place ID
  placeId     reference cùng Trip
  order       integer bắt đầu từ 0, khớp vị trí canonical
  startTime   optional local HH:mm; M4 concern
  notes       optional; M4 concern
```

`Trip.startDate`, `Trip.endDate` và `Itinerary.date` là PostgreSQL `DATE`/API `YYYY-MM-DD`; không encode UTC-midnight timestamp. M2 chỉ tạo encoded empty Y.Doc hợp lệ. M3 dùng schema này cho read-model fixtures nhưng không có production item write path; day/item creation, reorder, cross-day move, notes và startTime bắt đầu ở M4.

---

# 5. Realtime authorization

Client gọi:

```text
POST /api/v1/trips/:tripId/realtime-auth
```

`realtimeService` query DB và derive permission.

Mapping:

```text
OWNER
→ read + write

MEMBER + planMode EDIT
→ read + write

MEMBER + planMode VIEW
→ read only
```

Client không được gửi permission mong muốn.

Permission luôn dựa trên trạng thái DB hiện tại:

```text
User.status
TripMember.role
Trip.planMode
```

---

# 6. VIEW / EDIT mode changes

Chỉ OWNER được đổi:

```text
VIEW ↔ EDIT
```

Khi:

```text
EDIT → VIEW
```

MEMBER đang kết nối phải mất write permission.

Expected behavior:

```text
OWNER changes mode
        ↓
current member write permission invalidated
        ↓
client re-auth / refresh permission
        ↓
MEMBER becomes read-only
```

OWNER luôn giữ write permission.

Chi tiết Liveblocks-specific refresh/re-auth implementation phải bám API chính thức của SDK tại thời điểm implement.

---

# 7. Persistence model

Yjs state được persist theo debounce.

Debounce mặc định:

```text
2 seconds
```

Flow:

```text
Yjs update
    ↓
reset debounce timer
    ↓
2s không có update mới
    ↓
persist snapshot
    ↓
materialize relational model
```

Không persist DB ở mỗi keystroke/update.

---

# 8. Snapshot persistence

`itinerarySyncService.persistYjsSnapshot()`:

```text
Yjs document
    ↓
encode state
    ↓
YjsDocument.docState
```

Update:

```text
YjsDocument.updatedAt
```

`YjsDocument` là persistent snapshot của authoritative Yjs state.

---

# 9. Materialization

Sau khi snapshot persist thành công, cùng sync cycle chạy:

```text
materializeItinerary()
```

Flow:

```text
Yjs state
   ↓
parse normalized Plan state
   ↓
upsert Itinerary
   ↓
sync ItineraryItem
   ↓
PostgreSQL read model
```

Snapshot persistence và relational materialization chạy trong cùng sync cycle.

Không coi PostgreSQL read model là write source.

---

# 10. Failure handling

Nếu PostgreSQL persistence/materialization fail:

```text
Yjs state vẫn là source of truth
```

Không rollback realtime edit.

Retry:

```text
attempt 1
↓ fail
500ms

attempt 2
↓ fail
1s

attempt 3
↓ fail
2s
```

Sau 3 lần fail:

```text
capture error in Sentry
```

Sau đó retry lại ở sync opportunity tiếp theo, ví dụ:
- Yjs update tiếp theo;
- reconnect;
- sync cycle tiếp theo.

Không dùng durable job queue trong v1.

---

# 11. No worker / queue in v1

Không dùng:

```text
Celery
BullMQ
Redis queue
background worker cluster
```

Sync chạy trong application/runtime flow phù hợp với Next.js/Liveblocks integration.

Nếu sau này cần delivery guarantee qua process crash hoặc workload lớn, mới bổ sung durable queue.

---

# 12. No Redis / cache

Realtime architecture không dùng Redis riêng.

Dynamic permission vẫn query PostgreSQL trực tiếp:

```text
User.status
TripMember.role
Trip.planMode
```

Không cache permission trong v1 để tránh stale authorization.

---

# 13. Initial load

Khi user mở Plan:

```text
authenticate
   ↓
authorize realtime room
   ↓
load/join Yjs document
   ↓
render Plan
```

Relational itinerary API có thể dùng cho:
- SSR/read fallback;
- backend query;
- route optimization;
- debugging/read model.

Collaborative write vẫn đi qua Yjs.

---

# 14. Reconnect

Khi client reconnect:
1. authenticate lại realtime room nếu cần;
2. lấy permission hiện tại;
3. sync Yjs state;
4. merge CRDT updates;
5. tiếp tục persistence debounce.

Không dựa vào permission cũ sau reconnect.

---

# 15. Plan write path

Allowed write path:

```text
Client
  ↓
Yjs
  ↓
Liveblocks
  ↓
sync
  ↓
PostgreSQL
```

Không có:

```text
Client
  ↓
PATCH ItineraryItem
  ↓
PostgreSQL
```

song song với Yjs.

---

# 16. Route optimization apply

> **Đã bỏ (2026-10-25):** route optimization (M10) không còn trong lộ trình — quyết định của user, thay bằng AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Phần dưới giữ làm lịch sử thiết kế; không triển khai.

Route optimization API chỉ trả preview.

Apply:

```text
optimizedOrder
    ↓
client updates Yjs
    ↓
normal realtime sync
```

Permission:

```text
OWNER → allowed
MEMBER + EDIT → allowed
MEMBER + VIEW → denied
```

Không update `ItineraryItem.order` trực tiếp qua REST.

---

# 17. Member removal / leave

Khi `TripMember` bị xóa:
- user mất quyền realtime ở lần auth/permission refresh tiếp theo;
- reconnect phải bị từ chối;
- historical data không bị xóa.

Nếu user đang giữ connection active, implementation phải invalidate/restrict access theo cơ chế permission refresh của Liveblocks.

---

# 18. User disabled

Nếu:

```text
User.status != ACTIVE
```

realtime auth bị từ chối.

JWT còn hạn không đủ để tiếp tục lấy realtime permission.

## 18.1 Place deletion boundary

`DELETE Place` không mutate Yjs. M3 đã implement relational guard; từ M4 D-M4-03 thay normal physical deletion bằng tombstone `Place.archivedAt`. Under per-Trip serialization, authoritative Yjs còn tham chiếu Place active ở decision boundary → `409 PLACE_IN_USE`; user gỡ reference qua Yjs trước. Nếu không, archive row; Comment và User relation lịch sử còn nguyên. FK `ItineraryItem.placeId onDelete: Restrict` chỉ bảo vệ physical deletion, không phải C07 cuối cùng.

Stale/buffered authorized Yjs update về sau có thể chứa archived same-Trip ID: materializer coi là known tombstone và giữ safe removed-place projection, không resurrect Place. ID không tồn tại hoặc thuộc Trip khác vẫn invalid. Normal Place list/catalog/detail và new selection chỉ dùng active rows. Strict room cutover vẫn dành cho permission revocation/fail-closed reconnect, không dùng để cấm mọi archived ID trong Yjs.

---

# 19. Community boundary

`PublicPlan` là persisted public snapshot, không phải realtime collaborative document.

```text
Private Trip Yjs state
→ publish public-safe snapshot
→ PublicPlan public read
```

Explore reader không join Liveblocks room của Trip nguồn. Yjs update sau publish không tự động mutate snapshot. Clone tạo một private Trip mới với YjsDocument/state và room identity mới; chỉnh sửa clone không ảnh hưởng PublicPlan hoặc Trip nguồn.

---

# 20. Sync invariants

1. 1 Trip = 1 Liveblocks room.
2. 1 Trip = 1 Yjs document.
3. Yjs là authoritative collaborative state.
4. PostgreSQL itinerary là relational read model.
5. Không có dual write path.
6. MEMBER + VIEW không được ghi Yjs.
7. OWNER luôn được ghi Plan.
8. Snapshot persist dùng debounce 2s.
9. Snapshot + materialization chạy cùng sync cycle.
10. DB failure không rollback CRDT update.
11. Retry tối đa 3 lần với exponential backoff.
12. Sau retry failure phải log Sentry.
13. Permission lấy từ DB, không cache trong v1.
14. Canonical schema dùng stable IDs, `dayIndex` từ 1 và item `order` từ 0.
15. Calendar dates dùng `YYYY-MM-DD`, không UTC-midnight timestamp.
16. DELETE Place không mutate Yjs; M4 kiểm tra authoritative current reference trước archive, giữ tombstone cho future stale references.

---

# 21. Required tests

## Authorization

```text
OWNER → read/write
MEMBER + EDIT → read/write
MEMBER + VIEW → read-only
removed member → denied
disabled user → denied
```

## Mode transition

```text
EDIT → VIEW
active MEMBER loses write permission
```

```text
VIEW → EDIT
MEMBER gains write permission
```

## Realtime sync

```text
two users edit concurrently
updates converge
```

```text
drag item within day
```

```text
drag item across days
```

## Persistence

```text
multiple rapid updates
→ one debounced sync cycle
```

```text
snapshot saved
→ relational model updated
```

## Schema/date/delete boundary

```text
empty/populated canonical document round-trip giữ stable IDs,
dayIndex 1-based, order 0-based và calendar date YYYY-MM-DD
```

```text
DELETE Place không phát Yjs update;
authoritative Yjs hiện còn reference Place active → archive bị chặn `409 PLACE_IN_USE`;
future archived same-Trip reference → safe tombstone; unknown/cross-Trip ID → invalid
```

## Failure

```text
DB fail
→ Yjs state retained
→ retry 3 times
```

```text
retry exhausted
→ Sentry error
```

```text
later sync
→ relational model catches up
```

---

# 22. Out of scope v1

Không làm:

```text
offline-first
Redis pub/sub
durable background queue
multi-region realtime architecture
custom WebSocket server
file/image realtime sync
attachment upload
per-day Yjs documents
REST write API for ItineraryItem
```

---

# 23. Decisions locked for v1

```text
Realtime provider:
Liveblocks

CRDT:
Yjs

Room:
1 per Trip

Document:
1 per Trip

Source of truth:
Yjs

Read model:
PostgreSQL Itinerary / ItineraryItem

Persistence:
2s debounce

Materialization:
same sync cycle as snapshot

Failure:
keep Yjs state

Retry:
3 attempts
500ms → 1s → 2s

After retry failure:
Sentry + retry on later sync opportunity

Queue/worker:
none

Redis/cache:
none

Upload:
none in v1
```
