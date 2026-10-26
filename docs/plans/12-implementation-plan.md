# TripShare — Implementation Plan

Tài liệu này chuyển các contract trong `docs/01`–`docs/11` thành thứ tự triển khai. Nó không thay thế ERD, API hoặc permission contract; khi có khác biệt, cập nhật contract nguồn trước rồi mới sửa code.

---

# 1. Trạng thái bắt đầu

Repository hiện có tooling và approved UI foundation:

```text
src/                 App Router + approved UI implemented from Figma PNG 2x references
prisma/              chưa triển khai production schema/migrations
package.json         đã có frontend/test tooling ban đầu
backend/auth/domain  chưa triển khai
```

UI hiện tại đã được người dùng review/approve và là current visual source of truth. M0 phải inventory, validate, cleanup và normalize foundation hiện có; không thay thế hoặc xây một design system song song. Mock content/unimplemented behavior là development scaffolding, không phải bằng chứng feature đã hoàn tất.

Nguồn contract theo domain:

| Domain | Tài liệu authoritative |
|---|---|
| Product scope | `01-overview-final.md` |
| Physical data model | `02-erd-final.md` |
| HTTP contract | `03-api-routes.md` |
| Authentication/authorization | `04-auth-permissions.md` |
| Service boundaries | `05-services.md` |
| Settlement | `06-debt-simplification-revised.md` |
| Realtime | `07-realtime-sync.md` |
| Route optimization | `08-route-optimization.md` (M10 đã bỏ 2026-10-25, chỉ còn để tham khảo) |
| Test gates | `09-testing-strategy.md` |
| Deployment | `10-deployment.md` |
| Community decisions | `11-community-decisions.md` |

---

# 2. Phạm vi hoàn thành

## Required v1

```text
Auth + User lifecycle
Trip + Membership + invitation
Place + Comment + Map
Collaborative Plan with Yjs/Liveblocks
Expense Tracking + live Settlement
Publish PublicPlan
Explore PublicPlan
Clone PublicPlan
CI/CD + monitoring + production smoke tests
```

## Optional after required v1 is stable

```text
Daily route optimization preview (M10, đã bỏ 2026-10-25)
AI-01 Plan with AI: bản nháp lịch trình bằng AI → Trip mới (thay M10)
```

M10 Route optimization đã bỏ theo quyết định của user 2026-10-25 (plan 29 D10), thay bằng AI-01 (`docs/plans/29-ai-01-plan-draft-plan.md`). AI-01 không chặn release Core + Community; nó được làm trên nhánh `ai/ai-01` và chỉ merge vào `main` sau M9 R1. AI search/chatbot, vector database, likes, public comments, admin UI/API, media upload, Redis, queue và worker không nằm trong implementation plan v1.

Archive, Notifications, global Search, Weather, Packing List, Budget limits và Trip Readiness là product roadmap sau v1. Không scaffold schema/API hoặc hiển thị dead controls cho chúng trong các milestone M0–M9.

---

# 3. Dependency order

```mermaid
flowchart LR
    M0["M0 Bootstrap"] --> M1["M1 Data + Auth"]
    M1 --> M2["M2 Trip + Membership"]
    M2 --> M3["M3 Place + Plan foundation"]
    M3 --> M4["M4 Yjs realtime"]
    M4 --> M5["M5 Expense + Settlement"]
    M5 --> M6["M6 Publish"]
    M6 --> M7["M7 Explore"]
    M7 --> M8["M8 Clone"]
    M8 --> M9["M9 Hardening + Release"]
    M9 -. dropped .-> M10["M10 Route optimization (dropped 2026-10-25)"]
    M9 -. after R1 .-> AI01["AI-01 Plan with AI"]
    M9 -. later .-> AI["Future AI"]
```

Không bắt đầu Community trước khi Yjs authoritative state và materialized read model ổn định. M10 route optimization đã bỏ (2026-10-25); AI-01 thay vào đó và chỉ merge vào `main` sau khi M9 R1 đạt release gate.

---

# 4. Quy tắc triển khai chung

Mỗi vertical slice đi theo thứ tự:

```text
contract/schema
→ migration nếu cần
→ pure validation/domain helper
→ service
→ Route Handler
→ UI
→ integration/E2E tests
```

Các rule bắt buộc:

1. Next.js App Router monolith; Route Handler không chứa business logic.
2. Service dùng function-based API và truy cập Prisma trực tiếp; không thêm Repository layer.
3. Zod kiểm tra request shape; service kiểm tra business invariant.
4. Mọi protected request resolve User từ DB và yêu cầu `status = ACTIVE` trước authorization.
5. JWT chỉ giữ identity; membership, role, `planMode`, ownership và publication state luôn đọc từ DB.
6. Yjs là write source of truth cho collaborative itinerary; không tạo REST write CRUD cho `ItineraryItem`.
7. Money dùng Prisma Decimal/domain decimal; API dùng decimal string và precision theo currency.
8. Mutation nhiều record phải giữ transaction boundary trong `05-services.md`.
9. Prisma migration được commit/review/test; không dùng `prisma db push` cho production.
10. Chỉ thêm test chứng minh behavior, permission, transaction, privacy hoặc thuật toán quan trọng.
11. Không áp dụng universal `User → Trip` pessimistic lock. Ưu tiên transaction, unique/FK/check constraints, authorization re-check và conditional writes; stronger isolation chỉ dùng cho race cụ thể như token consume/replacement, concurrent register và invite acceptance.

---

# 5. M0 — Project bootstrap

## Deliverables

- Inventory App Router/tooling/approved UI hiện có; không scaffold trùng phần đã phù hợp.
- Audit/normalize approved foundation: giữ layout/visual/navbar/page structure đã duyệt, hợp nhất component/theme/routing/layout primitive trùng lặp và loại fake production data mà không redesign.
- Coi `/discover` và navigation Discover hiện có là milestone-inactive scaffolding: M0 cleanup phải ẩn/remove khỏi production route/navigation M0–M6. Giữ useful visual components unused và chỉ expose lại tại M7 khi public list/detail hoạt động thật.
- Chọn một package manager, commit đúng một lockfile và dùng cùng package manager trong CI/Vercel.
- Tạo cấu trúc tối thiểu:

```text
src/app/
src/components/
src/services/
src/domain/
src/lib/
src/schemas/
src/test/
prisma/
```

- Cấu hình strict TypeScript, lint, format, environment validation và absolute imports.
- Cài Prisma/PostgreSQL client, Zod, Vitest và Playwright.
- Tạo `.env.example` chỉ chứa tên/placeholder; không commit secret.
- Tạo GitHub Actions skeleton chạy lint, typecheck, unit test và build; integration/E2E được bật khi database/app fixtures tồn tại.
- CI trigger cho cả `push` tới `main` và `pull_request` tới `main`; PR/feature branch là tùy chọn cho thay đổi lớn/rủi ro, không bắt buộc cho mọi work item.
- Viết README local setup, migration và test commands.

## Exit gate

```text
install từ clean checkout thành công
lint pass
typecheck pass
unit smoke pass
production build pass
CI dùng đúng lockfile
approved UI đã được validate/normalize thành một component/theme/routing foundation
navigation không expose feature chưa đến milestone
```

**Implementation status (2026-09-28): M0–M3 COMPLETE locally/automated.** Approved UI foundation đã được validate/normalize. M1 auth/recovery/lifecycle, M2 Trip/membership/generic invite và M3 Place/Comment/itinerary read model/Leaflet map đều pass trên PostgreSQL cùng Playwright. `/trips/[tripId]/plan` dùng dữ liệu thật; production vẫn không expose `/discover`, Expenses hoặc feature milestone sau. Migrations 001→003 đã pass cả upgrade và clean reset trên dedicated `tripshare_test`; development DB chỉ được migrate deploy, không reset. Realtime editing, production materialization và route optimization vẫn thuộc M4/M10. Google OAuth callback thật cùng Resend delivery thật còn pending external credentials/domain; remote CI chưa chạy vì chưa cấu hình remote repository.

---

# 6. M1 — Physical schema nền tảng và Auth

## Migration 001: User/Auth

Tạo `User`, Auth.js `Account`, `AuthToken` và enums theo `02-erd-final.md`.

```text
User.status = ACTIVE | DELETED | BANNED
User.name nullable
AuthToken.type = EMAIL_VERIFY | PASSWORD_RESET
Unique User.email
Unique Account(provider, providerAccountId)
Unique AuthToken.tokenHash
```

V1 dùng JWT session, không tạo bảng `Session`. Raw verification/reset token không lưu database.

## Auth implementation

- Cấu hình Auth.js cho Google OAuth và Email + Password.
- Google verified email trùng User `ACTIVE` phải link `Account` vào cùng User.
- Nếu User local cùng email chưa verify, Google auto-link phải set `passwordHash = null`, invalidate verification/reset token cũ và chỉ cho password được lập lại qua verified recovery/reset.
- Email/password hash bằng Argon2id. Baseline trước benchmark: `m = 19456 KiB`, `t = 2`, `p = 1`.
- Benchmark hash/verify trên Vercel runtime trước production; không hạ thấp baseline.
- Implement `issueAuthToken()` và atomic `consumeAuthToken()` theo type, hash, expiry, `usedAt` và current User state.
- Gửi verification/reset email qua `emailService` dùng Resend.
- Commit User/AuthToken trước khi gọi Resend; không giữ DB transaction qua network request. Delivery failure phải retry được hoặc cho phép user yêu cầu link mới.
- Implement protected-request helper: session → User DB row → ACTIVE check.
- Implement soft delete transaction: tombstone email, `DELETED`, invalidate unused AuthToken, delete/unlink OAuth Account và giữ User/historical FK; mở rộng transaction để unpublish authored PublicPlan tại M6.
- Ban vẫn là operational DB action, giữ email/OAuth Account và invalidate token; tại M6 phải đồng thời unpublish authored PublicPlan.
- Commit runbook/parameterized transaction cho thao tác `DELETED`/`BANNED`; không vận hành bằng một câu `UPDATE status` rời rạc.

Auth.js giữ provider endpoints. Trước khi code custom register/verify/forgot/reset handlers, bổ sung request/response cụ thể vào `03-api-routes.md`; route dự kiến:

```text
POST /api/v1/auth/register
POST /api/v1/auth/verify-email
POST /api/v1/auth/forgot-password
POST /api/v1/auth/reset-password
```

## Tests và exit gate

- Migration chạy được trên PostgreSQL sạch và rollback/reset được trong test environment.
- Register không lưu plaintext password hoặc raw token.
- Email/password chưa verify không login; token sai type/hết hạn/đã dùng bị từ chối.
- Hai request consume cùng token chỉ một request thành công.
- Google auto-link chỉ dùng verified email; `BANNED` bị từ chối; email đã tombstone tạo User mới được.
- DELETED Google identity được reuse cho User ID mới; BANNED email/provider identity không reuse.
- Concurrent registration, one-time token consume và token replacement race pass bằng constraints/transaction/conditional writes phù hợp.
- JWT cũ của `DELETED`/`BANNED` nhận `403 ACCOUNT_DISABLED` ở protected API.
- Password reset không revoke JWT session hiện tại.
- Email provider được mock tại `emailService` boundary trong automated tests.
- DB cooldown cho resend/reset được phép ở M1; edge/provider rate limit là production gate, không thêm Redis/worker/queue để chặn M1 development.
- Google OAuth/real Resend smoke có thể pending khi thiếu credentials/domain; không chặn phần M2 độc lập trên local/test nhưng chưa đạt production readiness.

---

# 7. M2 — Trip, Membership và invitation

## Migration 002: Trip ownership

Tạo `Trip`, `TripMember`, `YjsDocument` và unique/FK/index tương ứng. `Trip.destination` là required human-readable string. `Trip.startDate`/`endDate` map PostgreSQL `DATE` và API `YYYY-MM-DD`. Chưa thêm Community lineage fields ở migration này.

## Deliverables

- `tripService`: create/list/get/update/updatePlanMode/delete foundation.
- Trip create/update validation và list/detail response luôn thực thi contract `destination` non-empty.
- `memberService`: list, signed invite issue/accept, remove, leave.
- Atomic create Trip + OWNER TripMember + valid encoded empty `YjsDocument` ngay từ đầu; chưa cần Liveblocks connection ở phase này.
- Permission helpers `assertTripMember()` và `assertTripOwner()`.
- API/UI cho trip list, create, detail, settings và member management.
- Create Trip không nhận `planMode`; service luôn tạo `EDIT`, OWNER chỉ đổi sau create.
- OWNER không leave; v1 không transfer ownership.
- Invitation token signed + expiry; không tạo `TripInvitation` table.
- Frontend invitation route duy nhất là `/invites/accept?token=...`; preserve safe return URL và explicit Join trước POST.

## Tests và exit gate

- `Trip.createdBy` khớp OWNER membership.
- Duplicate membership bị unique constraint chặn.
- OWNER-only actions trả đúng error; remove/leave có hiệu lực từ request sau.
- Removed/left member không làm mất historical ownership reference.
- Invite generic dùng được bởi nhiều user; duplicate same-user accept trả `ALREADY_MEMBER`; expired/invalid cases pass.
- API calendar dates accept/return `YYYY-MM-DD`, không timezone shift và invalid range bị từ chối.

---

# 8. M3 — Place, Comment, itinerary read model và Map

## Migration 003: Plan foundation

Tạo `Place`, `Comment`, `Itinerary`, `ItineraryItem` cùng cascade/unique/index trong ERD. `Itinerary.date` dùng PostgreSQL `DATE`; `ItineraryItem.placeId` dùng `onDelete: Restrict`.

## Deliverables

- Dùng `YjsDocument` đã được khởi tạo atomically cùng Trip ở M2.
- `placeService`, `commentService`, relational `itineraryService`.
- Leaflet/OpenStreetMap view, markers và Place detail trong responsive UI.
- Day/Place/Itinerary domain types và canonical Yjs shape dùng ở M4.
- Itinerary REST chỉ đọc materialized state; không thêm REST mutation cho item/order.
- Referenced Place delete trả `409 PLACE_IN_USE`; DELETE không mutate Yjs. M3 đã có relational guard/physical deletion baseline; D-M4-03 thay normal DELETE từ M4 bằng archive `Place.archivedAt` sau authoritative Yjs current-reference check. Stale archived same-Trip reference hợp lệ, unknown/cross-Trip invalid.
- Plan permission tách khỏi Expense permission; comment vẫn được tạo ở `VIEW`.

## Tests và exit gate

- Resource phải thuộc đúng Trip; cross-trip ID bị từ chối.
- MEMBER `VIEW` không sửa Place nhưng vẫn comment; OWNER luôn sửa Plan được.
- Chỉ creator xóa Comment; không có owner override.
- Trip delete cascade đúng private child graph.
- FK Restrict chặn accidental Place deletion; không có REST ItineraryItem write handler; M3 fixtures không phải production write path.
- Map/UI không yêu cầu dữ liệu ngoài Place contract.

---

# 9. M4 — Yjs/Liveblocks realtime

## Deliverables

- Một Liveblocks room/Yjs document cho mỗi Trip.
- Server-side realtime auth đọc User status, Trip membership, role và current `planMode`.
- OWNER luôn có write; MEMBER chỉ write khi `planMode = EDIT`.
- Cross-day drag/drop dùng một Yjs transaction.
- `itinerarySyncService` persist Yjs update và materialize `Itinerary`/`ItineraryItem` read model theo debounce 2 giây.
- Reconnect hydrate từ persisted Yjs state; không tạo write path cạnh tranh từ relational model.
- Khi đổi mode/remove member/disable User, connection phải refresh/reconnect theo cơ chế được Liveblocks SDK đang dùng hỗ trợ. Verify API hiện hành trong official SDK docs tại thời điểm code.
- Migration `004_place_archive` thêm nullable `Place.archivedAt`; normal active Place query loại archived row. DELETE khi current authoritative reference còn tồn tại trả `409`; nếu không thì archive row, giữ Comments/User history và không mutate Yjs. Materializer phân biệt active same-Trip, archived same-Trip tombstone, nonexistent và cross-Trip. Archived reference có safe removed-place presentation, không restore/reuse ID. Strict room cutover phục vụ permission lifecycle, không cấm stale archived ID trong Yjs.

## Tests và exit gate

- Hai browser context sửa đồng thời và converge.
- Reorder/cross-day move không mất item hoặc tạo duplicate.
- MEMBER `VIEW` không gửi write; đổi `EDIT → VIEW` có hiệu lực với connection đang mở.
- Removed/disabled user mất quyền realtime.
- DB failure retry không rollback Yjs; later sync catch up read model.
- Reload/reconnect khôi phục đúng persisted state.
- Place archive/current-reference guard, stale tombstone replay không resurrect, active-only catalog và invalid unknown/cross-Trip materialization đều pass; Trip deletion physical cascade active/archived Places sau khi gỡ itinerary projection.

---

# 10. M5 — Expense Tracking và Settlement

## Migration 005: Expense

Tạo `Expense`, `ExpenseSplit`, unique/index/cascade theo ERD.

## Deliverables

- `expenseService` create/read/update/delete với EQUAL/PERCENTAGE/CUSTOM normalization.
- Khi create/update, `paidBy` và mọi split user phải là current Trip member. Expense lịch sử vẫn giữ reference sau khi member rời/bị remove hoặc User chuyển `DELETED`.
- `settlementService` tính balance live bằng Decimal và currency precision mapping.
- Greedy largest debtor ↔ largest creditor.
- Nếu balance bằng nhau, chọn `userId ASC` độc lập cho creditor và debtor.
- Expense UI tách khỏi `planMode`; settlement hiển thị balance và transfer result.

## Tests và exit gate

- Split totals, percentage 100%, rounding remainder và currency precision pass.
- Chỉ `Expense.createdBy` update/delete; `paidBy` không cấp ownership.
- Settlement giữ tổng balance bằng 0, không self/zero transfer và mọi balance settle về 0.
- Đảo input order không đổi kết quả khi có tie; expected transfer dùng `userId ASC`.
- Update/delete expense phản ánh ngay ở settlement; không có `SettlementRecord`.

Đạt M5 nghĩa là private Core v1 hoàn chỉnh về chức năng, nhưng chưa đạt release vì Community là required v1.

---

# 11. M6 — Publish PublicPlan

**Implementation status (2026-10-05): COMPLETE.** Migration `006_public_plan`, OWNER publication management API/UI, privacy-safe snapshot projection, Trip/account lifecycle integration, and the full M6 exit gate passed. M7 Explore subsequently completed on 2026-10-07 and M8 Clone on 2026-10-10.

## Migration 006: Community schema

- Tạo `PublicPlan` và enum `PUBLISHED | UNPUBLISHED`.
- Thêm ba nullable lineage fields vào `Trip`.
- Thêm unique/FK, raw SQL `CHECK`, full-text GIN index và keyset/filter indexes trong ERD.
- Dùng `onDelete: Restrict` để buộc source lifecycle đi qua service transaction.
- Test migration trên PostgreSQL thật; không thay bằng SQLite.

## Deliverables

- `publicPlanService.publishPlan()`, management read và unpublish.
- Snapshot projector allowlist Plan/Place fields, relative `Day 1…N`, local `HH:mm`, snapshot-local keys và `schemaVersion = 1`.
- Atomic upsert theo `sourceTripId`: first publish tạo ID; republish giữ ID và thay metadata/snapshot.
- Unpublish giữ snapshot; private edits không tự mutate publication.
- Mở rộng delete Trip transaction: unpublish + null `sourceTripId` rồi cascade private children.
- Mở rộng DELETED/BANNED operation: invalidate token + unpublish mọi authored PublicPlan trong cùng transaction.
- OWNER publication management UI; không thêm cover/media.

## Tests và exit gate

- OWNER publish được; MEMBER/non-owner bị từ chối.
- Concurrent first publish không tạo hai rows.
- Privacy allowlist chứng minh không có Expense, members, private comments, private IDs, exact dates hoặc Yjs bytes.
- Republish giữ ID/createdAt và cập nhật publishedAt/content.
- Unpublish ẩn public read/clone nhưng OWNER management vẫn đọc được khi source Trip tồn tại.
- Delete source/disable author rollback toàn bộ nếu một bước fail.

---

# 12. M7 — Explore Public Plans

**Implementation status (2026-10-07): COMPLETE.** Anonymous public list/detail, privacy-safe DTOs, PostgreSQL search/filter/keyset pagination, real responsive Discover/detail UI, navigation activation, and the full M7 exit gate passed. M8 Clone subsequently completed on 2026-10-10.

## Deliverables

- Public list chỉ query `PUBLISHED`.
- PostgreSQL full-text search cấu hình `simple` trên title/destination/description.
- Destination exact case-insensitive và exact `durationDays` filters.
- Latest keyset pagination `(publishedAt DESC, id DESC)` với opaque cursor.
- `limit` mặc định 20, hợp lệ từ 1 đến 50.
- Public detail đọc persisted snapshot; hidden/nonexistent cùng trả `404 PUBLIC_PLAN_NOT_FOUND`.
- Responsive Explore list/filter/detail UI; không cover, likes, comments hoặc popular sort.

## Tests và exit gate

- Anonymous user list/detail được nhưng không truy cập Trip/room nguồn.
- Search/filter combination và deterministic same-timestamp tie pass.
- Trang kế tiếp không duplicate trên dataset không đổi; malformed cursor trả `400 INVALID_CURSOR`.
- List không trả snapshot; detail chỉ trả public allowlist.
- Republish thay đổi latest order; client reset cursor khi filter/query đổi.

---

# 13. M8 — Clone PublicPlan

**Implementation status (2026-10-10): COMPLETE.** Authenticated ACTIVE users can clone a persisted `PUBLISHED` snapshot into an independent private Trip through the real API and responsive UI. The atomic transaction creates fresh Trip/member/place/itinerary/item/Yjs identities, preserves relative-day content and attribution, and serializes source/cloner/author lifecycle races with deterministic User-before-PublicPlan locking. Independent verification and the full M8 exit gate passed; no migration or dependency was added. M9 has not started.

## Deliverables

- `clonePlanService` chỉ clone `PUBLISHED` snapshot cho authenticated `ACTIVE` user.
- Input bắt buộc `startDate`; name mặc định PublicPlan title; currency mặc định `VND` hoặc giá trị user chọn; Trip destination lấy từ `PublicPlan.destination`.
- Map `Day 1…N` vào clone dates; ghép local `HH:mm` với ngày clone tương ứng.
- Một transaction tạo Trip `EDIT`, OWNER membership, remapped Places/Itinerary/Items và YjsDocument mới.
- Lưu all-or-none lineage fields và trả attribution.
- Trip detail tính `publicLinkAvailable` theo source status hiện tại; hidden source chỉ hiện author-name snapshot.
- Clone UI chuyển user tới Trip mới sau khi transaction thành công.

## Tests và exit gate

- Mọi ID/Yjs room identity mới; relational read model khớp Yjs state.
- Không copy Expense, member, private Comment, ownership metadata hoặc source Yjs bytes.
- Date/time/currency defaults và custom values đúng contract.
- Failure giữa transaction không để orphan rows.
- Source unpublish/republish/delete hoặc author disable không mutate clone/attribution snapshot.
- Editing clone không mutate PublicPlan hay source Trip.

Đạt M8 nghĩa là toàn bộ functional scope bắt buộc của v1 đã có.

---

# 14. M9 — Hardening, CI/CD và release

## Quality gate

GitHub Actions trên cả `push` tới `main` và `pull_request` tới `main` phải chạy:

```text
lint
typecheck
unit
PostgreSQL migration + integration
build
Playwright E2E
```

Required E2E journeys:

```text
register → verify → login
Google login/link
create Trip → invite/join → permission changes
two-user realtime edit → VIEW/EDIT transition
create/update/delete Expense → settlement
publish → anonymous Explore/detail → authenticated clone
unpublish/disable/delete source lifecycle
```

## Production readiness

- Configure separate development/test/production databases and credentials.
- Configure `DATABASE_URL`, `DATABASE_URL_TEST`, `AUTH_SECRET`, Google OAuth, Liveblocks, Resend, Sentry and public app URL variables.
- Verify Resend sender/domain and run verification/reset delivery smoke tests.
- Benchmark Argon2id on production-equivalent Vercel runtime.
- Review every Prisma/raw SQL migration, backup/restore expectation and production migration command.
- Configure Vercel preview without production secrets/data.
- Configure Sentry source maps and server/client error capture without secrets/raw tokens.
- Run post-deploy smoke: login, create/read Trip, realtime connection, public plan read and independent clone.
- Seed/demo public plans must satisfy the same public-safe projector contract.

## Release gate

```text
all required CI checks pass
fresh database can migrate from zero
critical E2E pass against production-like environment
no known privacy/auth/data-loss defect
monitoring and rollback path verified
Core + Community acceptance criteria pass
```

Sau release, mời nhóm 20–30 người dùng mục tiêu và thu thập lỗi/phản hồi theo các success metrics trong overview.

---

# 15. M10 — Route optimization stretch (DROPPED 2026-10-25)

**Status: DROPPED.** User quyết định ngày 2026-10-25 bỏ route optimization và thay bằng AI-01 "Plan with AI" (plan 29 D10, `docs/plans/29-ai-01-plan-draft-plan.md`). Phần dưới giữ lại làm lịch sử; không triển khai.

Chỉ bắt đầu khi M9 đã đạt release gate hoặc Core + Community đã ổn định đủ để không làm trễ release.

## Deliverables

- Haversine distance matrix.
- Nearest Neighbor initial route và 2-opt improvement.
- Stable output/tie behavior theo `08-route-optimization.md`.
- Preview API trả original/optimized order, distance và improvement; server không mutate Plan.
- Client chỉ apply result qua Yjs khi có realtime write permission.

## Exit gate

- Unit tests cho 0/1/2 points, deterministic tie, invalid coordinates và route improvement.
- Integration permission/ownership checks.
- MEMBER `VIEW` preview được nhưng không apply; OWNER và MEMBER `EDIT` apply qua Yjs được.

---

# 16. Migration order

| Migration | Nội dung | Phase |
|---|---|---|
| `001_user_auth` | User, Account, AuthToken, auth enums/indexes | M1 |
| `002_trip_membership` | Trip, TripMember, YjsDocument, ownership/unique indexes | M2 |
| `003_plan_realtime` | Place, Comment, Itinerary, ItineraryItem (M3 baseline, immutable) | M3 |
| `004_place_archive` | Nullable `Place.archivedAt`; chỉ active-query index nếu cần | M4 |
| `005_expense` | Expense, ExpenseSplit | M5 |
| `006_public_plan` | PublicPlan, Trip lineage, CHECK/GIN/keyset/filter indexes | M6 |

Mỗi migration phải được thử trên database trống và trên schema của migration trước. Raw SQL constraint/index phải nằm trong migration được commit, không chạy thủ công ngoài repository.

---

# 17. Implementation slicing

Mỗi slice nên có một mục tiêu quan sát được. Feature branch/PR không bắt buộc cho công việc thường ngày của dự án cá nhân; dùng PR khi thay đổi lớn/rủi ro cần review độc lập. Gợi ý:

```text
bootstrap/tooling
auth schema + migration
credentials auth
Google linking
verification/reset + Resend
Trip CRUD + permission helpers
membership/invite
Place/Comment/Map
Yjs room auth
Yjs persistence/materialization
Expense splits
Settlement
PublicPlan schema/projector
Publish lifecycle
Explore query/UI
Clone transaction/UI
release hardening
route optimization stretch (M10, đã bỏ 2026-10-25)
```

Không trộn migration lớn, UI redesign và nhiều domain service trong một slice. Khi implementation làm thay đổi contract, cập nhật file docs tương ứng trong cùng change set.

---

# 18. Rủi ro cần chặn sớm

| Rủi ro | Điểm kiểm soát |
|---|---|
| Hai write source cho itinerary | Không tạo REST item mutation; Yjs authoritative từ M4 |
| Stale authorization trong JWT/realtime | Mọi request/room auth đọc DB; test mode/member/account transition |
| Token bị lộ hoặc dùng hai lần | Chỉ lưu hash, không log raw token, atomic consume test |
| Password hashing quá nặng/nhẹ | OWASP baseline + benchmark Vercel trước production |
| PublicPlan lộ dữ liệu riêng | Allowlist projector + privacy integration tests trước Explore |
| Clone để lại dữ liệu dở dang | Một transaction + failure injection test |
| Xóa Trip/disable User làm publication còn public | Cross-domain transaction + DB Restrict/CHECK |
| Cursor không deterministic | `(publishedAt, id)` keyset + same-timestamp test |
| Yjs và read model lệch | Materialization/reconnect/failure tests trước Community |
| Production config dùng nhầm secret/data | Tách env/database/provider credentials và deployment smoke checklist |

---

# 19. Decisions locked for implementation

```text
Architecture:
Next.js App Router monolith + service layer + Prisma/PostgreSQL

Auth:
Google OAuth + Email/Password
Auth.js Account table
JWT session; no Session table
shared hashed AuthToken with EMAIL_VERIFY/PASSWORD_RESET
Resend email delivery
Argon2id password hash; OWASP baseline then Vercel benchmark
User.name nullable; no fabricated persisted name from email
DELETED unlinks OAuth Account; BANNED retains email/provider identity
verified Google auto-link invalidates unverified password/token state

Calendar dates:
Trip.startDate/Trip.endDate/Itinerary.date = PostgreSQL DATE
API = YYYY-MM-DD; no UTC-midnight serialization

Realtime:
one Yjs document per Trip via Liveblocks
Yjs authoritative; PostgreSQL itinerary is materialized read model

Settlement:
largest debtor/creditor greedy
Decimal + currency precision
userId ASC tie-break
no SettlementRecord

Community:
hybrid relational metadata + JSON snapshot
one PublicPlan per source Trip
republish keeps ID; unpublish retains hidden snapshot
latest cursor = publishedAt + id; default 20, max 50
relative days + optional local HH:mm
clone creates independent Trip/Yjs state

Trip metadata:
required human-readable destination
clone destination comes from PublicPlan destination

UI v1:
English-only localization-ready copy
Geist font
Your Trips authenticated landing
Superseded 2026-10-17: authenticated landing = Explore (/discover), xem docs/13 §12.
Trip Overview is the bento dashboard
read-only Profile identity + device-local theme + log out
no self-service account deletion/email change
Archive/Notifications/global Search/Weather/Packing/Budget/Readiness deferred
current repository UI is the approved visual/UI foundation; M0.2 validates and normalizes it
Discover hidden through M6 and exposed only when M7 public list/detail has real implementation

Required release:
Core + Community + CI/CD/monitoring

Stretch:
route optimization preview after required v1 is stable
Dropped 2026-10-25 (plan 29 D10): replaced by AI-01 Plan with AI, merged into main after M9 R1.

Later:
AI/vector search/chatbot
```

---

# 20. External implementation references

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) — Argon2id baseline và nguyên tắc password hashing.
- [Resend Next.js guide](https://resend.com/nextjs) — App Router integration cho verification/reset email delivery.
