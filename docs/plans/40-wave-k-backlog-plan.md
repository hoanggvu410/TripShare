# Đợt K — Kiểm chứng, sửa nhỏ, bình chọn địa điểm, thông báo trong ứng dụng, lịch trình offline

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- User yêu cầu ngày 2026-12-13: "ghi ra các list việc, tính năng cần làm rồi lập plan chi tiết thực hiện". Plan này gom mọi việc còn mở (backlog trong STATUS, §7 của các plan 30–39, các tính năng gợi ý sau đêm 2026-12-13), xếp thành 5 giai đoạn.
- **K0 Kiểm chứng** (không code): GitHub Actions, smoke production có đăng nhập (en + vi), verifier V1 cho các tính năng đêm 2026-12-13, thử quét hóa đơn thật.
- **K1 Sửa nhỏ, không migration**: tab "Check your email" tự biết đã xác minh, soft 404 của plan công khai, tên cho bản đồ (a11y), tiền rút gọn tiếng Việt, câu hỏi gợi ý của trợ lý theo ngôn ngữ, vé "Somewhere new" bị xuống dòng ở 390 px, độ tương phản (plan 38 §7).
- **K2 Bình chọn địa điểm** (migration `PlaceVote`): thành viên bấm "thích" một địa điểm đã lưu; danh sách sắp được theo số phiếu. `PlaceDto` **không đổi**: phiếu đi qua một API riêng, nên không đụng màn hình plan realtime.
- **K3 Thông báo trong ứng dụng** (migration `Notification`): chuông trên navbar với số chưa đọc; 6 loại sự kiện. Không email, không web push ở bản đầu.
- **K4 Lịch trình offline** (không migration): web app cài được (manifest) + "Lưu để xem offline" cho từng chuyến, đọc được khi mất mạng; xóa khi đăng xuất.
- **K5 Nợ kỹ thuật**: hai test hay chập chờn, cảnh báo build, hai `import()` ngược chiều, chuyển cấu hình NextAuth vào `identity`.
- User đã chốt **K-D1 → K-D8** theo khuyến nghị ngày 2026-12-13 (mục 2).
- Thứ tự: K0 → K1 → K2 → K3 → K4; K5 chen vào lúc rảnh. K2 và K3 cần migration: user chạy `migrate deploy` trên production **trước** push tương ứng.
- Ước lượng (ước tính): K0 0,5 ngày · K1 1,5 ngày · K2 1,5 ngày · K3 3 ngày · K4 2 ngày · K5 2 ngày. Tổng khoảng **10,5 ngày** làm tuần tự.
- Trạng thái: **FROZEN 2026-12-13: user duyệt cả K-D1…K-D8 theo khuyến nghị.** K0.4 + K1 live (`b1995d1`..`811339b`); K2 live (`c6df68f`, 2026-12-13); K3 live (`64eea1c`, sửa E2E `d9698d6`, 2026-12-15); K4 xong trên `wave-k/k4` (`3859020`, `2f7b2ae`), **chưa push**: integration và E2E của K4 chưa chạy (Docker tắt). Tiếp theo: push K4 (không migration), K0.2, K5. `main` @ `cd16606` khi lập plan.

- Task family: WK. Owner: Orchestrator. Nhãn: **[Đã xác minh trong repo]** (`main` @ `cd16606`), **[Đã xác minh trong docs]**, **[Khuyến nghị]**, **[Cần duyệt]**.

## 1. Danh sách việc

### 1.1 Kiểm chứng còn nợ (K0)

| # | Việc | Ai làm | Vì sao |
| --- | --- | --- | --- |
| K0.1 | Xem GitHub Actions của các push `b99d4ae`…`cd16606` | User (máy không có `gh`) | Vercel chỉ gán domain khi CI xanh; chưa ai thấy kết quả |
| K0.2 | Smoke production có đăng nhập, en + vi: xóa tài khoản (trên tài khoản tạm), .ics, Copy as text, Export CSV, Copy summary, checklist, VietQR, QR mời | Orchestrator (Playwright, tài khoản test, trip tạm rồi xóa) | STATUS "Right now" 2 và 4 |
| K0.3 | Quét một hóa đơn thật | User, hoặc Orchestrator nếu user đồng ý gọi AI thật | Test chỉ stub provider |
| K0.4 | Verifier V1 độc lập cho các commit `284011d..cd16606` | Subagent `verifier` | Waves I–J và đêm 2026-12-13 đều bỏ V1 |
| K0.5 | Thử trên điện thoại thật: QR, VietQR bằng app ngân hàng, camera quét hóa đơn | User | Chưa ai thử |

### 1.2 Sửa nhỏ, không migration (K1)

| # | Việc | Nguồn |
| --- | --- | --- |
| K1.1 | Tab "Check your email" tự chuyển sang "Email verified. Sign in to continue." khi xác minh xong | plan 30 §7 (user báo 2026-10-29) |
| K1.2 | Plan công khai bị gỡ hoặc không tồn tại trả HTTP 404 thật (đang 200) | plan 36 §7 |
| K1.3 | Bản đồ Leaflet có tên cho trình đọc màn hình | plan 39 §7 |
| K1.4 | Tiền rút gọn tiếng Việt hiện "Tr" | plan 39 §7 |
| K1.5 | Câu hỏi gợi ý của trợ lý luôn là tiếng Việt, kể cả khi giao diện là tiếng Anh | plan 39 §7 |
| K1.6 | Chữ trên vé "Somewhere new" xuống dòng ở 390 px | backlog STATUS |
| K1.7 | Độ tương phản: chip, avatar, nút mở trợ lý, "Go to your trips" 2,4:1 | plan 38 §7 |

### 1.3 Tính năng mới

| # | Tính năng | Migration | Ghi chú |
| --- | --- | --- | --- |
| K2 | Bình chọn địa điểm | `PlaceVote` | Đã hoãn đêm 2026-12-13 vì sợ đụng `PlaceDto`; mục 4.2 tránh việc đó |
| K3 | Thông báo trong ứng dụng | `Notification` | Chưa có hệ thống thông báo nào; email hiện chỉ cho xác minh/đặt lại mật khẩu (Resend) |
| K4 | Lịch trình offline + cài như app | không | Chưa có manifest hay service worker (chỉ có `src/app/icon.svg`) |

### 1.4 Nợ kỹ thuật (K5)

| # | Việc | Nguồn |
| --- | --- | --- |
| K5.1 | `date-change.integration` phụ thuộc Liveblocks thật, chập chờn trên CI | backlog STATUS |
| K5.2 | `realtime-auth` "fast path" khẳng định thời gian, chập chờn khi chạy cả suite | LOG 2026-12-13 |
| K5.3 | Cảnh báo build "Dynamic filesystem access" từ `shared/storage/photo-storage.ts` | backlog STATUS |
| K5.4 | Thay 2 `import()` ngược lên `planning` bằng callback do `src/app` truyền vào | AGENTS.md "Known exceptions" |
| K5.5 | Chuyển cấu hình NextAuth `src/auth.ts` vào module `identity` | AGENTS.md |
| K5.6 | `public/landing/CREDITS.md` còn đường dẫn cũ | backlog STATUS |

### 1.5 Ngoài plan này (vẫn ở backlog)

Photon tự host · LocationIQ cho `searchPlaces` · tên địa điểm nước ngoài (quyết định mở trong STATUS) · "Nhà thờ đá Sa Pa" TOO_FAR · trợ lý gọi tool / lưu lịch sử · ảnh: bật công khai từng ảnh, thành viên tải ảnh, báo cáo, thumbnail · dịch email và kết quả AI · rủi ro đã chấp nhận của Wave H (plan 37 §7) · danh sách ngân hàng VietQR tĩnh · email thông báo và web push (K-D6).

### 1.6 Việc của user (không phải code)

- Đổi mật khẩu hai tài khoản test (STATUS "User-owned actions").
- Xóa các thư mục còn sót mà Orchestrator bị chặn xóa (danh sách trong STATUS).
- Chạy migration production cho K2 và K3, theo lệnh Orchestrator ghi vào STATUS.

## 2. Quyết định [User đã chốt 2026-12-13: cả 8 theo khuyến nghị]

| # | Câu hỏi | Khuyến nghị | Lý do |
| --- | --- | --- | --- |
| K-D1 | Soft 404 (K1.2): bỏ `loading.tsx` của trang plan công khai, kiểm trong `proxy`, hay để nguyên? | **Bỏ `loading.tsx`** | Trang là ISR từ CDN (Wave G): khung loading chỉ hiện ở lần MISS đầu tiên. Kiểm trong `proxy` thì mỗi request phải hỏi DB |
| K-D2 | Tiền rút gọn tiếng Việt (K1.4) | **"1,2 triệu", "850 nghìn", "3,5 tỷ"** (viết đủ chữ) | "Tr" là kết quả mặc định của `Intl` cho `vi`; người Việt không viết "Tr" |
| K-D3 | Bình chọn (K2): chỉ "thích" (1 phiếu/người/địa điểm) hay thích/không thích? | **Chỉ thích** | Không ai muốn thấy địa điểm mình đề xuất bị "dislike"; `Comment.rating` đã cho chấm điểm |
| K-D4 | Phiếu có cập nhật realtime cho người khác không? | **Không ở bản đầu**: tải lại khi mở trang, khi quay lại tab, hoặc sau phiếu của chính mình | Realtime phải sửa phòng Liveblocks và màn hình plan, đúng phần ta muốn tránh |
| K-D5 | Thông báo (K3) gồm loại nào? | **6 loại ở mục 4.3** | Đều là việc liên quan trực tiếp tới người nhận; không thông báo khi người khác sửa lịch trình (quá nhiều) |
| K-D6 | Thông báo có gửi email hoặc web push không? | **Không ở bản đầu** | Resend gói miễn phí giới hạn số email mỗi ngày; web push cần khóa VAPID, service worker và quyền trình duyệt |
| K-D7 | Thông báo được lấy khi nào? | **Khi tải trang, khi mở chuông, khi quay lại tab**; không hỏi định kỳ | Mỗi lần hỏi là một Edge/Function request trên Vercel Hobby |
| K-D8 | Offline (K4): người dùng bấm "Lưu để xem offline" từng chuyến, hay service worker tự cache mọi trang đã mở? | **Bấm lưu từng chuyến**; xóa hết khi đăng xuất | Cache tự động giữ trang có dữ liệu riêng trên máy dùng chung và dễ hiện dữ liệu cũ |

## 3. Hiện trạng [Đã xác minh trong repo, `main` @ `cd16606`]

- 21 model Prisma, mới nhất `TripChecklistItem`. Không có model thông báo hay phiếu bầu.
- `Place` (`planning`) có `Comment` kèm `rating?`. `PlaceDto` nằm ở `planning/domain/dto.ts` và được dùng trong khoảng 15 file: map tổng quan, workspace plan realtime, trợ lý AI…
- Service địa điểm: `planning/server/place-service.ts` (`listPlaces`, `getPlace`, `createPlace`, `updatePlace`, `deletePlace`).
- Email: `identity/server/email-service.ts` dùng Resend; chỉ có loại `email-verification` và `password-reset`. Dev/test ghi email ra `.tripshare/`.
- Không có `vercel.json` (không cron). Không có manifest hay service worker. Next có hướng dẫn PWA tại `node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md`.
- Trang plan công khai `src/app/[lang]/plans/[publicPlanId]/` có `loading.tsx` và `not-found.tsx`.
- Tiền rút gọn: `community/ui/spend-label.tsx` và `community/ui/draft/plan-draft-options.ts` dùng `notation: "compact"`.
- Bản đồ: `planning/ui/place-map.tsx` (react-leaflet `MapContainer`), cùng `trip-overview-map.tsx` trong `_components/overview`.
- Thứ hạng module: `collaboration` < `identity` < `trips` < `expenses`, `planning` < `community`. Nên kho thông báo phải nằm ở `identity` (dưới mọi nơi phát ra sự kiện).

## 4. Thiết kế

### 4.1 K1 Sửa nhỏ

- **K1.1 Tab chờ xác minh.** Trang `/verify-email` (sau khi xác minh thành công) phát `BroadcastChannel("tripshare-auth")` với `{type: "email-verified"}` và ghi một khóa `localStorage` để kích sự kiện `storage` (cho trình duyệt không có BroadcastChannel). Trang "Check your email" lắng nghe cả hai và đổi sang "Email verified. Sign in to continue." kèm nút Sign in. Xác minh trên máy khác thì thêm nút "I've verified, sign in". **Không** thêm API hỏi trạng thái theo email, vì API đó cho người lạ biết email nào đã đăng ký. File: các trang `src/app/[lang]/(auth)/…` + messages của `identity`. Test: component test cho hai kênh.
- **K1.2 404 thật** (nếu K-D1 = bỏ `loading.tsx`): xóa `src/app/[lang]/plans/[publicPlanId]/loading.tsx`. Đo trên production: id sai → 404; plan bị gỡ → 404 sau revalidate; plan đang công khai vẫn HIT từ CDN. Sửa test/E2E nào đang dựa vào khung loading.
- **K1.3** `MapContainer` nhận `aria-label` theo ngôn ngữ ("Map of saved places" / "Bản đồ các địa điểm đã lưu") và nằm trong `role="region"`. Áp dụng cho cả hai bản đồ.
- **K1.4** Hàm `formatCompactMoney(amount, currency, lang)` trong `src/shared/money/`: `vi` dùng bảng đơn vị nghìn/triệu/tỷ, `en` giữ `Intl`. Thay ở hai chỗ dùng `notation: "compact"` cho tiền (không đổi `compactCount` của lượt thích). Unit test cho các biên (999, 1 000, 999 999, 1 000 000, làm tròn 1 chữ số).
- **K1.5** Câu hỏi gợi ý lấy từ messages theo `lang` (en/vi) thay vì chuỗi cứng.
- **K1.6 / K1.7** Sửa CSS, đo bằng trình duyệt ở 390 px và đo tỉ lệ tương phản (≥ 4,5:1 cho chữ thường) trước khi báo xong (memory "verify visual alignment").
- Cổng: typecheck, lint, format, unit, build; E2E `public-plan` nếu K1.2 làm.

### 4.2 K2 Bình chọn địa điểm

- **Schema** (`prisma/schema.prisma`, migration `2026121x000000_place_vote`):
  `PlaceVote { placeId, userId, createdAt; @@id([placeId, userId]); @@index([userId]) }`. FK `placeId` → `Place` onDelete Cascade; `userId` → `User` onDelete Restrict.
- **Domain** `planning/domain/place-vote.ts`: `PlaceVotesDto = Record<placeId, { count: number; mine: boolean; voterIds: string[] }>`, mã lỗi.
- **Service** `planning/server/place-vote-service.ts`: `listPlaceVotes(userId, tripId)` chỉ đếm phiếu của thành viên ACTIVE (người đã rời thì phiếu tự không còn tính, giống người được giao việc trong checklist); `votePlace` (upsert, idempotent), `unvotePlace`. Đều kiểm quyền bằng `getTripForUser`. Địa điểm đã lưu trữ (`archivedAt`) không cho bầu.
- **Route**: `GET /api/v1/trips/[tripId]/places/votes`; `PUT` và `DELETE /api/v1/trips/[tripId]/places/[placeId]/vote`. Rate limit theo user như các route ghi khác.
- **Xóa tài khoản**: `account-deletion-service` xóa `PlaceVote` của user (User được giữ ở trạng thái DELETED nên Cascade không chạy). Thêm vào test `account-deletion.integration`.
- **UI** `planning/ui/place-vote-button.tsx`: nút trái tim + số phiếu + avatar người bầu (tooltip) trên thẻ địa điểm trong `plan-place-workspace.tsx`; sắp xếp "Most liked" / "Nhiều lượt thích nhất" trong `saved-place-picker.tsx`. Dữ liệu tải riêng bằng hook `usePlaceVotes(tripId)`, cập nhật lạc quan, tải lại khi quay lại tab (K-D4).
- **Không đổi**: `PlaceDto`, phòng Liveblocks, trợ lý AI.
- Test: domain, service (integration: thành viên bầu, người ngoài 404, người đã rời không được tính, idempotent, địa điểm lưu trữ), route, component.
- Cổng: đủ 6 cổng + **toàn bộ integration** (đổi schema).

### 4.3 K3 Thông báo trong ứng dụng

- **Schema** (migration `2026121x000000_notification`):
  `Notification { id, userId, type NotificationType, tripId?, actorId?, data Json (≤ 1 KB, chỉ id và tên ngắn), readAt?, createdAt; @@index([userId, createdAt(sort: Desc)]); @@index([userId, readAt]) }`. `userId` → User Cascade-ở-mức-service; `tripId` → Trip onDelete Cascade; `actorId` → User SetNull.
- **Loại** (K-D5): `MEMBER_JOINED` (cho owner) · `EXPENSE_SPLIT_ADDED` (khoản chi có phần của bạn, không gửi cho người tạo) · `SETTLEMENT_MARKED_PAID` (người nợ đánh dấu đã trả cho bạn) · `CHECKLIST_ASSIGNED` · `OWNERSHIP_TRANSFERRED` (khi owner xóa tài khoản) · `PUBLIC_PLAN_COMMENTED` (plan công khai của bạn có bình luận).
- **Chữ hiển thị** được dựng ở client từ `type` + `data`, nên đổi ngôn ngữ vẫn đúng và DB không chứa câu văn.
- **Service** `identity/server/notification-service.ts`: `notify(tx, input[])` gọi **trong transaction** của nơi phát sự kiện, nên sự kiện bị rollback thì thông báo cũng không có; `listNotifications(userId, cursor)` (20 một trang), `countUnread`, `markRead(ids)`, `markAllRead`. Dọn thông báo đã đọc quá 90 ngày khi ghi (không cần cron). Không tự thông báo cho chính mình.
- **Nơi gọi** (qua `@/modules/identity/server`, đúng chiều phụ thuộc): `trips/server/member-service.ts` (join), `expenses/server/expense-service.ts` (create), `expenses/server/settlement-payment-service.ts`, `trips/server/checklist-service.ts` (giao việc), `identity/server/account-deletion-service.ts` (chuyển quyền owner), `community/server/public-plan-comment-service.ts`.
- **Route**: `GET /api/v1/notifications?cursor=`, `GET /api/v1/notifications/unread-count`, `POST /api/v1/notifications/read` (`{ids}` hoặc `{all: true}`). `cache-control: no-store`.
- **UI**: `identity/ui/notification-bell.tsx` gắn vào navbar (`shared/layout`) chỉ khi đã đăng nhập: chấm số chưa đọc, danh sách thả xuống, bấm một dòng thì đánh dấu đã đọc và mở trang liên quan. Trang tĩnh (Wave G) không được đọc cookie lúc render: chuông tự tải số sau khi hydrate, giống header đã đăng nhập hiện nay (`ts_signed_in`).
- **Xóa tài khoản**: xóa mọi `Notification` của user.
- Test: domain (dựng chữ en/vi cho từng loại), service, mỗi nơi phát (integration: có đúng 1 thông báo, đúng người, không cho chính mình, rollback thì không có), route, component chuông.
- Cổng: đủ 6 cổng + toàn bộ integration. Đo trên production: số request thêm mỗi lần tải trang (K-D7).

### 4.4 K4 Lịch trình offline

- `src/app/manifest.ts` (tên, màu theo theme vé, `display: "standalone"`, icon 192/512 px PNG tạo từ `icon.svg`; cần kiểm cách tạo PNG trên máy không có Python, `sharp` không có trong `node_modules`; vẽ PNG một lần bằng Playwright (chụp SVG) và commit file, **không thêm dependency**).
- `public/sw.js` tự viết (không thư viện): chỉ cache vỏ trang `/offline` và tài nguyên tĩnh của nó; **không** cache trang hay API có dữ liệu riêng.
- Nút "Save for offline" / "Lưu để xem offline" trên trang plan: gọi API có sẵn `GET /api/v1/trips/[tripId]/itinerary-text` và một bản JSON ngày/điểm dừng (tái dùng `loadItineraryDays` trong `calendar-service.ts`, thêm `format=json`), lưu vào IndexedDB kèm thời điểm lưu.
- Trang `src/app/[lang]/offline/page.tsx` (tĩnh): liệt kê các chuyến đã lưu, hiện lịch trình, ghi rõ "Saved at …". Khi mất mạng, service worker trả trang này.
- Đăng xuất và xóa tài khoản: xóa IndexedDB và cache của SW.
- Test: unit cho kho IndexedDB (repo không có `fake-indexeddb`: bọc IndexedDB trong một lớp mỏng để mock, không thêm dependency), component; E2E Playwright với `context.setOffline(true)`.
- Cổng: đủ 6 cổng; kiểm Lighthouse "installable" trên production.

### 4.5 K5 Nợ kỹ thuật

- **K5.1** Trong `date-change.integration` mock lớp gọi Liveblocks (như `liveblocks-webhook.test.ts` đã làm) thay vì gọi thật.
- **K5.2** Đổi khẳng định thời gian của `realtime-auth` thành khẳng định "không gọi tới bước chậm" (spy), không đo mili giây.
- **K5.3** Trong `photo-storage.ts` chỉ dùng đường dẫn tĩnh hoặc `path.join(process.cwd(), "<cố định>")` để Turbopack không trace cả project; kiểm build hết cảnh báo.
- **K5.4** `realtime-service.authorizeRealtime` và `trip-service.updateTrip` nhận callback (`syncItinerary`, `changeTripDates`) từ route trong `src/app`. Số `import("@/modules/planning` phải về 0; cập nhật AGENTS.md "Known exceptions".
- **K5.5** Chuyển `src/auth.ts` vào `src/modules/identity/server/auth-config.ts`, giữ `src/auth.ts` re-export nếu NextAuth cần. Đụng xác thực: làm riêng, chạy đủ E2E đăng nhập (credentials + Google chỉ thử trên production).
- **K5.6** Sửa đường dẫn trong `CREDITS.md`.

## 5. Task, thứ tự, cổng

| Task | Phụ thuộc | Nhánh | Migration | Cổng trước push |
| --- | --- | --- | --- | --- |
| K0.2–K0.4 | — | — | — | (kiểm chứng; kết quả vào `docs/plans/wk-drafts/`) |
| K1 (một commit mỗi mục) | K-D1, K-D2 | `wave-k/k1` | không | typecheck, lint, format, unit, build (+ E2E public-plan nếu K1.2) |
| K2 | K-D3, K-D4 | `wave-k/k2` | `place_vote` | 6 cổng + full integration; user chạy migration trước push |
| K3 | K-D5…K-D7; sau K2 (cùng sửa `schema.prisma` và `account-deletion-service`) | `wave-k/k3` | `notification` | 6 cổng + full integration; user chạy migration trước push |
| K4 | K-D8 | `wave-k/k4` | không | 6 cổng + E2E offline |
| K5.1–K5.3, K5.6 | — | `wave-k/k5a` | không | integration chạy 2 lần liên tiếp không flake |
| K5.4–K5.5 | sau K3 (cùng đụng `identity`) | `wave-k/k5b` | không | 6 cổng + E2E đăng nhập |

- Làm tuần tự trong một worktree từ `main` (máy chỉ chạy được một việc nặng một lúc). Mỗi task: commit → cổng → STATUS/LOG → push (nếu không cần migration).
- K2 và K3 dùng chung chủ sở hữu `prisma/schema.prisma` lần lượt, không song song.
- Cuối đợt: `plan-closeout`, cập nhật TL;DR và mục 7.

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
| --- | --- |
| Bỏ `loading.tsx` làm lần MISS đầu chậm, không có khung chờ | Đo TTFB trước/sau trên production; hoàn tác bằng một commit nếu > 2 s |
| Chuông thông báo tăng request trên Vercel Hobby | Không hỏi định kỳ (K-D7); đo Edge/Function requests một tuần sau khi bật |
| Thông báo ghi trong transaction làm chậm thao tác chính | Một `createMany` nhỏ; integration đo không tăng timeout |
| Service worker cache nhầm dữ liệu cũ | SW chỉ cache `/offline`; có số phiên bản cache, xóa bản cũ khi `activate` |
| Đổi schema làm hỏng test khóa đúng key DTO | Chạy full integration sau mỗi đổi schema (quy tắc STATUS) |
| K5.5 làm hỏng đăng nhập production | Làm cuối, nhánh riêng, thử Google trên production ngay sau deploy; Instant Rollback |

## 7. Kết quả

### K0.4 + K1 (2026-12-13, nhánh `wave-k/k1`)

| Việc | Kết quả | Bằng chứng |
| --- | --- | --- |
| K0.4 verifier V1 (`244e767^..cd16606`) | FAIL: 0 blocker, 2 major, 2 minor; đã sửa cả 4 | Major 1: sai email vẫn chạy cutover phòng Liveblocks và không có giới hạn → kiểm trước cutover + `accountDelete` 5/giờ (`98028b4`). Major 2: tên người xóa còn trong `sourceAuthorNameSnapshot` / `authorNameSnapshot` → xóa cả ba trường nguồn gốc (ràng buộc `Trip_source_lineage_check`), plan lưu `[deleted]` (`98028b4`, `bdf56e7`). Minor 3: hạn mức AI chung bị trừ trước khi kiểm thành viên/ảnh → `beforeAiCall` (`9fbcdc5`). Minor 4: thiếu comment tiếng Việt (`9fbcdc5`) |
| Thêm, ngoài plan | Nút "View original" có `bg-red-500` lạc từ `801444b` → trả lại class cũ | `fe387c8` |
| K1.1 tab chờ xác minh | `BroadcastChannel` + sự kiện `storage`; link "Verified on another device?"; không có API hỏi trạng thái | `b1995d1` |
| K1.2 soft 404 | Bỏ `loading.tsx` (K-D1). Dev server: `/plans/does-not-exist-123` → **404**. Build: trang vẫn ● (ISR) | `721fd69` |
| K1.3 tên bản đồ | `aria-label` trên `MapContainer` không tới DOM (react-leaflet coi là option) → `nameMapContainer` đặt `role=region` + nhãn cho cả hai bản đồ | `9ae4b82` |
| K1.4 tiền rút gọn vi | "1,2 triệu ₫", "850 nghìn", "3,5 tỷ" (K-D2), có NBSP | `a3b10d7` |
| K1.5 câu hỏi gợi ý | Không cần sửa: `assistantMessages` đã có bộ en và vi riêng | đọc `community/ui/assistant/messages.ts` |
| K1.6 vé 390 px | Đo: "Somewhere" 203 px ở 2,75rem trong cột 174 px → ngắt giữa từ. Sau `clamp(1.75rem,8.5vw,2.75rem)`: không ngắt ở 360/390/640 px, en và vi | `029fb5d` |
| K1.7 tương phản | "Go to your trips": chữ 6,88:1 sáng / 6,28:1 tối; nền nút so với khối 5,43:1 sáng nhưng **1,78:1 tối** → viền trắng 50% chỉ ở chế độ tối (4,1:1), đo lại thấy đúng | `66158d0`, `811339b` |

- Cổng trên `811339b` (worktree `delete-account`, detached): typecheck, lint, format:check PASS; client boundary 90 file 0 rò rỉ; import ngược 1/1; unit 160 file / 1434 PASS; integration 25 file / 292 PASS; build PASS (2 cảnh báo photo-storage cũ).
- Production sau push `9400b3b..bec128c`: `/plans/does-not-exist-123` → **404**; một plan công khai thật → 200, lần đầu `MISS` rồi `HIT`; class viền mới có trong HTML `/discover`.
- **Còn mở K0/K1:** K0.1 GitHub Actions, K0.3 hóa đơn thật, K0.5 điện thoại (user); K0.2 smoke production có đăng nhập (chưa làm); viền avatar/nút trợ lý 1,6:1 và chip (cần đăng nhập để đo, chưa làm).

### K2 bình chọn địa điểm (2026-12-13, nhánh `wave-k/k2`; user chạy migration production, push `bec128c..c6df68f`, production trả 401 cho route mới khi chưa đăng nhập)

| Phần | Kết quả | Commit |
| --- | --- | --- |
| Schema | `PlaceVote(placeId, userId, createdAt)`, khóa chính đôi, index `userId`; place Cascade, user Restrict. Migration `20261214000000_place_vote` (đã áp vào DB test) | `235d6d0` |
| API | `GET /api/v1/trips/[tripId]/places/votes`; `PUT`/`DELETE /api/v1/trips/[tripId]/places/[placeId]/vote` (cùng nguồn, 60/phút). Mọi thành viên bầu được, kể cả plan chỉ xem; chỉ tính phiếu của thành viên hiện tại, địa điểm chưa lưu trữ. `PlaceDto` không đổi | `235d6d0` |
| Xóa tài khoản | Xóa phiếu của người đó | `235d6d0` |
| Giao diện | Nút trái tim + số trên mỗi địa điểm đã lưu (`aria-pressed`, lạc quan, lỗi thì trả lại và báo); nút "Most liked first" / "Nhiều lượt thích trước"; số thứ tự giữ theo marker bản đồ. Tải lại khi mở trang và khi quay lại tab (K-D4) | `bac2537` |

- Cổng trên `bac2537`: typecheck, lint, format PASS; client boundary 92 file 0 rò rỉ; unit 161 file / 1439 PASS; integration 295/296 (1 lỗi `realtime-auth` hết giờ 31 s, chạy riêng 10/10, chính là K5.2); build PASS. Test mới: domain 3, integration `place-vote` 3 + `account-deletion` 1, component 2.
- Lệch so với §4.2: chưa sắp theo phiếu trong `saved-place-picker.tsx` (sẽ phải truyền phiếu vào vùng realtime); chưa có avatar người bầu (workspace không có danh sách thành viên). Chưa xem giao diện trong trình duyệt (cần đăng nhập và DB).

### K3 thông báo trong ứng dụng (2026-12-14, nhánh `wave-k/k3`, **chưa push: chờ migration production**)

| Phần | Kết quả | Commit |
| --- | --- | --- |
| Schema | Enum `NotificationType` (6 loại K-D5), bảng `Notification` (index `userId+createdAt desc`, `userId+readAt`, `tripId`, `actorId`); trip Cascade, actor SetNull, người nhận **Cascade** (lệch §4.3: user không bao giờ bị xóa cứng ở production, còn test dọn DB bằng `user.deleteMany`); CHECK `data` ≤ 1024 byte. Migration `20261215000000_notification` (đã áp vào DB test) | `40cf394` |
| Service | `identity/server/notification-service.ts`: `notify(tx, inputs)` trong transaction của sự kiện, bỏ người tự làm và tài khoản không ACTIVE, dọn thông báo đã đọc > 90 ngày của người nhận; `listNotifications` (20/trang, con trỏ), `countUnreadNotifications`, `markNotificationsRead`. Thông báo của chuyến đi chỉ hiện khi người đọc còn là thành viên. Tên chuyến đi và người làm đọc lúc xem (đổi tên, xóa tài khoản đều đúng) | `40cf394` |
| Nơi phát | vào chuyến đi bằng link mời → chủ; khoản chi mới → người có phần > 0 trừ người tạo; đánh dấu đã trả → **bên còn lại** (người trả hoặc người nhận, `by`); giao việc checklist (tạo hoặc đổi người) → người được giao; xóa tài khoản chuyển quyền → chủ mới; bình luận plan công khai → tác giả. Xóa tài khoản xóa thông báo của người đó | `40cf394` |
| API | `GET /api/v1/notifications?cursor=`, `GET /api/v1/notifications/unread-count`, `POST /api/v1/notifications/read` (`{ids}` hoặc `{all:true}`, cùng nguồn, 60/phút); `no-store` | `40cf394` |
| Giao diện | `identity/ui/notification-bell.tsx` trong navbar khi đã đăng nhập (cả trang tĩnh sau hydrate): chuông + số (99+), hộp thoại danh sách, chấm và chữ ẩn "Unread", bấm thì đánh dấu đã đọc và mở trang, "Mark all as read", "Show more". Chữ dựng ở trình duyệt theo en/vi. Bản máy tính và điện thoại dùng chung một store: **1 request `unread-count` mỗi lần tải trang**, thêm 1 khi quay lại tab, 1 khi mở chuông (K-D7) | `40cf394` |

- Cổng trên `40cf394` (chạy trong `delete-account`): typecheck, lint, format PASS; client boundary 93 file 0 rò rỉ; import động 1/1; unit 165 file / 1455 PASS; integration 304/306 (`plan` "PLACE_IN_USE" lỗi kết nối mạng tới Liveblocks, `realtime-auth` hết giờ; chạy lại riêng 2 file 24/24); build PASS (2 cảnh báo cũ `photo-storage`). Test mới: domain 4, chữ en/vi 3, chuông 6, route 3, integration `notification` 9 + `account-deletion` 1.
- Chưa làm: xem chuông trong trình duyệt khi đã đăng nhập; đo số request trên production (K-D7, §6).


### K4 lịch trình offline (2026-12-16, nhánh `wave-k/k4`, **chưa push**, không migration)

| Phần | Kết quả | Commit |
| --- | --- | --- |
| Manifest | `src/app/manifest.ts` → `/manifest.webmanifest` (tĩnh): TripShare, `start_url` `/trips`, `display` standalone, nền/theme `#fff9f6`, 3 icon PNG (192, 512, 512 maskable) sinh từ `icon.svg` | `3859020` |
| Service worker | `public/sw.js` (JS thuần, cache `tripshare-offline-shell-v1`): khi cài đặt tải `/offline` và các file `/_next/static/` có trong HTML (tối đa 120, file lỗi thì bỏ qua); điều hướng mất mạng → `/offline` đã lưu; `/_next/static/` cache-first. Header `/sw.js`: `no-cache, no-store, must-revalidate` (`next.config.js`) | `3859020`, `2f7b2ae` |
| Dữ liệu | `GET /api/v1/trips/[tripId]/offline` (thành viên; `private, no-store`): tên, điểm đến, ngày, ghi chú, điểm dừng (tên, địa chỉ, tọa độ, giờ, ghi chú), không có id người dùng. Dùng lại `loadItineraryDays`. Lưu vào IndexedDB `tripshare-offline` (`shared/offline/offline-store.ts`) | `3859020` |
| Giao diện | Nút "Save for offline" / "Update offline copy" / "Remove offline copy" cạnh "Copy as text" ở tab plan; trang tĩnh `/[lang]/offline` liệt kê chuyến đã lưu, mở bằng `#<tripId>`, báo đang offline. Chuyến cũ kèm giờ lưu | `3859020` |
| Đăng xuất / xóa tài khoản | `clearOfflineData()` xóa cache, IndexedDB và hủy service worker trước `signOut` | `3859020` |

- Cổng trên `2f7b2ae` (worktree `delete-account`, detached): typecheck, lint, format PASS; client boundary 95 file 0 rò rỉ; import động 1/1; unit 174 file / 1499 PASS; build PASS (`/en/offline`, `/vi/offline`, `/manifest.webmanifest` tĩnh; 2 cảnh báo `photo-storage` cũ). Test mới: store 5, worker 5, clear 3, `sw.js` 9, domain, route 3, nút 6, danh sách 7, đăng xuất, xóa tài khoản.
- Đo trên bản build thật (`next start -p 3100`, trình duyệt Playwright, chưa đăng nhập, bản ghi tự gieo vào IndexedDB): `/sw.js` có đúng header; worker cache 27 mục; `setOffline(true)` rồi `/trips` → 200 "Saved trips"; mở chuyến thấy điểm dừng và giờ; tải lại khi offline vẫn được; cookie `vi` → "Chuyến đi đã lưu"; 0 lỗi console. Xem ảnh chụp 390 px: bố cục đúng.
- **Chưa làm:** bấm "Save for offline" khi đã đăng nhập (chỉ test component); integration `trip-calendar` (test route offline mới) và E2E `offline-flow.spec.ts` chưa chạy ở đâu (Docker tắt); CI; Lighthouse "installable" trên production; iOS Safari / điện thoại thật. Giới hạn đã biết: chỉ lưu dạng chữ (không bản đồ, không ảnh), phải mở trang "Save" một lần khi có mạng.
