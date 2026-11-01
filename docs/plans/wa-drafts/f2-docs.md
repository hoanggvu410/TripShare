# WA-F2 — doc text for the Orchestrator (routine sync no longer blocks Plan connects)

The Orchestrator inserts these after merge. Behaviour source: `src/modules/planning/server/itinerary-sync-service.ts` (`lockFreeAssessment`, `assessEvidence`, `prepareRealtimeConnect`, `syncItineraryHint`), `src/modules/collaboration/server/realtime-service.ts` (`ensureRoomUnderLock`, `withRealtimeTimings`, `logRealtimeEvent`), `src/app/api/v1/trips/[tripId]/itinerary-sync/route.ts`, `src/app/api/v1/liveblocks/webhook/route.ts`.

## 1. `docs/07-realtime-sync.md` — replace the first paragraph of §13.1 (WA-A5) and add §13.2

```markdown
## 13.1 Fast connect (WA-A5, cập nhật WA-F2 2026-11-01)

`POST /realtime-auth` không chạy full sync mỗi lần mở Plan, và (từ WA-F2) bước kiểm cũng không giữ
advisory lock. Trước `identifyUser`, server chạy "lock-free proof" (§13.2). Nếu proof không thấy gì
cần làm → đi thẳng `identifyUser`. Nếu proof thấy một lý do, server lặp lại đúng bước kiểm cũ trong
một transaction có advisory lock per-Trip (một sync khác có thể vừa sửa xong); lý do còn tồn tại
dưới lock → full `syncItinerary`. Bảng lý do giữ nguyên.

## 13.2 Hint lưu định kỳ không giữ lock (WA-F2)

`SyncHintController` gọi `POST /itinerary-sync` ngay sau khi Plan kết nối và sau mỗi Yjs update (debounce
2 s); Liveblocks webhook `ydocUpdated` cũng chạy cùng đường. Trước WA-F2 mọi hint chạy full sync (~4–5 s
trên production) và giữ advisory lock của Trip, nên `realtime-auth` của người khác phải chờ 2,5–3,7 s.

Bây giờ hint (và webhook, không có caller nên bỏ qua kiểm quyền) chạy "lock-free proof":

1. SQL: Trip tồn tại trong database này (404 `TRIP_NOT_FOUND`; webhook của môi trường khác được ack),
   rồi `requirePlanAccess` cho caller (401/403/404 như trước). Không gọi Liveblocks trước bước này.
2. Liveblocks, song song: quarantine room, canonical room (metadata + ACL), Yjs state.
3. SQL sau Liveblocks, trong một snapshot REPEATABLE READ: `Trip.startDate/endDate`, `YjsDocument.docState`,
   quyền thành viên.
4. Cùng bảng lý do với §13.1 (`quarantine`, `room_missing`, `yjs_unreadable`, `state_missing`,
   `date_pending`, `acl`, `date_mismatch`, `read_model_stale`).

Không có lý do → trả 200 `{ tripId, dayCount }` (webhook: 204) như một sync thành công, không lock, không
ghi Liveblocks hay SQL. Có lý do, hoặc proof lỗi (5xx/provider) → full `syncItinerary` không đổi (cùng lock,
cùng retry 0,5/1/2 s). Hint/webhook không có kênh sửa riêng: mọi sửa chữa vẫn do full sync dưới lock.

Vì sao không mất persistence/repair: proof so sánh trạng thái *hiện tại* của Liveblocks với SQL; mọi
trạng thái cần sửa (Yjs mới hơn `docState`, intent ngày đang chờ, ACL lệch quyền DB, room thiếu, quarantine)
là điều kiện bền vững, nên lần proof sau (client gửi hint sau mỗi Yjs update, webhook sau mỗi update, mỗi
lần connect) vẫn thấy. Writer đang chạy giữ lock và tự hoàn tất; trạng thái nửa chừng của writer luôn để lại
dấu vết mà proof phát hiện (intent trong metadata, Yjs lệch ngày SQL, room đổi tên/thiếu, ACL rỗng).
```

## 2. `docs/07-realtime-sync.md` — §21 "Required tests", append after the WA-A5 block

~~~markdown
```text
WA-F2 hint without lock
hint/webhook with nothing to persist → 200/204 while another transaction holds the Trip lock; no Liveblocks writes
pending intent, ACL drift, stale read model, missing room, quarantine → full sync repairs (log reason)
forged intent → 409 UNAUTHORIZED_DATE_STATE; outsider/banned/unknown Trip → 403/403/404 before any provider call
realtime-auth for a Trip needing no repair is not blocked by a held lock; one needing repair waits, then repairs
```
~~~

## 3. `docs/05-services.md` — `itinerarySyncService` (hint entry point), add

~~~markdown
`syncItineraryHint(tripId, userId?)` — entry point of `POST /itinerary-sync` and the Liveblocks webhook.
Lock-free proof that nothing is to persist or repair → success without the advisory lock; otherwise
`syncItinerary` unchanged. `prepareRealtimeConnect(tripId, userId)` uses the same proof first, then the
locked check, then the full sync.
~~~

## 4. Observability note (`docs/09` or `docs/10`, next to the `realtime_auth` note from WA-A5)

```markdown
`POST /itinerary-sync` và webhook ghi một dòng `{"level":"info","event":"realtime_hint",…}` mỗi lần:
`outcome` (`ok`/`error`), `source` (`hint`/`webhook`), `code` khi lỗi, `path` (`fast`/`full`), `reason`
(bảng lý do của docs/07 §13.1), `totalMs`, `steps: [{ step, ms, failed? }]` với các nhãn cố định
(`hint.check`, `db.trip`, `db.access`, `lb.getRoom.quarantine`, `lb.getRoom.canonical`, `lb.getYjs`,
`db.snapshot`, `db.roomAccesses`, `sync.attempt1`, …). Không có userId, tripId, nội dung Plan hay token.
Webhook cho Trip không thuộc database này (dự án Liveblocks dùng chung) được ack 204 và không log.
Trên `realtime_auth` đường nhanh, `db.lock` không còn xuất hiện; nếu xuất hiện thì có `connect.checkLocked`.
```
