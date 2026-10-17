# TripShare — Detailed Implementation Plan M0–M3

**Trạng thái implementation (2026-09-28): M0–M3 COMPLETE locally/automated; C01–C10 giữ nguyên.**

Tài liệu được lập ngày 2026-09-16 và đồng bộ quyết định đã duyệt ngày 2026-09-27. Các mục milestone mô tả contract và deliverable đã duyệt; các đoạn trạng thái implementation ghi lại bằng chứng thực thi hiện tại.

M1 đã triển khai migration 001 (`User`, `Account`, `AuthToken`) và auth lifecycle. M2 đã triển khai migration 002 (`Trip`, `TripMember`, `YjsDocument`) cùng Trip/membership/invite. M3 đã triển khai migration 003 (`Place`, `Comment`, `Itinerary`, `ItineraryItem`), Place/Comment APIs, itinerary REST read model, canonical Yjs round-trip contract và Plan UI dùng Leaflet/OpenStreetMap. Migrations 001→003 đã pass upgrade và reset/apply từ zero trên dedicated `tripshare_test`; development DB chỉ migrate deploy. Format/lint/typecheck, 45 unit, 30 PostgreSQL integration, production build và 6 Playwright tests pass. Realtime editing/materialization production/route optimization chưa triển khai và vẫn thuộc M4/M10. Google OAuth callback/link thật và Resend delivery thật vẫn là external smoke pending; production readiness vì vậy chưa hoàn tất.

## 1. Phạm vi và nguồn quyết định

Plan này chi tiết hóa M0–M3 trong [12-implementation-plan.md](12-implementation-plan.md). Không thay thế contract nguồn và không tự khóa các quyết định đang thiếu.

| Nguồn | Vai trò khi review |
|---|---|
| [01-overview-final.md](../01-overview-final.md) | Product scope |
| [02-erd-final.md](../02-erd-final.md) | Schema, FK, uniqueness, lifecycle |
| [03-api-routes.md](../03-api-routes.md) | HTTP routes, payload, errors |
| [04-auth-permissions.md](../04-auth-permissions.md) | Authentication, role, resource ownership |
| [05-services.md](../05-services.md) | Service và transaction boundaries |
| [07-realtime-sync.md](../07-realtime-sync.md) | Yjs source of truth và ranh giới M3/M4 |
| [09-testing-strategy.md](../09-testing-strategy.md) | Unit, PostgreSQL integration, Playwright |
| [10-deployment.md](../10-deployment.md) | Runtime, environments, CI |
| [11-community-decisions.md](../11-community-decisions.md) | Ràng buộc để không gây khó cho Community sau này |
| [13-ui-ux-spec.md](../13-ui-ux-spec.md) | UI, sitemap, theme, Profile |
| [TRIPSHARE-CODEX-HANDOFF.md](../TRIPSHARE-CODEX-HANDOFF.md) | Bối cảnh và các quyết định đã khóa |

Thứ tự áp dụng sau review: người dùng duyệt quyết định → sửa contract nguồn có liên quan → cập nhật plan này → người dùng yêu cầu implement → thực hiện từng milestone.

**Ba loại nội dung trong plan:**

- **Đã khóa:** quyết định đã có trong docs hoặc đã được người dùng đồng ý.
- **Đề xuất triển khai:** lựa chọn kỹ thuật phục vụ review, chưa có code chứng minh tương thích.
- **Cần chốt:** ảnh hưởng contract/schema/hành vi; phải giải quyết trước task phụ thuộc. Không coi việc tạo plan là chấp thuận các đề xuất này.

## 2. Điểm xuất phát và kết quả mong đợi

Workspace ban đầu là skeleton nhưng hiện đã có App Router, package manifest, test runner và UI được triển khai từ các PNG 2x export từ Figma rồi được người dùng review/approve. UI hiện có trong repository là **approved visual/UI foundation và visual source of truth hiện tại**. Mock content hoặc behavior chưa triển khai là development scaffolding cần được thay bằng feature thật theo milestone; điều đó không làm cho visual foundation trở thành tạm thời.

| Milestone | Kết quả có thể nghiệm thu |
|---|---|
| M0 | Project chạy local, nền giao diện chung và tooling/CI cấu hình được |
| M1 | Register → verify → login; Google login/link; forgot/reset; bảo vệ account không ACTIVE |
| M2 | Tạo/xem/sửa/xóa Trip, invite/join, quản lý thành viên và quyền OWNER/MEMBER |
| M3 | Place CRUD, Comment create/read/delete, bản đồ và itinerary read model |

**Kết thúc M3 chưa có collaborative itinerary editing.** Tạo/sửa itinerary item, kéo-thả, notes/startTime qua Yjs và Liveblocks thuộc M4. UI M3 có thể đọc fixture itinerary trong test, nhưng không dùng dữ liệu giả làm kết quả sản phẩm thật.

Expense/Settlement thuộc M5; Publish/Explore/Clone thuộc M6–M8; release production thuộc M9; optimization thuộc M10. Archive, Notifications, global Search, Weather, Packing List, Budget, Trip Readiness tiếp tục nằm ngoài v1.

## 3. Những quyết định đã khóa phải giữ

1. Next.js App Router monolith, TypeScript, function-based service truy cập Prisma; không Repository layer.
2. PostgreSQL; test integration cũng dùng PostgreSQL. Migration được version-control, không dùng `db push` thay migration.
3. Google OAuth + email/password; JWT session; `User`, `Account`, `AuthToken`; không `Session`, không admin role/API.
4. Argon2id; baseline đã khóa trong docs 04/12. Resend gửi verification/reset qua `emailService`.
5. Protected API và server-rendered private content phải resolve User hiện tại; `ACTIVE` trước authorization. JWT không chứa quyền Trip làm nguồn quyết định.
6. `DELETED` giữ User row/historical FK, tombstone email, invalidate auth token và unlink/delete OAuth `Account`; `BANNED` giữ email lẫn OAuth identity. Password reset không revoke JWT đang có.
7. Trip có `destination` bắt buộc, currency mặc định `VND`, `planMode` mặc định `EDIT`. OWNER không leave, không transfer ownership.
8. Create Trip atomically tạo Trip + OWNER membership + encoded empty YjsDocument.
9. Invite là generic signed token có expiry, dùng được bởi nhiều user; không persistence/revoke từng link.
10. Place writes tuân role/planMode; Comment vẫn dùng được ở VIEW, chỉ creator xóa, không edit.
11. Một Yjs document/Trip; itinerary REST chỉ đọc. SQL itinerary là read model.
12. UI dùng English, Geist, Tailwind/shadcn/ui, Lucide, light/dark; Your Trips là landing sau login; Trip Overview là bento dashboard. UI hiện có là approved foundation; M0.2 validate, cleanup và normalize foundation này, không chờ hoặc thay thế bằng v0 export khác.

    Superseded 2026-10-17: authenticated landing = Explore (/discover), xem docs/13 §12.
13. Profile chỉ đọc identity + device-local theme + logout; không self-service account deletion/email change.

## 4. Điểm cần review trước khi implement

### 4.1 Disposition C01–C10 đã được phê duyệt

| ID | Disposition | Quyết định đã khóa | Ảnh hưởng triển khai |
|---|---|---|---|
| C01 | **APPROVED** | `DELETED` atomically tombstone email, invalidate auth tokens, unlink/delete OAuth `Account`, giữ User/historical FK. `BANNED` giữ email và OAuth identity. | M1 lifecycle transaction và integration tests. |
| C02 | **APPROVED WITH CHANGE** | Auth.js adapter compatibility là gate; `User.name` nullable. Không fabricate stored name từ email; presentation fallback không expose email quá mức. | Migration 001 và Profile/auth DTO. |
| C03 | **APPROVED** | Khóa register/verify/resend/forgot/reset contract trước handlers; Resend là delivery boundary. | M1 API/service contract. |
| C04 | **APPROVED** | Verified Google auto-link vào local User chưa verify phải xóa/vô hiệu password credential chưa verify và token verify/reset cũ; password về sau chỉ lập lại qua verified recovery/reset. | M1 Google callback transaction và security tests. |
| C05 | **APPROVED** | Chỉ dùng `/invites/accept?token=...`; preserve safe return URL qua auth và yêu cầu user nhấn Join trước membership POST. | M2 API/UI; không giữ `/join` flow thứ hai. |
| C06 | **APPROVED WITH CHANGE** | `Trip.startDate`, `Trip.endDate`, `Itinerary.date` là PostgreSQL `DATE` (`DateTime @db.Date` nếu Prisma cần); API dùng `YYYY-MM-DD`, không UTC-midnight timestamp. | M2/M3 schema, serializers và timezone tests; currency guard hoàn thiện tại M5. |
| C07 | **M3 BASELINE; SUPERSEDED AT M4 BY D-M4-03** | M3: Place còn được itinerary tham chiếu trả `409 PLACE_IN_USE`; FK `Place ← ItineraryItem` dùng `onDelete: Restrict`; DELETE không mutate Yjs. Từ M4, normal DELETE archive Place sau authoritative Yjs current-reference check, giữ tombstone cho stale references. | M3 relational guard không sửa lịch sử; M4 migration `004_place_archive` và tombstone contract trong docs 15–16. |
| C08 | **APPROVED** | Canonical Yjs schema/version/stable IDs; `dayIndex` từ 1, item `order` từ 0. M2 tạo encoded empty document; M3 chỉ read model/fixtures; production writes bắt đầu M4. | Shared plan types/tests M2–M4; không REST item write. |
| C09 | **APPROVED** | Trip list không N+1 member/avatar fetch và không expose private fields. Header/member screens dùng endpoint phù hợp; initials là presentation fallback. | M2 DTO/UI. |
| C10 | **APPROVED** | Create Trip không nhận `planMode`, luôn tạo `EDIT`; OWNER đổi sau create. Không thêm notes/photo/route controls trước milestone. | M2/M3 UI/API. |

Các disposition trên đã được duyệt và là contract bắt buộc. Không hạ chúng về trạng thái proposal hoặc mở lại alternative cũ khi implement.

### 4.2 Defaults đề xuất để reviewer xem cùng contract

| Mục | Đề xuất | Trade-off/giới hạn |
|---|---|---|
| Package manager | pnpm; pin version và một lockfile | Cần kiểm tra Node/CI compatibility ở M0 |
| Email key | trim + lowercase nhất quán khi register/login/OAuth/reset; không tự bỏ dấu chấm hoặc `+suffix` | Unique dựa trên canonical email; không tự đoán mọi email alias của provider |
| Password | 12–128 ký tự, không trim hoặc thay đổi password; không bắt quy tắc ký tự đặc biệt | Dễ giải thích; cần chống request quá lớn và benchmark hash |
| Token | random 32 bytes; hash SHA-256, type-bound, config TTL: verify 24h, reset 30m | Raw token chỉ nằm trong delivery/input boundary; không log, không trả từ production API |
| Resend | Cấp token mới, vô hiệu token cùng type còn hiệu lực; tối thiểu 60s giữa các lần gửi theo account | Link cũ hết hiệu lực; UI cần nói dùng email mới nhất. Không chỉ dựa client countdown |
| JWT TTL | Cấu hình tường minh, đề xuất 7 ngày; kiểm tra Auth.js rolling behavior thực tế | Password reset vẫn không revoke JWT theo quyết định đã khóa |
| Invite TTL | Cấu hình 7 ngày, purpose/audience riêng với auth token | Member bị remove vẫn có thể dùng invite cũ còn hạn để join lại; phù hợp generic non-revocable link hiện tại, phải ghi rõ |
| Date input | UI date picker → calendar date string `YYYY-MM-DD`; database `DATE`; không round-trip qua UTC timestamp | Không dùng `Date.toISOString()` để serialize ngày lịch; `ItineraryItem.startTime` thuộc M4 |
| List order | Trips updatedAt DESC + id DESC; members joinedAt ASC + userId ASC; comments createdAt ASC + id ASC | Contract hiện chưa chốt hết sort, cần ghi trước tests; chưa thêm pagination private API âm thầm |
| Empty PATCH/unknown fields | Reject empty PATCH và field ngoài allowlist; whitespace-only required string bị reject | Ngăn client gửi ownership/status và vô tình được server chấp nhận |
| Null optional fields | PATCH omission = giữ nguyên; explicit null = xóa optional value | Cần ghi rõ cho description/address/category; không cho null required fields |

Cần chốt giới hạn độ dài name/destination/description/comment, số ngày Trip và body size trong validation matrix trước handler tương ứng. Không lấy giới hạn ngẫu nhiên từ component UI.

**Abuse protection:** M1 phải hoàn chỉnh auth business rules; DB cooldown dựa `AuthToken.createdAt` cho resend/reset là đủ để phát triển local/test và edge/provider rate limiting không chặn M1. Trước public production release phải có abuse protection phù hợp. Không coi in-memory counter serverless là global limit và không thêm Redis/worker/queue chỉ để rate-limit auth. [Auth.js Credentials](https://authjs.dev/getting-started/providers/credentials)

### 4.3 Technical verification trước code phụ thuộc

- Pin bộ Node LTS / Next.js / React / Auth.js / Prisma / pnpm tương thích. Plan không tuyên bố đã thử version matrix hay tự đổi auth framework.
- Kiểm tra adapter method flow, field naming, verified Google profile và session strategy trên version được chọn. Stock adapter không tự bảo đảm lifecycle business rules. [Auth.js Prisma adapter](https://authjs.dev/getting-started/adapters/prisma)
- Chọn Prisma runtime/driver phù hợp PostgreSQL/Neon và Node runtime; kiểm tra generate/build cần config nào. Không mặc định phải mua Accelerate hay bổ sung dịch vụ.
- Kiểm tra Vercel runtime chạy Argon2id binary được; benchmark phải ghi environment/parameters/latency, không chỉ “hash pass local”.
- Trước M4 phải xác minh cách Liveblocks cung cấp authoritative snapshot, persistence callback và thu hồi active connection. Không thiết kế M3 dựa trên timer sống mãi sau khi HTTP response kết thúc.

## 5. Cấu trúc code dự kiến và ranh giới

Chỉ tạo file khi slice sử dụng; không scaffold toàn bộ M4–M10 trong M0.

```text
src/
  app/
    layout.tsx, globals.css, page.tsx
    (auth)/login/, register/, verify-email/, forgot-password/, reset-password/
    (private)/trips/, profile/, invites/accept/
    api/auth/[...nextauth]/route.ts
    api/v1/auth/{register,verify-email,resend-verification,forgot-password,reset-password}/
    api/v1/trips/...  và api/v1/invites/accept/
  auth.ts
  components/
    ui/, layout/, auth/, trips/, members/, places/, comments/, map/, plan/
  services/
    authService.ts, emailService.ts, tripService.ts, memberService.ts
    placeService.ts, commentService.ts, itineraryService.ts
  domain/
    auth/, permissions/, trip/, plan/
  schemas/
    auth.ts, trip.ts, member.ts, place.ts, comment.ts
  lib/
    env/, db.ts, http/, auth/, email/
  test/
    unit/, integration/, e2e/, fixtures/, helpers/
prisma/
  schema.prisma
  migrations/<timestamp>_user_auth/
  migrations/<timestamp>_trip_membership/
  migrations/<timestamp>_plan_foundation/
.github/workflows/ci.yml
```

`001/002/003` trong docs 12 là thứ tự logic; folder migration dùng convention của Prisma version được pin.

Route Handler đọc input/session, gọi service, serialize DTO/error. Service giữ authorization và business invariant; không tin `userId/role` do HTTP client gửi. Pure domain helpers không import Next.js, Prisma hoặc provider SDK.

Server Components có thể gọi service trực tiếp với trusted actor đã resolve, không bắt buộc fetch vòng về HTTP của chính app. Cùng một authorization rule bảo vệ cả HTTP lẫn server-rendered content. Không cache private DTO/permissions dùng chung giữa user.

## 6. M0 — Bootstrap và nền kiểm thử

### M0.1 — Inventory và dependency decision record

**Làm:** kiểm tra lại files, Git, Node và pnpm hiện có; chọn/pin versions sau kiểm tra official compatibility; giữ docs hiện có. Ghi package/version/runtime lựa chọn vào README. Nếu chưa Git, khởi tạo local repository khi bắt đầu implementation; remote/branch protection cần repository của người dùng.

**Deliverable:** package manifest, lockfile, runtime/package-manager pin; cấu hình `.gitignore` cho env, build, test artifacts; danh sách dependency gắn milestone.

**Gate:** cài từ manifest/lockfile trên clean checkout; không có hai lockfiles hoặc dependency “latest” trôi nổi trong CI.

### M0.2 — App scaffold và UI foundation

**Hiện trạng:** UI đang có trong repository được triển khai từ PNG 2x export từ Figma, đã được người dùng review/approve và là approved visual/UI foundation. Visual structure/components được giữ; mock data và unimplemented behavior chỉ là scaffolding cần cleanup. Discover không được tính là feature M0–M3.

**Làm:** audit, cleanup và normalize UI foundation hiện có, không redesign hoặc xây foundation song song. Giữ visual direction/layout/navbar/page structure đã duyệt; loại mock data khỏi production behavior; hợp nhất component/theme/routing/layout primitives; xóa duplicate design system; chuẩn hóa App Router, strict TypeScript, Tailwind/shadcn, Geist/Lucide và semantic tokens; sau đó nối feature thật theo milestone.

**Milestone cleanup:** M0 phải ẩn/remove navigation tới `/discover` và mọi feature chưa đến milestone khỏi production shell. Không xóa component trực quan hữu ích chỉ vì thuộc milestone sau nếu nó có thể nằm unused an toàn, nhưng không expose Discover như feature hoạt động trước milestone. Discover được giữ ẩn through M6 và chỉ expose tại M7 khi public list/detail dùng dữ liệu/permission thật.

**Deliverable:** UI hiện có được normalize thành một foundation duy nhất; root layout, global style, button/input/card/dialog foundations và layout responsive tối thiểu không phụ thuộc mock production data. Root redirect policy: authenticated → `/trips`, guest → `/login` cho M0–M3; Community landing chỉ mở theo milestone.

Superseded 2026-10-17: authenticated landing = Explore (/discover), xem docs/13 §12.

**Gate:** không còn hai component/theme/routing architecture song song; dev server và production build chạy; smoke browser render được shell; theme không gây hydration error; M0 navigation chỉ có feature đã triển khai. Không tạo fake logged-in dashboard để test bootstrap.

### M0.3 — Config, errors và server boundaries

**Làm:** tách env server/public; validate theo feature đang dùng; `.env.example` chỉ placeholders. Prisma CLI và Next.js phải đọc đúng env, không mặc định CLI đọc `.env.local`. Chốt explicit env loader/config theo version.

**Deliverable:** error taxonomy/serializer theo docs 03; validation error mapping; safe unexpected-error handling; server-only module boundary. Draft origin/CSRF policy cho cookie-authenticated custom mutations; Auth.js endpoints theo framework protection.

**Gate:** env invalid báo tên biến, không lộ giá trị; client bundle không import server secret; private feature không fallback thành public khi config thiếu. Build M0 không yêu cầu credentials cho M4/M9 hoặc database live chưa tồn tại.

### M0.4 — Test runners và CI

**Làm:** Vitest unit, Vitest PostgreSQL integration config, Playwright; scripts dự kiến `lint`, `typecheck`, `format:check`, `test:unit`, `test:integration`, `test:e2e`, `build`. Bật PostgreSQL migration/integration từ M1.

**Deliverable:** CI chạy cho cả `push` tới `main` và `pull_request` tới `main`: frozen install → lint/typecheck/unit → build; browser smoke khi fixture app sẵn sàng. PostgreSQL service dành riêng CI; không dùng production/Neon URL trong test reset. Feature branch/PR là tùy chọn cho thay đổi lớn hoặc rủi ro, không phải yêu cầu cho mọi thay đổi của dự án cá nhân.

**Gate:** các checks M0 chạy thật và pass; unit smoke kiểm tra behavior như env validation/error mapping, không kiểm tra file tồn tại hoặc phép cộng mẫu. Nếu remote CI chưa cấu hình, ghi “local pass; remote CI chưa chạy”.

### M0.5 — Local setup và bàn giao

README giải thích clean install, env setup, dev/build/test commands, separate development/test DB và migration workflow. Chưa deploy production.

**Exit M0:** reproducible install, strict typecheck/lint/unit/build pass, smoke shell pass, setup guide được kiểm tra. Có quyết định version matrix đủ để bắt đầu M1.

## 7. M1 — User/Auth và account lifecycle

### 7.1 Thứ tự công việc

| Task | Công việc cụ thể | Phụ thuộc và đầu ra |
|---|---|---|
| M1.1 | Áp dụng C01–C04 đã duyệt; khóa API/DTO/error/TTL/normalization; verify adapter schema | Docs 02–05/09 đã đồng bộ trước code liên quan |
| M1.2 | Migration User, Account, AuthToken; enums, defaults, indexes, FK | `User.email` canonical Unique; Account provider identity Unique; token hash Unique |
| M1.3 | Implement password/hash, random token/hash, user-state checks, transaction helpers | Unit + real PostgreSQL concurrency tests |
| M1.4 | Register/verify/resend/reset services + email boundary | User/token commit trước provider call; delivery failure có recovery path |
| M1.5 | Auth.js credentials login, session, logout + current User resolver | Không tạo login REST song song; JWT strategy rõ ràng |
| M1.6 | Google resolution/link adapter integration | Verified provider data, race-safe identity mapping, không resurrect old User |
| M1.7 | Custom handlers, auth pages, read-only Profile | UI dùng errors đã khóa, token không nằm trong toast/log |
| M1.8 | Operational soft-delete/ban runbook + transaction implementation | Không tạo admin/self-service delete API; test stale JWT |
| M1.9 | Integration/E2E + provider smoke | Kết luận từng gate, phân biệt automated và external evidence |

Migration 001 chưa có FK sang Trip/PublicPlan. Lifecycle unpublish hook chỉ thêm ở M6 cùng bảng thật; không tạo bảng tương lai chỉ để M1 pass.

### 7.2 Custom auth API contract — đã đồng bộ docs 03

Không dùng success `data` envelope; errors giữ `{ "error": { "code": "...", "message": "..." } }`.

| Endpoint | Request | Success | Error/behavior cần test |
|---|---|---|---|
| `POST /api/v1/auth/register` | `{name,email,password}` | `201 {message}` khi tạo và gửi verification thành công | Invalid input `400`; email đã chiếm `409 EMAIL_UNAVAILABLE` dùng chung ACTIVE/BANNED; delivery error không rollback User đã commit |
| `POST /api/v1/auth/verify-email` | `{token}` | `200 {message}` | `400 INVALID_AUTH_TOKEN` cho sai/hết hạn/used/wrong type; state check theo auth contract |
| `POST /api/v1/auth/resend-verification` | `{email}` | `202 {message}` generic | Chỉ cấp cho account phù hợp; không xác nhận email tồn tại; cooldown/server throttle |
| `POST /api/v1/auth/forgot-password` | `{email}` | `202 {message}` generic | Không leak existence/status; chỉ gửi cho ACTIVE email/password account; Google-only không tự có password bằng route này |
| `POST /api/v1/auth/reset-password` | `{token,password}` | `200 {message}` | Invalid token như verify; hash/user/token mutation atomic; JWT cũ không bị revoke |

Delivery failure: đăng ký mới trả `503 EMAIL_DELIVERY_FAILED` với hướng dẫn resend vì User có thể đã tạo. Forgot/resend không trả khác nhau theo việc email tồn tại; log failure đã redact và cho phép request lại theo cooldown. UI không lặp register vô hạn.

Auth.js quản lý `/api/auth/[...nextauth]`, credentials sign-in, Google callback, session và sign-out. Callback response/redirect tuân Auth.js, không ép mọi provider endpoint vào custom business JSON envelope.

Trước handlers, validation matrix phải khóa field length/body size, invalid JSON, unknown keys, duplicate concurrent registration, cooldown status/error, token của disabled User và behavior user chưa verified yêu cầu reset. Reset chỉ đổi password, không tự set emailVerified.

### 7.3 Transaction và concurrency

- Register: normalize email → hash password ngoài transaction → transaction tạo User + AuthToken → commit → gửi Resend. Unique DB constraint là hàng rào cho concurrent register; map expected conflict về domain error.
- Consume token: lookup hash/type → require unused/unexpired + current ACTIVE User → conditional consume + đổi User trong cùng transaction. Hai lần consume đồng thời chỉ một thành công; rollback token claim nếu update User thất bại.
- Resend/reset issuance: serialize theo User khi vô hiệu tokens cũ/cấp token mới; tránh hai request tạo hai token đều “mới nhất”. Raw token chỉ sống đủ để gửi email.
- Disable `DELETED`: atomically status + tombstone email + token invalidation + delete/unlink OAuth Account; giữ User/historical FK. `BANNED`: giữ email/Account và invalidate token. Authorization re-check diễn ra trong mutation boundary.
- Google: chỉ tin verified profile từ callback đã được framework xác minh; check provider identity và normalized email; serialize races bằng unique constraints/transaction/conditional writes. Nếu auto-link local User chưa verify, atomically xóa `passwordHash` chưa được verify và invalidate verification/reset token cũ.
- Session: bất kỳ request bằng JWT cũ vẫn resolve User DB. UI redirect không thay thế `403 ACCOUNT_DISABLED` cho protected business API.

Không áp dụng universal `User → Trip` pessimistic lock cho mọi mutation. Ưu tiên transaction + unique/FK/check constraints + authorization re-check + conditional writes; chỉ dùng locking/isolation mạnh cho race đã chứng minh như one-time token consume, concurrent register, token replacement và invite acceptance.

User disabled được giữ nguyên lịch sử; cùng email đăng ký lại phải tạo **User ID mới**, không có quyền vào Trip của User cũ. Việc đổi credentials/session sau soft delete không được khôi phục memberships cũ.

### 7.4 Auth UI

- Register: name/email/password; validation tại field; success → hướng dẫn check email/resend, chưa vào private app.
- Verify/reset: GET chỉ hiển thị flow; mutation qua POST rõ ràng để link scanner không consume token. Invalid/expired/used token có cách quay lại xin link mới.
- Login: credentials và Google CTA; EMAIL_NOT_VERIFIED → hướng dẫn verify; generic error cho disabled không lộ DELETED/BANNED.
- Forgot: thông báo trung tính; reset thành công → login. Password reset không hứa “đã logout mọi thiết bị”.
- Profile: identity lấy từ User hiện tại + theme/logout; không profile PATCH/delete hoặc đổi email.
- Return URL sau authentication chỉ nhận local allowlisted destination; giữ invite intent an toàn. Private layout và API đều enforce ACTIVE.

### 7.5 Tests và exit gate

**Unit:** email canonicalization, password policy, Argon2 hash/verify behavior, token hash/type/expiry, redirect allowlist, error mapping; clock được kiểm soát, không sleep chờ token hết hạn.

**PostgreSQL integration:** migration từ zero; required defaults/uniques; concurrent register; token consume một lần; token replacement race; reset rollback; disable race; DELETED email reuse tạo User ID mới; DELETED Google identity có thể tạo/link User mới; BANNED email/Google identity không reuse; verified Google auto-link vô hiệu password credential chưa verify và token cũ; Google thiếu verified email bị từ chối; không lộ hash/provider tokens trong DTO.

**E2E:** register → capture verification link trong test-only email fixture → confirm verify → login → Profile → logout; forgot/reset dùng link test → password mới login; JWT đang có không revoke sau reset, nhưng bị chặn sau disable. Test token/raw-email capture không có production endpoint hoặc log công khai.

**External smoke:** Google callback/link thật, Resend delivery thật, Argon2 trên runtime tương đương production. Automated tests mock provider boundary không được tính là smoke thật.

**Exit M1:** automated gates pass; C01–C04 đã giải quyết; recovery flow hoạt động; migrations repeatable. Nếu thiếu credentials/domain, ghi Google OAuth hoặc Resend real-delivery smoke là pending; điều này không chặn phần M2 độc lập trên local/test nhưng production readiness chưa hoàn tất.

## 8. M2 — Trip, Membership, Invitation

### 8.1 Migration và ownership

Migration 002 thêm `Trip`, `TripMember`, `YjsDocument` và enums `OWNER/MEMBER`, `VIEW/EDIT`. Không thêm Community lineage/Expense fields sớm.

- Trip name/destination/start/end/currency/planMode/createdBy/timestamps theo ERD; `destination` trimmed non-empty, mặc định VND/EDIT. `startDate`/`endDate` dùng PostgreSQL `DATE` và API `YYYY-MM-DD`.
- Unique membership `(tripId,userId)`, index userId phục vụ Your Trips; `YjsDocument.tripId` Unique.
- Trip → TripMember/YjsDocument cascade; user references giữ historical identity, không cascade hard-delete User.
- `docState` là `Y.encodeStateAsUpdate` của Y.Doc hợp lệ, không dùng empty Buffer thay encoding.
- Transaction tạo Trip + OWNER membership + doc, rollback toàn bộ nếu một bước lỗi. Invariant owner = createdBy không được giả định do FK tự bảo đảm.

### 8.2 Service và API

| Nhóm | Route trong scope | Implementation work |
|---|---|---|
| Trip list/create | `GET/POST /api/v1/trips` | Query membership; create transaction; destination và role DTO |
| Trip detail/update/delete | `GET/PATCH/DELETE /api/v1/trips/:tripId` | Non-member bị chặn; OWNER mutation; C06 validation; detail attribution null ở M2 |
| Plan mode | `PATCH /api/v1/trips/:tripId/plan-mode` | OWNER-only; chỉ VIEW/EDIT; không trộn metadata PATCH |
| Members | `GET /api/v1/trips/:tripId/members` | DTO allowlist; role/nickname và name theo contract |
| Invite issue | `POST /api/v1/trips/:tripId/invites` | OWNER; generic signed token, configured TTL, canonical app URL |
| Invite accept | `POST /api/v1/invites/accept` | ACTIVE actor; verified signature/purpose/expiry; existing Trip; unique membership |
| Remove/leave | `DELETE /api/v1/trips/:tripId/members/:userId`, `POST /api/v1/trips/:tripId/leave` | Owner protection; remove membership only; 204 no body |

Trước handlers, hoàn thiện DTO create/update đang chỉ ghi status trong docs 03. Đề xuất dùng cùng detail representation với role phù hợp; list giữ field `role`, detail giữ `currentUserRole` theo contract hiện tại, không tự đổi tên để “đồng nhất”.

Invite accept concurrency: một `201`, request trùng nhận `409 ALREADY_MEMBER`; cùng token vẫn dùng được bởi user khác trong TTL. Không đánh dấu generic invite “used” như AuthToken.

Authorization cần đặt cạnh write transaction. Phải test removal/disable/mode-change races; re-check actor/membership/mode trong mutation boundary và dựa unique/FK/check constraint hoặc conditional write phù hợp. Không áp dụng universal `User → Trip` lock order nếu chưa có race cụ thể chứng minh cần stronger locking/isolation.

### 8.3 UI theo dữ liệu đang có

- `/trips`: loading/empty/error/list; CTA Create; Trip card name/destination/date/role. Chỉ thêm avatar khi C09 DTO đủ.
- `/trips/new`: dedicated page với name/destination/dates, optional description, currency. `planMode` không là input create; success vào Trip Overview.
- `/trips/[tripId]`: header, metadata, member summary và OWNER settings; xác nhận delete. Map/places lên ở M3, expense card lên ở M5; không dựng số liệu giả.
- `/trips/[tripId]/members`: list, copy invite link cho OWNER, remove dialog, MEMBER leave, OWNER không thấy Leave. Không thêm email invite delivery service hoặc revoke link.
- `/invites/accept?token=...`: giữ intent qua auth, explicit Join, handle expired/invalid/already-member/deleted Trip; success vào Trip. Chưa có endpoint anonymous preview Trip riêng tư.
- Nav chỉ mở feature có thật tại milestone. Discover/Expenses xuất hiện ở milestone riêng; không tạo trang “Coming soon” bắt buộc cho production.

### 8.4 Tests và exit gate

- Create Trip atomically tạo Trip + OWNER TripMember + valid encoded YjsDocument; failure injection ở membership/doc không để orphan Trip.
- Required destination; whitespace/null invalid; list/detail trả đúng; PATCH omitted optional không xóa dữ liệu. Calendar dates accept/return `YYYY-MM-DD`, không timezone shift, invalid range bị từ chối.
- Non-member không đọc Trip; MEMBER không mutate metadata/mode/delete/invite/remove.
- OWNER không tự remove/leave; không tạo OWNER thứ hai qua invite payload.
- Invite wrong signature/purpose/expiry, Trip đã delete, duplicate/concurrent join; same-user duplicate trả `ALREADY_MEMBER`; hai user dùng cùng generic token thành công.
- Remove/leave: request sau bị 403 dù JWT cũ còn hạn; User row giữ nguyên. Historical Place/Comment regression bổ sung khi M3 có tables.
- Trip delete cascade membership/doc; mở rộng test child graph tại M3 và lifecycle publication tại M6.
- E2E hai browser contexts: OWNER tạo Trip → copy invite → MEMBER join → OWNER đổi mode/remove → MEMBER request mới bị chặn.

**Exit M2:** create/join/manage hoạt động với DB thật, ownership/permission/atomic tests pass; C05/C06/C08/C09/C10 liên quan đã khóa. Không có Liveblocks room authorization thật được tuyên bố hoàn tất ở đây.

## 9. M3 — Place, Comment, itinerary read model, Map

### 9.1 Migration 003

Thêm `Place`, `Comment`, `Itinerary`, `ItineraryItem` theo ERD và áp dụng disposition C07/C08 đã duyệt.

- Place → Trip FK; addedBy → User; Comment → Place, userId → User.
- Trip → Place/Itinerary cascade; Place → Comment cascade; Itinerary → ItineraryItem cascade.
- `ItineraryItem.placeId` dùng `onDelete: Restrict`. Place đang được itinerary tham chiếu không bị xóa; service trả `409 PLACE_IN_USE` và không mutate Yjs.
- Unique Itinerary `(tripId,dayIndex)` và `(tripId,date)`; index `Place(tripId)`, `ItineraryItem(itineraryId,order)`; bổ sung read indexes nếu query cần.
- FK đơn không chứng minh item/place thuộc cùng Trip. Validator/service và materializer sau này phải enforce cross-trip reference; kiểm tra fixtures cũng theo invariant này.
- Quy định `latitude` finite [-90,90], `longitude` finite [-180,180], `rating` integer 1..5; nếu thêm SQL CHECK ngoài ERD thì ghi rõ vào contract/migration review.

### 9.2 API và service work

| Service | Functions | Rules bắt buộc |
|---|---|---|
| placeService | list/get/create/update/delete | ACTIVE + membership; OWNER always write, MEMBER chỉ EDIT; addedBy từ actor |
| commentService | list/create/delete | Membership trước ownership; VIEW vẫn comment; delete creator-only; không PATCH |
| itineraryService | getMaterializedItinerary, date validation | GET read model; sorted days/items; không item mutation HTTP |

Nested routes phải verify đầy đủ Trip → Place → Comment: một commentId hợp lệ không đủ nếu placeId/tripId trên URL sai. Không expose resource từ Trip khác trước khi authorization.

Docs 03 hiện thiếu full Place response/PATCH body và create Comment response. Trước implement, khóa DTO gồm đúng public-to-member fields, optional/null semantics, errors `PLACE_NOT_FOUND`/`COMMENT_NOT_FOUND`, author projection theo C09. Không serialize toàn bộ Prisma User hoặc OAuth records.

### 9.3 Map và Place UI

Plan layout desktop map + list, mobile list/map responsive; map là client component, import phù hợp để SSR không đụng `window`. Marker click chọn Place và mở drawer; selected list item cập nhật marker; fit bounds; empty/single/multiple Place states.

**Đề xuất chọn vị trí:** click bản đồ để lấy lat/lng hoặc nhập tọa độ; nhập tên/address bằng tay. `Trip.destination` là text nên chưa đủ tự tìm tọa độ. Không tự thêm geocoder, autocomplete hoặc weather provider. Trip chưa có Place dùng viewport mặc định được ghi rõ, không giả định đã tìm đúng destination.

Drawer gồm Place fields và Comments; permission thay đổi phải revalidate, nếu server trả forbidden thì refetch state và bỏ edit controls. Comment composer hoạt động ở VIEW; không dùng Comment thay itinerary notes.

Map hiển thị attribution OpenStreetMap, không bulk-download/prefetch tiles cho offline. Tile URL configurable; browser tests intercept tile requests để không phụ thuộc provider. OSM data và dịch vụ tile là hai phần khác nhau; không coi public tile endpoint là dịch vụ có SLA miễn phí không giới hạn. [OSMF tile policy](https://operations.osmfoundation.org/policies/tiles/)

Không vẽ đường rồi gọi đó là routing theo đường bộ. Khi chưa có itinerary/optimization, hiển thị markers; không render fake optimized route, thumbnail hoặc place photo chưa có contract.

### 9.4 Chuẩn bị M4 mà không tạo write path thứ hai

- `domain/plan` định nghĩa canonical normalized types theo C08: schema version, day/item identity, dates, optional notes/startTime và order.
- Helper encode/decode dùng cùng schema từ M2. Unit test Yjs round-trip giữ IDs/order/time; unique item identity độc lập Place identity để cùng Place có thể được dùng nhiều lần.
- M3 `GET itinerary` đọc SQL; production chưa có scheduled items thì trả empty days theo contract đã duyệt. Date-range tabs có thể là view-only derivation, không giả làm persisted Itinerary IDs.
- Test fixtures có thể xây canonical Yjs + matching SQL projection bằng test-only helper. Fixtures không chứng minh production materialization, collaborative editing hoặc persistence đã chạy.
- Không ship add-to-day/reorder/cross-day/edit-itinerary-time handlers hoặc REST tạm thời. UI chỉ mở các thao tác này khi M4 hoàn chỉnh.
- M3 chỉ implement relational `PLACE_IN_USE` guard và ghi rõ boundary. D-M4-03 đã duyệt replacement từ M4: authoritative Yjs current-reference check trước archive `Place.archivedAt`, không dùng SQL read model stale làm kiểm tra duy nhất; old hard-delete lifetime invariant không còn hiệu lực. Migration 003 vẫn bất biến.

### 9.5 Tests và exit gate

**Unit:** coordinate/rating validation; dayIndex/order/date invariants; canonical empty/populated Yjs encode/decode; optional/null PATCH; permission truth table.

Calendar-date tests phải chứng minh `Itinerary.date` dùng `YYYY-MM-DD`, không đổi ngày theo browser/server timezone và luôn nằm trong `Trip.startDate...Trip.endDate`.

**Integration:** real nested resource queries; non-member/disabled rejection; OWNER VIEW write allowed; MEMBER VIEW Place write blocked nhưng Comment create/delete-own allowed; owner cannot delete other's Comment; remove/leave giữ historical Place/Comment authors; xóa Trip transaction xóa itinerary read model trước rồi cascade graph còn lại; referenced Place trả `409 PLACE_IN_USE`; FK Restrict chặn accidental delete; DELETE Place không mutate Yjs; deterministic itinerary DTO với fixtures; không tồn tại REST ItineraryItem write handler.

**E2E:** OWNER tạo Place bằng bản đồ/input → MEMBER thấy list/marker → MEMBER comment ở VIEW → OWNER không xóa comment đó → creator xóa → mode EDIT cho Place writes; stale permission error xử lý đúng. Map tile failure không làm mất danh sách/Place form. Chạy desktop và ít nhất một mobile viewport, keyboard/focus cho drawer/dialog.

**Exit M3:** Place/Comment/Map usable, SQL read DTO đúng, migrations 001–003 chạy từ zero và nâng từ M2, critical tests pass. Báo rõ “realtime editing, materialization production và route optimization chưa thuộc phần hoàn tất”.

## 10. Slice order và bằng chứng nghiệm thu

Tên dưới đây là đề xuất chia thay đổi sau khi implementation được yêu cầu. Dự án cá nhân không bắt buộc feature branch/PR cho công việc thường ngày; PR vẫn hữu ích nhưng là tùy chọn cho thay đổi lớn hoặc rủi ro.

| Slice | Nội dung | Evidence tối thiểu |
|---|---|---|
| P00 | Verify approved contract synchronization | C01–C10 compliance, API/DTO/validation matrices |
| P01 | M0 runtime/tooling/env/test skeleton | Clean install + lint/typecheck/unit/build |
| P02 | M0 approved UI foundation audit + cleanup | Một component/theme/routing system; mock/dead navigation removed; browser smoke |
| P03 | M1 auth schema/adapter mapping | Migrate clean DB + constraints tests |
| P04 | M1 credentials/token/email services | One-time/race/rollback tests, delivery failure recovery |
| P05 | M1 Auth.js sessions/Google/lifecycle | Linking/status/JWT isolation tests + provider smoke status |
| P06 | M1 handlers/forms/Profile | Auth E2E; no sensitive DTO/logs |
| P07 | M2 schema + Trip service/API/UI | Atomic creation, ownership matrix, destination tests |
| P08 | M2 invitation/member management | Two-user E2E + invalid/expired/concurrent invite |
| P09 | M3 plan schema + canonical types | FK/cascade, same-Trip validation, Yjs round-trip |
| P10 | M3 Place/Comment/read-model handlers | Resource/permission/API integration suite |
| P11 | M3 Map/Plan drawer + milestone regression | Browser flows, responsive/focus, migrations 001–003 |

P00 đã khóa disposition C01–C10; validation/DTO detail còn thiếu phải hoàn tất trước slice phụ thuộc. Không cần đợi M3 DTO work để bắt đầu M0 sau khi người dùng cho phép.

Mỗi slice báo: thay đổi và lý do, checks thực sự đã chạy, provider smoke pending, risks còn lại. Mỗi milestone phải giữ checks trước đó pass; không đánh dấu hoàn tất chỉ vì code compile hoặc mock flow chạy.

## 11. Test environments, CI và dữ liệu mẫu

- Development và test dùng DB riêng. CI dùng PostgreSQL service; local có thể dùng PostgreSQL local/container hoặc dedicated Neon test DB. Đây là test tooling, không phải production Docker orchestration.
- Reset helper kiểm tra explicit test mode và database đích; fail nếu test URL trùng development/production hoặc không được cấu hình rõ. Test parallel phải có schema/database isolation hoặc chạy tuần tự.
- Fixture users: ACTIVE verified OWNER/MEMBER, outsider, unverified, DELETED, BANNED, Google-only và email/password+Google linked. Dùng synthetic data, không real provider secrets.
- API tests đi qua actual Route Handlers/auth cookie khi kiểm chứng authentication. Mock service-return không chứng minh permission hay transaction.
- Email automation thay boundary bằng test transport; capture raw link chỉ trong test environment. Google business tests dùng verified/unverified provider fixture; Google real callback smoke có evidence riêng.
- E2E login dùng app login flow và DB fixture; không deploy `/test-login` bypass hoặc hardcoded trusted header.
- CI từ M1 trên cả `push` và `pull_request` tới `main`: frozen install → generate/migrate dedicated PostgreSQL → lint/typecheck/unit/integration → build → Playwright. App E2E dùng cùng test DB đã migrate.
- Không chạy production migration, gửi email người khác hoặc cấu hình cloud accounts trong giai đoạn tạo plan này.

## 12. Phần cần người dùng tham gia khi implementation bắt đầu

| Khi nào | Cần người dùng | Agent thực hiện được |
|---|---|---|
| Trước code | Review plan, quyết định C01–C10 và yêu cầu bắt đầu | Sửa plan/contracts theo feedback |
| M0 | Remote GitHub nếu muốn CI chạy online; quyền cài dependency nếu môi trường yêu cầu | Local scaffolding/tooling/CI config và setup guide |
| M0.2 | Nghiệm thu visual direction của UI đã triển khai (đã hoàn tất) | Audit/normalize foundation hiện có và cleanup navigation/mock data production |
| M1 DB | Development/test PostgreSQL URL nếu không có DB local | Schema/migrations/tests; không tự dùng production DB làm test |
| M1 Google | OAuth project, credentials, allowed callback cho môi trường tương ứng | Integration, hướng dẫn config, kiểm tra callback flow |
| M1 Resend | API key + verified sender/domain, tài khoản nhận smoke test | Email templates/services, mock tests, delivery smoke khi được phép |
| M1/M2 UI | Nghiệm thu login, Trip/member flow trên trình duyệt | Tự chạy browser tests và sửa lỗi |
| M3 | Nghiệm thu cách chọn tọa độ/map và layout | Place/Comment/Map implementation/tests |

Secret nhập trực tiếp vào env hoặc provider settings, không đưa vào file plan hay chat review. Liveblocks secret chưa cần cho M0–M3; Sentry/production domain/deploy không chặn bootstrap. Thiếu external credential chỉ chặn verification/tích hợp tương ứng, phải ghi rõ trạng thái.

## 13. Checklist gửi ChatGPT web review

Gửi file này cùng docs 02, 03, 04, 05, 07, 09, 12, 13 và handoff; thêm 01/10/11 để reviewer kiểm tra scope/deployment/community boundaries. Reviewer chỉ có file 14 thì không nên kết luận đã kiểm tra toàn bộ consistency với tài liệu nguồn.

Prompt gợi ý:

> Hãy review plan M0–M3 của TripShare, chưa viết code. C01–C10 đã được duyệt: kiểm tra implementation plan có tuân disposition hay không, không mở lại alternative cũ. Phân loại findings thành blocker, cần điều chỉnh hoặc có thể hoãn; dẫn section/doc, failure scenario, sửa tối thiểu và acceptance test. Kiểm tra approved-UI cleanup boundary, Google identity sau soft delete, auto-link account chưa verify, adapter mapping, token concurrency, invitation semantics, calendar dates, Place deletion/Yjs consistency và boundary M3/M4. Không tự thêm admin, Redis, queue, upload hoặc feature ngoài scope. Kết luận riêng: M0 đã đủ bắt đầu chưa; M1/M2/M3 còn technical blocker gì.

**Review output mong đợi:**

1. Findings có severity, evidence, tác động và sửa đề xuất.
2. Audit C01–C10: compliant / contradiction found; không đổi disposition nếu chưa được người dùng duyệt lại.
3. API/DTO/validation matrix còn thiếu, không nhân đôi endpoints.
4. Điều chỉnh dependency/PR order nếu có.
5. Bộ test thực sự chứng minh token/permission/transaction/Yjs boundary.
6. Danh sách câu hỏi sản phẩm còn lại kèm phương án đề xuất và ưu/nhược điểm.

## 14. Điều kiện bắt đầu implement

- Người dùng đã review feedback và yêu cầu bắt đầu implementation.
- Contract nguồn đã được sửa theo C01–C10; phần technical verification còn lại được đánh dấu theo milestone.
- Version/adapter/runtime compatibility check được lên task cụ thể, không coi là đã pass.
- Bắt đầu M0; kết thúc mỗi milestone có báo cáo bằng chứng. Không tự chuyển phạm vi sang M4–M10 khi chỉ được yêu cầu implement M0–M3.

**Remaining milestone gates (không phải product decision chưa chốt):**

- M0 đã hoàn tất, bao gồm cleanup/normalization UI foundation hiện có; không có v0 export pending.
- Trước M1 handlers: pass Node/Next/Auth.js/Prisma adapter compatibility và khóa validation matrix cụ thể; M0 exit gate phải pass.
- Trước M2: M1 automated auth/data gates phải pass. Google/Resend external smoke có thể pending nếu thiếu credentials/domain và không chặn local/test M2.
- Trước M3 handlers: M2 exit gate phải pass và docs 03 phải khóa full Place response/PATCH body, Comment create response cùng author projection. C07/C08 không còn là decision blocker.

**Trạng thái hiện tại: M0–M3 đã hoàn tất locally/automated ngày 2026-09-28. UI hiện có là approved visual/UI foundation; Plan đã nối Place/Comment/itinerary read model thật và Leaflet map. Google/Resend external smoke còn pending. M4 chưa bắt đầu.**
