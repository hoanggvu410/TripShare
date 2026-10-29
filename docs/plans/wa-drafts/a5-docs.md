# WA-A5 — doc text for the Orchestrator (fast realtime connect)

The Orchestrator inserts these after merge. Behaviour source: `src/modules/planning/server/itinerary-sync-service.ts` (`prepareRealtimeConnect`, `connectFallbackReason`) and `src/modules/collaboration/server/realtime-service.ts` (`authorizeRealtime`, `timeRealtimeStep`, `roomAccessesMatch`).

## 1. `docs/07-realtime-sync.md` — new §13.1 after §13 "Initial load"

```markdown
## 13.1 Fast connect (WA-A5, 2026-10-29)

`POST /realtime-auth` không còn chạy full sync mỗi lần mở Plan. Trước `identifyUser`, server mở một
transaction ngắn, lấy cùng advisory lock per-Trip như mọi writer, kiểm DB (Trip tồn tại → User ACTIVE
→ TripMember, cùng thứ tự và mã lỗi như trước) rồi đọc song song 3 thứ từ Liveblocks: quarantine room,
canonical room (metadata + ACL), Yjs state. Bước này chỉ đọc, không ghi Liveblocks hay SQL.

Chạy full `syncItinerary` (như trước WA-A5) khi bất kỳ điều kiện nào sau đây đúng:

| Lý do (log `reason`) | Điều kiện |
|---|---|
| `quarantine` | còn quarantine room (cutover bị gián đoạn) |
| `room_missing` | chưa có canonical room (Trip mới, clone) |
| `yjs_unreadable` | không đọc/giải mã được Yjs state |
| `state_missing` | Trip không có `YjsDocument` |
| `date_pending` | room metadata có `pendingDateChange` (hợp lệ hay giả mạo) |
| `acl` | ACL của room khác đúng quyền DB (thành viên mới vào qua invite, quyền thừa, default/group access) |
| `date_mismatch` | ngày trong Yjs khác `Trip.startDate/endDate` (full sync fail closed `409 UNAUTHORIZED_DATE_STATE`) |
| `read_model_stale` | snapshot `YjsDocument.docState` khác Yjs hiện tại (webhook chưa sync) → full sync materialize |
| `check_failed` | bước kiểm lỗi 5xx/provider → full sync với retry 0,5/1/2 s như cũ |

Không có lý do nào → full sync sẽ không đổi gì, nên đi thẳng `identifyUser`. `materializePlan` ghi
`docState` cùng transaction với `Itinerary`/`ItineraryItem`, nên `docState` khớp Yjs nghĩa là read model
đã khớp. Reconnect vẫn là "sync opportunity" của §10: nếu read model trễ, reconnect chạy full sync.
```

## 2. `docs/07-realtime-sync.md` — §21 "Required tests", append under "## Authorization"

~~~markdown
```text
WA-A5 fast connect
no pending intent, room/ACL/read model clean → credentials without sync writes
pending intent → repaired before identifyUser
missing room → created; new member → ACL added; stale Yjs → materialized
quarantine → recovered; calendar mismatch → 409, no credentials
```
~~~

## 3. `docs/05-services.md` — `realtimeService` "Flow" block (around line 834), replace the block with

~~~markdown
```text
authenticated user
       ↓
per-Trip lock; assert Trip, User ACTIVE, TripMember
       ↓
read-only check: quarantine, room, intent, ACL, Yjs dates, docState
       ↓ (anything to repair)
full itinerarySyncService.syncItinerary
       ↓
issue Liveblocks identity (identifyUser); room ACL holds read/write
```
~~~

## 4. Observability note (`docs/09` or `docs/10`, wherever production logs are listed)

```markdown
`POST /realtime-auth` ghi một dòng `{"level":"info","event":"realtime_auth",…}` mỗi request:
`outcome` (`ok`/`error`), `code` khi lỗi, `path` (`fast`/`full`), `reason` (bảng §13.1 của docs/07),
`totalMs`, `steps: [{ step, ms, failed? }]`. Tên step là nhãn cố định (`db.lock`, `db.access`,
`lb.getRoom.canonical`, `lb.getYjs`, `lb.updateRoom.acl`, `sync.attempt1`, `sync.retryWait1`,
`lb.identifyUser`, …). Không có userId, tripId, nội dung Plan hay token.
```
