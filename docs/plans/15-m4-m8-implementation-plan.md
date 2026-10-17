# TripShare — Master Implementation Plan M4–M8

**Trạng thái (2026-10-10):** M0–M8 đã hoàn tất. M8 cung cấp atomic independent clone từ persisted `PUBLISHED` snapshot, UI clone/redirect/attribution thật, fresh SQL/Yjs identities và lifecycle-race serialization; toàn bộ regression gate đều đạt. **M8 exit gate PASSED.** M9 chưa bắt đầu. D-M4-01/02/03 vẫn là quyết định đã duyệt.

## 1. Phạm vi và nguồn quyết định

Plan này bao phủ đúng thứ tự:

```text
M4 Yjs + Liveblocks realtime itinerary
→ M5 Expense + Settlement
→ M6 Publish PublicPlan snapshot
→ M7 Explore PublicPlan
→ M8 Clone PublicPlan thành Trip độc lập
```

Không triển khai M9 release/hardening hoặc M10 route optimization trong M4–M8. Không thêm Redis, queue, worker, repository layer, custom WebSocket server, upload/media, admin, notification, social graph hoặc AI.

Nguồn bắt buộc: `docs/01`–`docs/14`, `docs/TRIPSHARE-CODEX-HANDOFF.md`, Prisma schema và implementation hiện tại. Khi handoff cũ còn ghi một Community decision là “unresolved”, contract mới hơn trong `docs/02`–`docs/05`, `docs/09`, `docs/11` và `docs/12` được ưu tiên.

## 2. Baseline sau M3

- Next.js App Router monolith, TypeScript, Prisma/PostgreSQL, service functions; không repository layer.
- Migration 001–003 đã có `User`, auth persistence, `Trip`, `TripMember`, `YjsDocument`, `Place`, `Comment`, `Itinerary`, `ItineraryItem`.
- M2 tạo atomically Trip, OWNER membership và encoded empty canonical Yjs document.
- M3 có Place/Comment API, itinerary REST read-only, Leaflet Plan UI và canonical schema v1 trong `src/domain/plan/yjs-document.ts`.
- `YjsDocument` hiện là SQL snapshot; collaborative Liveblocks provider, production materialization và itinerary write chưa tồn tại.
- UI hiện tại là approved visual foundation. Navigation chỉ expose feature đã có thật.
- Google/Resend external smoke và remote CI có thể còn pending nhưng không làm thay đổi M4–M8 contract.

## 3. Quyết định đã khóa

1. Một authoritative Yjs document và một active Liveblocks room cho mỗi Trip.
2. Yjs là collaborative write model; `Itinerary`/`ItineraryItem` là PostgreSQL read model.
3. Không có REST mutation cho `ItineraryItem`.
4. OWNER luôn write Plan; MEMBER chỉ write khi `planMode = EDIT`; VIEW vẫn có thể Comment.
5. Permissions luôn derive từ current DB state; không cache quyền v1.
6. Expense độc lập với `planMode`; chỉ `Expense.createdBy` sửa/xóa, OWNER không override.
7. Một currency cho mỗi Trip; Decimal và currency precision; settlement greedy largest debtor/creditor, tie `userId ASC`.
8. Public reader chỉ đọc stable `PublicPlan`, không join private Trip/Yjs room.
9. Publish tạo hybrid relational metadata + JSON snapshot; republish giữ ID; unpublish giữ hidden snapshot.
10. Snapshot dùng relative Day 1…N, snapshot-local Place keys, optional local `HH:mm`, không exact calendar dates.
11. Clone tạo Trip/Yjs/IDs hoàn toàn mới và không copy members, expenses, comments hoặc private provider state.
12. Community là required v1; route optimization là M10 stretch sau M8.

## 4. Dependency graph

- M4 phải ổn định canonical private Plan trước khi Expense/Community dựa vào Trip UI và itinerary read model.
- M5 hoàn tất private Core nhưng không chặn thiết kế snapshot; implementation vẫn đi sau M4 để giữ milestone order.
- M6 tạo persisted public artifact trước khi M7 có public query và M8 có clone source.
- M7 chứng minh public safety/read contract trước M8 clone.
- M8 là functional-scope exit của required v1; M9 mới thực hiện release hardening.

## 5. Cross-cutting architecture

- Route Handler chỉ parse/auth/serialize; service giữ authorization, transaction và invariants.
- Server Component có thể gọi service trực tiếp với actor đã resolve; không tự HTTP loopback.
- Mọi private operation bắt đầu bằng ACTIVE User và current Trip membership lookup.
- PostgreSQL integration test dùng database riêng; provider integration dùng project test riêng.
- Không log secret, token, Yjs binary hoặc private snapshot.
- Existing migrations 001–003 là immutable; schema mới chỉ thêm bằng migration kế tiếp.
- Mọi feature giữ approved navbar/layout/theme và chỉ thêm navigation khi vertical slice hoạt động thật.

## 6. M4 — Yjs + Liveblocks realtime

### 6.1 Scope

- Pin một version family tương thích cho `@liveblocks/client`, `@liveblocks/react`, `@liveblocks/node`, `@liveblocks/yjs` và `yjs`.
- Room private, ID derive server-side từ Trip ID; auth không nhận arbitrary room ID/permission từ client.
- Connect canonical document, collaborative add/remove/reorder/cross-day move, day/item notes và `startTime`.
- Presence tối thiểu: identity/cursor-selection hữu ích; không biến presence thành persisted business state.
- 2-second trailing debounce gửi payload-free sync hint; server fetch authoritative Liveblocks binary.
- Persist `YjsDocument` và materialize read model trong một serialized transaction.
- Reconnect/catch-up, retry và delayed recovery; không rollback collaborative state khi DB fail.
- Trip date changes theo D-M4-02: chỉ OWNER khởi tạo dưới shared per-Trip advisory lock. Server ghi pending date-change intent vào Liveblocks room metadata **trước** khi ghi authoritative Yjs, rồi cập nhật PostgreSQL Trip dates/read model **sau**; chỉ trả success khi hai bên hội tụ và đã clear intent. Nếu Yjs fail, SQL không đổi; nếu Yjs thành công nhưng SQL fail/crash, không rollback Yjs, báo `DATE_CHANGE_SYNC_PENDING`. Sync/reconnect/explicit retry chỉ được repair SQL từ Yjs khi intent server-created hợp lệ chứng minh thao tác OWNER; Yjs date mismatch không intent bị từ chối, không tự sửa SQL. Reconnect không đẩy SQL cũ lên Liveblocks. UI có thể hiển thị “Syncing changes…”. Shift/extend chỉ dùng lock, không cutover; destructive shrink dùng verified short room cutover làm consistency barrier: ngắt writers bằng rename trước, ghi intent server-side trên quarantine trước khi transform, rồi copy intent sang canonical mới cùng DB-derived permissions. Strict cutover vẫn bắt buộc cho permission lifecycle/revocation. Đây là ngoại lệ coordination metadata server-only; migration 004 chỉ thêm `Place.archivedAt`, không thêm DB coordination schema, queue hoặc worker.
- Thực hiện D-M4-03: thêm `Place.archivedAt`, kiểm tra authoritative Yjs hiện hành trước DELETE; còn reference trả `409 PLACE_IN_USE`, không còn reference thì archive row. DELETE không mutate Yjs; stale future reference tới archived same-Trip Place là tombstone hợp lệ, không resurrect.

### 6.2 API/service/UI boundary

Expected routes:

- `POST /api/v1/trips/:tripId/realtime-auth` — ACTIVE Trip member; server derive permission.
- `POST /api/v1/trips/:tripId/itinerary-sync` — authenticated sync hint với body `{}`. `tripId` chỉ lấy từ route path; server derive `trip:<tripId>`. Body không chứa `tripId`, `roomId`, Yjs update, itinerary item, Place ID, order/day structure, notes hoặc `startTime`.
- Optional verified Liveblocks webhook route chỉ nếu spike chứng minh recovery value.

Forbidden: REST create/update/delete/reorder `ItineraryItem`, client-provided room ID, client snapshot persistence payload.

Expected services/modules: `realtime-service`, `itinerary-sync-service`, canonical Yjs mutation helpers và Plan provider components. Reuse current Plan page/components; không rebuild approved visual layout.

### 6.3 Technical verification gates T1–T4

Trước production code phải verify bằng installed SDK và real test project:

- T1: active permission downgrade/removal thật sự có hiệu lực thế nào; không invent disconnect API.
- T2: 2-second hint hoạt động trong request lifecycle mà không cần timer sống sau response.
- T3: per-Trip PostgreSQL advisory transaction lock; authoritative fetch xảy ra sau lock.
- T4: Place archive không tạo dangling reference: active same-Trip bình thường, archived same-Trip là known tombstone, nonexistent/cross-Trip ID invalid; stale authorized replay không resurrect Place.

T1 đã được spike chứng minh với strict room cutover. T4 hard-delete cũ không khả thi; D-M4-03 đã thay bằng tombstone contract có thể kiểm chứng. Không coi spike cũ là production pass: cả hai vẫn cần implementation/test theo contract hiện hành.

### 6.4 Tests/exit gate

- Unit: canonical mutations, order normalization, debounce/retry bằng fake timers, permission mapping; active/archive/tombstone vs unknown/cross-Trip validation.
- PostgreSQL: advisory-lock serialization, snapshot + projection atomicity, archive row/Comment retention/active-only queries, current reference 409, stale tombstone FK valid, unknown/cross-Trip reject, Trip cascade.
- Real provider: binary round-trip, private auth, VIEW rejection, reconnect, bootstrap, stale archived-ID replay không resurrect và strict permission cutover.
- Playwright hai browser: convergence, same/cross-day drag, reconnect, permission loss, removed/disabled user; remove item → DELETE → list ẩn Place → safe removed-place placeholder nếu stale reference trở lại, không có restore.
- M4 chỉ complete khi T1 permission cutover và T4 tombstone semantics đã triển khai, kiểm chứng trong production path.

## 7. M5 — Expense + Settlement

### 7.1 Migration 005

Thêm `Expense`, `ExpenseSplit`, enums/unique/index/FK/cascade theo ERD. Dùng Prisma Decimal; migration SQL thêm constraints cần thiết. Không có `SettlementRecord`.

### 7.2 Service/API

- `expense-service`: list/get/create/update/delete; create/update atomically normalize `EQUAL`, `PERCENTAGE`, `CUSTOM`.
- `settlement-service`: tính live balances và deterministic greedy transfers.
- `paidBy` tách `createdBy`; paidBy/split participants phải là current members tại write time; historical references vẫn giữ sau member leave/remove hoặc User DELETED.
- EQUAL phân remainder theo client input user order. PERCENTAGE = 100%; CUSTOM sum = expense amount.
- Endpoints đúng `docs/03-api-routes.md`; không thêm settlement mutation/persistence.

### 7.3 UI/tests/exit

- Mở `/trips/[tripId]/expenses` và Expenses navigation khi API thật hoạt động; reuse approved expense visual foundation, xóa mock content.
- Unit precision/rounding/split/settlement; integration permission, transaction, historical user; E2E create-edit-delete và settlement refresh.
- Exit khi mọi currency precision, ownership và deterministic settlement tests pass; M0–M4 regression xanh.

## 8. M6 — Publish PublicPlan

### 8.1 Migration 006

Thêm `PublicPlan`, publication status, ba Trip lineage fields, FK/unique/check và search/filter/keyset indexes theo ERD. M6 có thể thêm lineage fields dù M8 mới ghi chúng để giữ một cohesive Community migration đã được `docs/12` khóa.

### 8.2 Service/API

- `public-plan-service.publishPlan`: OWNER-only; fetch authoritative current Plan, validate, project allowlisted public snapshot.
- First publish create; concurrent publish không duplicate; republish giữ `id`/`createdAt`, thay snapshot/metadata và cập nhật `publishedAt`.
- Management read cho OWNER và idempotent unpublish giữ row/snapshot.
- Snapshot tuyệt đối không chứa members, expenses, private comments, DB IDs, exact dates, Yjs bytes, room/auth state hoặc ownership metadata.
- Trip delete unpublish + null `sourceTripId`; User DELETED/BANNED unpublish authored plans trong cùng lifecycle transaction.

### 8.3 UI/tests/exit

- OWNER publish/republish dialog và unpublish confirmation ở Trip Overview; MEMBER không thấy controls; không cover/media.
- Privacy allowlist, stable ID, source lifecycle, concurrent publish và rollback injection phải pass.
- M6 chỉ mở OWNER publish/republish/unpublish management; không expose Discover navigation hoặc `/discover`, không dựng fake Explore/public-list page. Chỉ M7 mới bật Discover sau khi public list/detail hoạt động thật.

**Completed 2026-10-05:** migration fresh/upgrade, snapshot privacy, stable republish, idempotent unpublish, concurrent publish, source/author lifecycle, OWNER-only responsive UI and full regression passed. Final evidence: 79 unit, 65 PostgreSQL integration, 15 Liveblocks provider and 8 Playwright tests. Discover/public list/detail/clone remain absent.

## 9. M7 — Explore Public Plans

- `GET /api/v1/public-plans`: public, chỉ `PUBLISHED`, list DTO không chứa snapshot.
- Search PostgreSQL `simple` trên title/destination/description; destination exact case-insensitive; exact duration filter.
- Chỉ sort latest `(publishedAt DESC, id DESC)`; opaque keyset cursor; default 20, valid 1–50.
- `GET /api/v1/public-plans/:id`: public detail từ persisted snapshot; hidden/missing cùng 404.
- Sau khi public list/detail hoạt động thật tại M7, mới bật Discover navigation, `/discover` và `/plans/[publicPlanId]` dùng approved responsive UI; không Liveblocks join, cover, likes, comments, tags, featured/popular hoặc social feature.
- Không migration mới nếu M6 indexes đúng. Unit cursor/filter, PostgreSQL privacy/pagination, E2E anonymous list/detail và no private leakage.

**Completed 2026-10-07:** public list/detail DTO allowlists, `PUBLISHED`-only reads, full-text search, exact destination/duration filters, deterministic latest keyset pagination, responsive Discover/public detail pages, desktop/mobile navigation and independent verification passed. Final evidence: 92 unit, 70 PostgreSQL integration, 15 Liveblocks provider and 9 Playwright tests; frozen install, Prisma generate, format/lint/typecheck/build/diff/credential/scope gates also passed. No M7 migration was added. M8 Clone subsequently completed on 2026-10-10.

## 10. M8 — Clone PublicPlan

- `POST /api/v1/public-plans/:id/clone` chỉ cho authenticated ACTIVE User và source `PUBLISHED`.
- Input: required `startDate`; optional name/currency; destination lấy source snapshot metadata.
- Một transaction tạo Trip `EDIT`, OWNER membership, all-new Places/Itineraries/Items/YjsDocument và all-or-none lineage.
- Remap snapshot-local place keys; map relative days vào dates; preserve local `HH:mm`; SQL projection và encoded Yjs phải khớp.
- Không copy source Yjs bytes/room, members, expenses/splits, comments hoặc private metadata.
- Không migration mới ngoài Migration 006. Test transaction rollback, new IDs, attribution, independence và source lifecycle.

**Completed 2026-10-10:** strict clone DTO/API, one-transaction independent graph creation, snapshot-local ID remap, matching SQL/Yjs state, safe current-status attribution, anonymous login callback, responsive clone dialog and redirect all passed. Independent verification found and the backend owner fixed a clone/author-disable lock-order inversion by locking cloner/source-author Users deterministically before the authoritative PublicPlan lock; the real `banUser` race regression passes. Final evidence: 101 unit, 79 PostgreSQL integration, 15 Liveblocks provider and 9 Playwright tests, plus frozen install, Prisma generate, format/lint/typecheck/build/diff/credential/M9-scope gates. No schema, migration, package or dependency change was added; M9 remains unstarted.

## 11. Migration roadmap

| Milestone | Migration | Nội dung |
|---|---|---|
| M4 | `004_place_archive` | Bắt buộc thêm nullable `Place.archivedAt`; chỉ thêm active-query index nếu đo đạc cần. Không thêm room generation/cutover field. |
| M5 | `005_expense` | Expense + ExpenseSplit |
| M6 | `006_public_plan` | PublicPlan + Trip lineage + constraints/indexes |
| M7 | Không | Dùng Community schema/index từ M6 |
| M8 | Không | Dùng lineage/schema từ M6 |

Không tạo placeholder migration và không sửa migration 001–003.

## 12. API và service roadmap

| Milestone | Add/activate | Cố ý không có |
|---|---|---|
| M4 | realtime auth, sync hint, optional signed webhook; realtime/sync services | REST itinerary item writes |
| M5 | expense CRUD, settlement GET | owner override, settlement writes |
| M6 | publish/manage/unpublish | public reads từ private Trip |
| M7 | public list/detail | private Trip search, social APIs |
| M8 | clone | copy source provider room/private graph |

DTO phải là explicit allowlist; không serialize Prisma entity nguyên khối.

## 13. UI roadmap

M4 nối realtime vào approved Plan; M5 mở Expenses; M6 thêm OWNER publication management; M7 mở Discover/Public Plan; M8 thêm clone form/redirect. Navigation chỉ xuất hiện cùng feature thật. Geist, Tailwind/shadcn, Lucide, responsive và light/dark giữ nguyên.

## 14. Test roadmap

- Mỗi milestone chạy format, lint, typecheck, unit, PostgreSQL integration, production build, relevant Playwright và `git diff --check`.
- M4 thêm isolated real-provider suite và two-browser concurrency.
- M5 tập trung arithmetic/transaction/historical users.
- M6 tập trung privacy projector/concurrency/lifecycle rollback.
- M7 tập trung public safety/keyset/filter.
- M8 tập trung atomic clone/ID remap/independence.
- Không weaken M0–M3 assertions.

## 15. Manual/external requirements

| Milestone | Người dùng cần cung cấp/cấu hình |
|---|---|
| M4 | Liveblocks development/test projects và server-only secret; webhook endpoint/signing secret chỉ nếu recovery được chọn |
| M5 | Không |
| M6 | Không; no-upload/no-media |
| M7 | Không |
| M8 | Không |

Production Liveblocks/Sentry/Vercel/Neon config thuộc M9. Secret chỉ vào ignored env/provider settings, không vào docs/Git/chat.

## 16. Risks

- Active provider connection có thể giữ stale permission nếu SDK không invalidate ngay.
- Client debounce không đủ cho browser close/process crash; cần rõ recovery path.
- Concurrent sync có thể commit old snapshot sau new snapshot nếu fetch trước serialization boundary.
- C07 kiểm tra snapshot authoritative tại decision boundary; future authorized write có thể tái đưa archived ID vào Yjs nhưng tombstone giữ FK hợp lệ và Place không resurrect.
- Malformed/nonexistent/cross-Trip Place reference phải bị materializer reject atomically; archived same-Trip reference phải giữ safe removed-place state.
- Decimal/currency rounding và historical membership dễ gây sai settlement.
- Public snapshot projector là privacy boundary; deny-by-default.
- Clone remapping có thể tạo SQL/Yjs divergence nếu không build từ một normalized intermediate model.

## 17. Quyết định còn lại

Community decisions đã được khóa trong source docs, không mở lại. D-M4-01/02/03 đều đã được duyệt; không còn C07 contract blocker đã biết. M4 đã triển khai và đạt exit gate sau khi Liveblocks TEST webhook delivery/recovery end-to-end được kiểm chứng ngày 2026-10-03. Cấu hình cho môi trường triển khai khác là công việc vận hành riêng, không phải bằng chứng đã kiểm chứng trong lượt này.

## 18. Recommended slice order

1. M4 SDK/provider spike và detailed plan.
2. M4 room/auth/bootstrap foundation.
3. M4 canonical client mutations + presence.
4. M4 serialized persistence/materialization + recovery.
5. M4 permission/lifecycle/C07 protocol + two-browser exit.
6. M5 schema/domain arithmetic → APIs → UI.
7. M6 schema/privacy projector → management UI.
8. M7 public queries → Discover/detail UI.
9. M8 clone transaction → UI/independence tests.

## 19. Milestone exit gates

- **M4:** strict permission cutover, approved Place tombstone/C07 semantics, collaboration, persistence và retry/reconnect đều triển khai và pass tests.
- **M5:** all split/currency/ownership/settlement invariants pass.
- **M6:** public snapshot privacy/stability and lifecycle pass.
- **M7:** anonymous public reads cannot leak private state; deterministic pagination/search pass.
- **M8:** atomic independent clone with new IDs and matching SQL/Yjs pass.

## 20. Conditions before implementation

- M4 detailed plan dùng verified SDK behavior và D-M4-03 tombstone contract; production implementation, automated local tests và dashboard webhook smoke trên TEST project đã hoàn tất ngày 2026-10-03. M4 exit gate đạt; M5 chưa bắt đầu.
- Each later milestone starts only after prior exit gate.
- Any contract conflict is documented and brought to the user; do not add a weaker consistency/privacy rule silently.
- M9/M10 remain outside this plan: M9 release/observability/production smoke; M10 Nearest Neighbor + 2-opt distance preview applied through Yjs.
