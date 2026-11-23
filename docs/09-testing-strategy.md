# TripShare — Testing Strategy

Tài liệu này định nghĩa chiến lược test cho TripShare v1.

Nguồn tham chiếu:
- `docs/03-api-routes.md`
- `docs/04-auth-permissions.md`
- `docs/05-services.md`
- `docs/06-debt-simplification-revised.md`
- `docs/07-realtime-sync.md`
- `docs/08-route-optimization.md`

---

# 1. Test stack

```text
Unit:
Vitest

Integration:
Vitest + PostgreSQL test database

E2E:
Playwright

CI:
GitHub Actions
```

Không mock Prisma cho integration test.

---

# 2. Test layers

## Unit tests

Dùng cho:
- pure business logic;
- deterministic algorithms;
- validation helpers;
- permission helpers;
- utility functions.

Không cần database thật.

Ví dụ:

```text
debt simplification
split normalization
Haversine
Nearest Neighbor
2-opt
permission helper
token utility
currency precision
```

---

## Integration tests

Dùng PostgreSQL test database thật.

Mục tiêu:
- kiểm tra Prisma query;
- transaction;
- constraint;
- cascade;
- service + database behavior.

Ví dụ:

```text
createTrip()
createExpense()
updateExpense()
deleteTrip()
removeMember()
leaveTrip()
acceptInvite()
softDeleteUser()
```

Không thay PostgreSQL bằng SQLite.

Không mock Prisma trong integration suite.

---

## E2E tests

Dùng Playwright.

Test full user flow qua UI/API thật.

Ví dụ:

```text
register
verify/login
create trip
invite/join
Plan VIEW/EDIT
expense tracking
settlement
realtime collaboration
publish/explore/clone PublicPlan
```

---

# 3. Test database

Integration test dùng PostgreSQL riêng.

Không dùng production/dev database.

Recommended:

```text
tripshare_test
```

Test environment phải có database URL riêng:

```text
DATABASE_URL_TEST
```

Migrations phải chạy trên test DB trước suite.

Test data phải isolated giữa test cases.

Có thể dùng:
- transaction rollback;
- truncate/reset;
- deterministic seed.

Implementation chọn cách phù hợp miễn đảm bảo:

```text
test A không ảnh hưởng test B
```

---

# 4. Unit test priorities

Ưu tiên test business-critical logic.

## Debt simplification

Bắt buộc cover:

```text
net balance
greedy matching
deterministic tie-break
EQUAL rounding
PERCENTAGE rounding
CUSTOM validation
left member
DELETED user
zero balance
```

Invariants:

```text
sum balances == 0
final balances == 0
no zero transfer
no self transfer
```

---

## Route optimization

Bắt buộc cover:

```text
Haversine
Nearest Neighbor
2-opt
start fixed
deterministic tie
no duplicate place
optimized distance <= original
```

---

## Permission helpers

Bắt buộc cover:

```text
OWNER
MEMBER + VIEW
MEMBER + EDIT
expense ownership
comment ownership
removed member
disabled user
```

---

# 5. Integration test priorities

## Trip

```text
create Trip
→ Trip
→ OWNER TripMember
→ valid encoded YjsDocument using canonical schema version
```

Phải verify cùng transaction.

Trip creation/update contract phải cover:

```text
destination bắt buộc, non-empty
destination được trả trong list/detail
OWNER update destination được; MEMBER bị từ chối như các Trip metadata khác
startDate/endDate API accepts and returns YYYY-MM-DD
browser/server timezone không làm đổi logical calendar date
startDate > endDate bị từ chối
```

Nếu một bước fail:

```text
rollback toàn bộ
```

Delete Trip phải verify DB cascade.

---

## Expense

Create:

```text
Expense
+
ExpenseSplit[]
```

phải atomic.

Update:

```text
Expense
+
ExpenseSplit changes
```

phải atomic.

Không được tồn tại state:

```text
Expense mới
+
split cũ
```

---

## Membership

Test:

```text
invite accept
same-user duplicate accept → ALREADY_MEMBER
generic invite reused successfully by different users
remove member
leave trip
OWNER cannot leave
historical data remains
```

Sau remove/leave:

```text
TripMember removed
historical Expense/Comment/Place retained
```

Đợt H (plan 37), integration `trip`/`expense` và E2E `trip-flow`/`expense-flow`:

```text
balance ≠ 0, no confirmBalance → 409 OUTSTANDING_BALANCE (leave and remove, both directions)
confirmBalance=1 → 204; zero balance (incl. after a settlement payment) → no 409
removed member + old invite → 403 MEMBER_REMOVED; invite issued after removal → joins, removal row deleted
member who left + old invite → joins
remove twice → removedAt upserted; trip delete cascades removal rows
edit Expense with a former participant → OK; adding a former member → 422 INVALID_SPLIT
OWNER edit/delete orphaned Expense → OK; OWNER on a current member's Expense → 403
edit form keeps former members ("(left)") and does not overflow the dialog at 390 px
```

## Place và itinerary read model

```text
Itinerary.date uses YYYY-MM-DD and remains inside Trip date range
referenced Place delete → 409 PLACE_IN_USE
FK Restrict prevents accidental relational deletion
DELETE Place does not mutate Yjs
M3 itinerary endpoints are read-only
no REST ItineraryItem write handler exists
M3 fixtures are test/read-model inputs, not production collaborative writes
M4 authoritative-state reconciliation requirement remains explicit
M4 DELETE archives Place.archivedAt without removing Comment/history; archived Place is absent from active catalog/detail/PATCH
M4 stale archived same-Trip reference retains safe tombstone/FK, never resurrects; nonexistent/cross-Trip reference fails materialization
M4 Trip deletion physically cascades active and archived Places after itinerary projection removal
```

---

## User lifecycle

Test:

```text
ACTIVE
DELETED
BANNED
```

Soft delete phải:
- giữ User row;
- tombstone email;
- giải phóng email gốc;
- invalidate mọi AuthToken chưa dùng;
- delete/unlink OAuth Account;
- cùng original email hoặc Google identity tạo/link User ID mới được;
- không xóa historical foreign keys.

BANNED:
- giữ email gốc;
- giữ OAuth Account identity;
- email/Google identity không đăng ký hoặc link lại được.

Auth persistence:
- `User.name` nullable; provider thiếu name không tạo persisted name giả từ email;
- Google identity được lưu một lần theo `Unique(provider, providerAccountId)`;
- raw verification/reset token không xuất hiện trong database;
- đúng token hash + type + user + chưa hết hạn + `usedAt IS NULL` mới hợp lệ;
- consume đồng thời chỉ một request thành công;
- consume thành công cập nhật User và `usedAt` trong cùng transaction;
- token sai type, hết hạn hoặc đã dùng bị từ chối;
- disable account đánh dấu mọi token chưa dùng và unpublish authored plans trong cùng transaction;
- JWT session không tạo `Session` row và reset password không revoke JWT hiện có.

---

# 6. API contract tests

Các route quan trọng phải test:

```text
success response
validation failure
authentication failure
authorization failure
not found
conflict
```

Error shape:

```json
{
  "error": {
    "code": "...",
    "message": "..."
  }
}
```

Không để mỗi route trả error format khác nhau.

---

# 7. Authentication tests

Bắt buộc cover:

```text
email/password register
email verification required
valid login
invalid password
Google OAuth account creation
Google email auto-link
Google verified-email auto-link vào local User chưa verify invalidates password credential và old verification/reset token
BANNED account rejected
DELETED account cannot login
DELETED email reuse creates a new User ID
DELETED Google identity can create/link a new User ID
BANNED email and Google identity cannot be reused
password reset token
expired reset token
used reset token
concurrent registration
one-time AuthToken consumption
token replacement race
```

Password tests phải verify Argon2id hash/verify, encoded hash không chứa plaintext và cấu hình benchmark không thấp hơn baseline đã khóa. Email tests mock tại `emailService` boundary; E2E production smoke xác nhận Resend sender/domain gửi được verification/reset link mà không ghi raw token vào log.

JWT test:

```text
valid session
expired/invalid session
User.status != ACTIVE
JWT issued before disable is rejected on the next protected request
```

Dynamic permission không được lấy từ JWT.

---

# 8. Authorization tests

## Trip-level

```text
non-member → 403
MEMBER cannot delete Trip
MEMBER cannot invite
MEMBER cannot remove user
OWNER can manage Trip
```

## Plan

```text
OWNER + VIEW → write allowed
MEMBER + VIEW → write denied
MEMBER + EDIT → write allowed
```

## Expense

```text
creator → update/delete allowed
non-creator → denied
OWNER non-creator → denied
```

## Comment

```text
creator → delete allowed
non-creator → denied
OWNER non-creator → denied
```

---

# 9. Realtime E2E

Realtime là feature chính nên phải có multi-user E2E.

Dùng Playwright với hai browser contexts:

```text
context A → User A
context B → User B
```

Test:

```text
A và B mở cùng Trip
```

## Concurrent edit

```text
A sửa Plan
B sửa Plan
→ state converge
```

## Drag-drop

```text
A move item
→ B thấy update
```

## Cross-day move

```text
A move Place Day 1 → Day 2
→ B thấy cùng state
```

## VIEW mode

```text
OWNER đổi EDIT → VIEW
→ MEMBER mất write permission
```

## EDIT mode

```text
OWNER đổi VIEW → EDIT
→ MEMBER có write permission
```

## Remove member

```text
OWNER remove MEMBER
→ MEMBER mất realtime access
```

---

# 10. Realtime persistence tests

Test debounce:

```text
nhiều update nhanh
→ không persist mỗi update
→ sync sau debounce
```

Test:

```text
Yjs snapshot
→ YjsDocument
```

và:

```text
Yjs
→ Itinerary
→ ItineraryItem
```

Materialized state phải khớp authoritative Yjs state.

---

# 11. Realtime failure tests

Simulate DB failure:

```text
sync attempt 1 fail
sync attempt 2 fail
sync attempt 3 fail
```

Verify:
- Yjs state không rollback;
- retry dùng backoff;
- Sentry/error logger được gọi;
- later sync có thể catch up PostgreSQL.

Không cần E2E cho mọi retry detail nếu unit/integration đã cover.

---

# 12. Settlement E2E

Flow:

```text
create multiple expenses
        ↓
open settlement
        ↓
verify balances
        ↓
verify transfers
```

Sau:

```text
update Expense
```

settlement phải thay đổi.

Sau:

```text
delete Expense
```

settlement phải tính lại.

Không có stale SettlementRecord.

Case có creditor/debtor cùng balance phải assert thứ tự transfer dùng `userId ASC`; đảo thứ tự input không được đổi output.

---

# 13. Route optimization tests

> **Đã bỏ (2026-10-25):** route optimization (M10) không còn trong lộ trình — quyết định của user, thay bằng AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Phần dưới giữ làm lịch sử thiết kế; không triển khai.

Vì là stretch feature:

Unit test là bắt buộc.

E2E tối thiểu:

```text
open day
select start
preview optimization
see distance comparison
apply route
verify Yjs order changed
```

MEMBER + VIEW:

```text
preview allowed
apply denied
```

---

# 14. Community tests

## Engagement (Đợt B)

- Integration (`src/test/integration/public-plan-engagement.integration.test.ts`, `public-plan-comment.integration.test.ts`): ma trận quyền và lỗi cho like/views/comments (khách, ACTIVE, DELETED/BANNED, plan ẩn, sai origin); like đồng thời (20 người) giữ `likeCount` = số hàng; `updatedAt` không đổi; like của tài khoản đã xóa/bị cấm còn; lượt xem dedupe theo ngày, bỏ tác giả/bot, luôn 204, vượt giới hạn không đếm; `sort=likes` keyset ổn định và cursor khác loại bị từ chối; `engagement` đếm đúng (bỏ bình luận đã xóa và của BANNED); bình luận xóa mềm giữ hàng và nội dung; CHECK DB độc lập với service.
- Component: `like-button`, `view-tracker` (Strict Mode chỉ gửi một request), `comments-section`, `discover` (số đếm, link sắp xếp).
- E2E `src/test/e2e/engagement-flow.spec.ts`: khách đọc, người dùng like và bình luận, tác giả xóa, số đếm trên Explore.

## Physical schema và publish

Integration/API tests với PostgreSQL thật phải verify:

```text
PublicPlan.sourceTripId unique khi non-null; nhiều hidden rows có sourceTripId = null
DB CHECK: durationDays > 0; PUBLISHED bắt buộc có sourceTripId
DB CHECK: ba Trip lineage fields phải cùng null hoặc cùng có giá trị
FK Restrict ngăn hard-delete Trip/User/PublicPlan trái lifecycle contract
Trip clone có nullable sourcePublicPlanId/sourceAuthorId/sourceAuthorNameSnapshot
lineage fields all-null với Trip trực tiếp và all-present với Trip clone
ACTIVE OWNER first-publish → 201, một PublicPlan row, status PUBLISHED
MEMBER/non-owner không được publish hoặc đọc management state
OWNER metadata title/destination/description được lưu; durationDays derive từ days
snapshot.schemaVersion = 1, places[] + days[] hợp lệ
dayIndex liên tục 1..durationDays; placeKey trỏ đúng snapshot-local key
optional startTime chấp nhận HH:mm 24 giờ, từ chối datetime/date/timezone
snapshot không chứa source Trip/Place/Itinerary IDs hoặc calendar dates
snapshot không chứa Expense, ExpenseSplit, TripMember, private Comment,
  Yjs bytes/Liveblocks state, ownership/private metadata
private edits sau publish không tự mutate snapshot
republish → 200, giữ PublicPlan.id/createdAt, thay metadata + snapshot,
  cập nhật publishedAt/updatedAt và authorNameSnapshot; không tạo version row
concurrent first-publish cùng Trip không tạo hai PublicPlan rows
```

## Unpublish và lifecycle

```text
OWNER unpublish → 204, row/snapshot/publishedAt còn, status UNPUBLISHED
unpublish lặp lại → 204
OWNER management GET vẫn đọc được hidden record khi Trip nguồn còn tồn tại
Trip chưa từng publish → 404 PUBLICATION_NOT_FOUND ở management route
hidden plan không có trong Explore; public detail/clone → 404 PUBLIC_PLAN_NOT_FOUND
republish hidden record giữ ID và đặt PUBLISHED, cập nhật publishedAt
hard-delete Trip nguồn → cùng transaction unpublish + sourceTripId null + delete Trip
delete fail → rollback cả publication status/linkage
author DELETED → tombstone email và unpublish mọi authored plans cùng transaction
author BANNED → giữ email gốc và unpublish mọi authored plans cùng transaction
account lifecycle fail → rollback status/email/publications
existing clones giữ nguyên sau unpublish/delete/author disable
```

## Explore và public detail

```text
anonymous/non-member đọc list và PUBLISHED detail, không được truy cập private Trip/room
public response chỉ chứa allowlisted metadata/snapshot; list không chứa snapshot
q dùng PostgreSQL full-text token search trên title, destination, description
destination filter case-insensitive exact; durationDays filter positive integer exact
latest sort publishedAt DESC, id DESC; republish đưa plan lên vị trí mới
default limit = 20; limit ngoài 1..50 và durationDays <= 0 → 400
cursor opaque dựa trên (publishedAt, id), trang kế tiếp không lặp item
same publishedAt dùng id DESC tie-break deterministically
malformed cursor → 400 INVALID_CURSOR; trang cuối nextCursor = null
```

## Clone

```text
anonymous/DELETED/BANNED user không clone được; ACTIVE user clone PUBLISHED plan → 201
startDate bắt buộc; name mặc định PublicPlan.title; currency mặc định VND
currency được chọn là currency của Trip clone, không lấy từ Trip nguồn
Trip clone destination lấy từ PublicPlan.destination và không nhận override trong v1
endDate = startDate + durationDays - 1 ngày; Day 1..N map đúng ngày clone
HH:mm ghép với ngày clone tương ứng và giữ nguyên giờ địa phương
Trip mới planMode EDIT; cloner là OWNER và member duy nhất
Place/Itinerary/ItineraryItem IDs mới, các reference được remap đúng
YjsDocument mới dùng IDs mới và khớp relational read model
Expense/ExpenseSplit/source TripMember/private Comment không được copy
source Yjs bytes/room identity và private ownership metadata không được copy
Trip lưu sourcePublicPlanId/sourceAuthorId/sourceAuthorNameSnapshot
source còn PUBLISHED → attribution name + public link
source UNPUBLISHED → attribution name snapshot, không public link
GET Trip tính lại publicLinkAvailable theo trạng thái source hiện tại
source republish/delete hoặc author disable không mutate clone/attribution
clone lỗi ở một bước → rollback toàn bộ Trip/member/Place/itinerary/Yjs rows
editing clone không mutate PublicPlan hoặc source Trip
```

## Ảnh của Trip (Đợt D)

- Unit: `photos.test.ts` (giới hạn, schema, `fitWithin`, `sniffImageType`, `hasImageMetadata` với byte JPEG/WebP tự dựng có và không có EXIF/XMP), `photo-storage.test.ts` (chọn driver, kho memory, driver blob với `@vercel/blob` được mock, driver local trong thư mục tạm, chặn key thoát thư mục), `photo-orphans.test.ts`, `prepare-photo.test.ts` (canvas giả), `photos-api.test.ts`, `photo-stack.test.tsx` (lật, phím, giảm chuyển động, ảnh lỗi), `trip-photos-dialog.test.tsx`, `trip-photos-panel.test.tsx`, `trip-cover.test.tsx`, `publication-management.test.tsx`.
- Integration (PostgreSQL, kho memory): `trip-photo-schema` (CHECK, cascade), `trip-photo` (quyền, 415/400/413/409/503, hạn mức, dọn file khi ghi lỗi, xóa Trip), `trip-photo-publication` (publish, đọc công khai, xóa có hiệu lực ngay, unpublish, clone không có ảnh, một truy vấn ảnh cho cả trang Explore).
- E2E `trip-photos-flow.spec.ts` (driver `local`): tải ảnh kèm một chuỗi bí mật nhét vào EXIF và kiểm file lưu không còn, chú thích, Make first, ảnh bìa ở thẻ vé và My Trips, publish, khách lật chồng ảnh bằng click và phím, Explore, xóa có hiệu lực ngay, ảnh thêm sau publish chưa công khai, MEMBER không có nút quản lý.
- CI không gọi Vercel Blob thật.


## Trợ lý AI (Wave C)

- Unit: `assistant.test.ts` (schema, marker, `placeNamesMatch`, khoảng cách), `ai-client.test.ts` (`streamChat`: `stream: true`, chunk rỗng, 429/5xx, lỗi giữa chừng, abort, log không có nội dung), `assistant-prompt.test.ts`, `assistant-service.test.ts` (thứ tự sự kiện, dedupe, ngân sách, trả lời rỗng → `error`, `alreadyInTrip`), `assistant-trip-context.test.ts`; component test trong `community/ui/assistant/`.
- Integration `assistant-route.integration.test.ts` (PostgreSQL, fake provider): quyền, validate, 413, 503, NDJSON, hạn mức, `tripId` lạ → 403/404 không gọi AI và không đếm hạn mức, chi phí và email không lọt vào prompt.
- E2E `assistant-flow.spec.ts`: stream giả bằng `page.route` (không gọi AI thật); khách → đăng nhập; chọn Trip, "Add to {Trip}" gọi route thật.
- E1 (chạy tay, `vitest.ai-eval.config.mts`, `assistant-eval.provider.test.ts`, 15 câu, gọi AI và Photon thật, cần user đồng ý vì tiêu quota): kết quả ở `docs/plans/wc-drafts/e1-results.md`.

## Bản nháp AI (AI-01)

CI không gọi nhà cung cấp AI, LocationIQ hay Photon thật.

Wave G (plan 36): `destination-suggest.test.ts` chạy `suggestDestinations` trên 20 response Photon thật đã ghi (`planning/server/__fixtures__/photon-suggest.json`, ghi lại bằng `photon-suggest-fixtures-eval.provider.test.ts`); `viewer.test.tsx` (cookie gợi ý, một request session cho cả trang, hint sai được sửa); `auth-route-modal.test.tsx` (callbackUrl an toàn, không render giá trị lỗi); `public-plan-viewer.test.tsx` (người xem đăng nhập/khách trên trang tĩnh); `app/plans/[publicPlanId]/page.test.tsx` (trang không import phiên, tải với viewer `null`, `revalidate = 3600`); `shared/cache/public-plan-page.test.ts`; integration `trip-photo-publication` kiểm các thao tác gọi `revalidatePublicPlanPage`; `plan-preview.test.ts` và `realtime-plan-boundary.test.tsx` (bản chỉ đọc khi đang kết nối); route, service, adapter và màn chờ cho stream NDJSON của bản nháp.

Wave E (plan 34):

- `locationiq-client.test.ts`: mapper trên 3 response LocationIQ thật đã ghi (`planning/server/__fixtures__/locationiq-*.json`: "Hội An", "Chùa Cầu" có bias, một 404), tham số request, 404 → `NO_RESULT`, 429 theo giây thử lại 1 lần, 401/5xx/timeout/body sai → lỗi, log không có query/key.
- `geocode-routing.test.ts`: không key → Photon; trần ngày → Photon; LocationIQ lỗi → Photon (Photon cũng lỗi → 503); 404 hoặc ngoài `withinKm` → thử Photon, Photon rỗng/lỗi → giữ kết quả LocationIQ; cấu hình sai → Photon. Wave F: truy vấn thay thế chỉ khi truy vấn trước trượt, theo thứ tự, có chờ `beforeAlternate`, bỏ truy vấn trùng và khi hết trần ngày, kết quả ngoài bán kính không được nhận; Photon dự phòng 3 s; cầu dao mở sau 2 lỗi, đóng sau 60 s hoặc khi thành công, không chặn đường Photon-only; gợi ý điểm đến: Photon lỗi → LocationIQ autocomplete (fixture thật `locationiq-autocomplete-toky.json`), cả hai lỗi → 503; log không có query/key.
- `ai-client.test.ts`: dòng `openrouter`, `models`, header, `servedModel`, 402; model dự phòng cho provider trực tiếp (503/429 chuyển ngay, lỗi chậm không chuyển, 400 không chuyển, stream cũng chuyển).
- Provider test chạy tay: `locationiq-fixtures-eval.provider.test.ts` (ghi fixture), `geocoder-eval.provider.test.ts` (60 địa điểm tham chiếu, Photon vs LocationIQ vs đường định tuyến). Kết quả E1: `docs/plans/we-drafts/e1-results.md` (Gemini free + dự phòng: trung vị 11,7 s, 0 AI_UNAVAILABLE trên 13 ca). Wave F: `draft-name-lookup-eval.provider.test.ts` (20 cặp `searchQuery`/tên gốc qua LocationIQ thật và qua `geocodeCandidates`; thăm dò autocomplete); kết quả ở plan 35 §8–§9 (13/13 OK, giữ 143/151 điểm, trung vị 14,3 s).

- `plan-draft-service.test.ts`: `AiProvider` mock (không mock package `openai`) và `geocodeCandidates` mock: luồng thành công; `DESTINATION_NOT_FOUND` không gọi AI; chọn điểm đến (Bangkok: bỏ làng đứng đầu, lấy thành phố có `extent`; vùng/thành phố không `extent`; ứng viên đầu tiên); vùng không `extent` → sàn 150 km, thành phố không `extent` → sàn 80 km (Wave F F-D10); ứng viên trong bán kính thay vì kết quả đầu tiên; tra bằng `name` chỉ khi không có ứng viên trong bán kính, cứu được điểm; tất cả ở xa → `TOO_FAR`; tên hiển thị = chữ người dùng nhập; bỏ `NOT_FOUND`/`TOO_FAR`; bán kính sàn 80 km khi không có `extent`, rộng hơn và chạm trần 150 km với `extent` tỉnh; ngày bị lọc hết → `emptyDays`, vẫn 200; Wave F: 1/4 điểm vẫn 200, 0 điểm → 502, 0 điểm khi Photon dự phòng lỗi/bị bỏ qua → 503, `alternateQueries` = tên gốc kèm điểm đến rồi chỉ tên gốc, truy vấn thay thế lấy ô pacer riêng, quá hạn khi chờ ô không bị lookup nuốt, `extent` rộng nhất trong các vùng chứa điểm đến; JSON lỗi hoặc sai số ngày rồi đúng → 2 lần gọi, issue nằm trong tin nhắn gọi lại, service không tự đếm rate limit; lỗi cả 2 lần → 502; không gọi lại khi 502 cắt/từ chối hoặc 503; Photon lỗi giữa chừng → 503; Photon từng request một, cách nhau đúng khoảng pacing; quá hạn chót `DRAFT_DEADLINE` → 503 `GEOCODING_UNAVAILABLE`; log không chứa `note`, `destination` hay nội dung AI.
- `ai-client.test.ts`: client `openai` giả (giữ lớp lỗi thật của SDK): mỗi `AI_PROVIDER` đúng base URL, model, `response_format` và tham số; `AI_BASE_URL`/`AI_MODEL` ghi đè; SDK không tự thử lại (`AI_SDK_MAX_RETRIES = 0`); thiếu key → 503 và `isPlanDraftEnabled()` false; `custom` thiếu URL/model → lỗi cấu hình; `length`, refusal, `content_filter` → 502; rỗng/không phải JSON → `AiInvalidJsonError`; 429, lỗi kết nối, timeout → 503 không gọi lại; 5xx nhanh → gọi lại 1 lần sau 2 s (fake timers), thành công hoặc 503; 5xx chậm không gọi lại; 400/401 giữ nguyên; log từng lần thử, không chứa prompt, request, output hay key.
- `src/shared/env/server.test.ts`: `isPlanDraftEnabled()` chỉ true khi có key; cấu hình `AI_*` sai → false (tính năng ẩn) và log `env:ai`.
- `plan-draft-prompt.test.ts`: system prompt cố định (SHA-256), có luật "chỉ JSON" và chữ "json", mô tả mọi trường; ví dụ few-shot qua `aiPlanDraftSchema` và `parseAiPlanDraft` không cần sửa.
- `place-search-service.test.ts`: fixture Photon thật đã cắt gọn (Đà Lạt không có `extent`, Lâm Đồng có) cho thứ tự `extent`; fixture dựng lại từ truy vấn tay ngày 2026-10-26 (Bangkok: 2 làng Indonesia trước thành phố; Hà Giang: `boundary=historic`) cho `kind`; `geocodeCandidates` giữ thứ tự Photon, khử trùng như `searchPlaces`, không kiểm quyền Trip.
- `src/app/api/v1/plan-drafts/route.test.ts`: unit với Prisma mock (session, origin, body và rate limit thật): 200 đếm 3 rule đúng 1 lần trước khi sinh; request bị chặn bởi giới hạn user không chạm bộ đếm toàn hệ thống; 401; 403 `ACCOUNT_DISABLED`; 403 `INVALID_ORIGIN`; 400; 429 + `Retry-After` (user và global); 503 thiếu key trước khi đếm.
- `src/test/integration/plan-draft-trip.integration.test.ts` (PostgreSQL): `POST /api/v1/plan-drafts/trips` tạo đủ Trip, OWNER, Place, Itinerary + items và `YjsDocument` khớp snapshot, không attribution; bản nháp 7 ngày > 16 KiB vẫn 201 (giới hạn route 256 KiB); snapshot sai → 400, không ghi gì; 401/403; rollback khi ghi Yjs lỗi; 429 + `Retry-After`. Test clone/public plan cũ pass không sửa.
- Component test (`community/ui/draft/*.test.tsx`, `plan-snapshot-view.test.tsx`) và E2E `src/test/e2e/plan-draft.spec.ts`: `page.route` trả fixture cho `POST /api/v1/plan-drafts` (Playwright bật tính năng bằng provider giả `AI_PROVIDER=custom`, cổng đóng), rồi tạo Trip thật qua route thứ hai và mở `/trips/[id]/plan`.
- E1 (chạy tay, không thuộc gate nào, gọi thật nhà cung cấp AI và Photon bằng key free tier): `vitest.ai-eval.config.mts` + `src/test/provider/plan-draft-eval.provider.test.ts`, 13 yêu cầu, ≥ 2 model (plan 29 §5.5, kết quả ở §10). Lệnh: `AI_EVAL_MODELS=gemini-3.5-flash-lite,gemini-3.1-flash-lite corepack pnpm exec vitest run --config vitest.ai-eval.config.mts`; key đọc từ `.env.local`, kết quả chi tiết ghi vào `.tripshare/ai-eval/` (gitignored). Unit gate loại trừ `src/test/provider/**`.

AI retrieval/indexing tests (embedding, RAG, chatbot) vẫn không thuộc CI; chỉ bổ sung khi các phần đó được đưa vào scope.

---

# 15. CI pipeline

CI chạy trên cả `push` tới `main` và `pull_request` tới `main`:

```text
lint
typecheck
unit tests
integration tests
E2E tests
build
```

PR là tùy chọn cho dự án cá nhân; khi dùng PR thì merge bị block nếu suite bắt buộc fail. Direct push tới `main` vẫn phải kích hoạt cùng required checks.

Pipeline đề xuất:

```text
install
  ↓
lint + typecheck
  ↓
unit
  ↓
start PostgreSQL test service
  ↓
migration
  ↓
integration
  ↓
build/start app
  ↓
Playwright E2E
```

Có thể parallelize khi suite lớn hơn.

---

# 16. Coverage policy

Không đặt target tổng như:

```text
80% coverage
```

làm acceptance criterion.

Ưu tiên cover:
- business-critical paths;
- permission boundaries;
- algorithms;
- transaction behavior;
- failure cases.

Coverage report có thể dùng để phát hiện vùng chưa test, nhưng không phải KPI chính.

---

# 17. What not to test

Không test implementation detail không có giá trị.

Ví dụ tránh:
- test getter đơn giản;
- test Prisma framework behavior;
- test library internals;
- snapshot test toàn UI không có mục đích;
- mock-heavy tests chỉ verify function call.

Ưu tiên behavior:

```text
input
→ observable result
```

---

# 18. Test data

Test fixtures phải deterministic.

Ví dụ:

```text
OWNER
MEMBER_EDIT
MEMBER_VIEW
LEFT_MEMBER
DELETED_USER
BANNED_USER
PUBLIC_PLAN_AUTHOR
PUBLIC_PLAN_READER
PUBLIC_PLAN_CLONER
```

Expense fixtures:

```text
EQUAL
PERCENTAGE
CUSTOM
```

Không phụ thuộc random data nếu không seed cố định.

---

# 19. Required pre-merge checks

PR liên quan business logic không được merge nếu thiếu test tương ứng.

Ví dụ:

```text
permission change
→ authorization test required

expense algorithm change
→ unit + integration test required

realtime behavior change
→ realtime test required

schema change
→ migration + integration test required

Community publish/clone change
→ privacy boundary + independence tests required
```

---

# 20. Out of scope v1

Không cần:

```text
load testing infrastructure
chaos testing
multi-region testing
large-scale concurrency benchmark
full visual regression suite
mutation testing
AI/vector retrieval test infrastructure
```

Có thể bổ sung sau khi có usage thực tế.

---

# 21. Decisions locked for v1

```text
Unit:
Vitest

Integration:
Vitest + real PostgreSQL test DB

Prisma mock:
no for integration tests

E2E:
Playwright

Realtime E2E:
2 browser contexts / 2 users

CI on push/pull_request to main:
unit + integration + E2E + build

Coverage:
no global percentage target

Focus:
critical behavior and invariants

Community:
physical schema, publication lifecycle, Explore cursor/privacy, clone independence

Auth:
real PostgreSQL token lifecycle + Argon2id + mocked Resend boundary

Settlement tie-break:
userId ASC
```
