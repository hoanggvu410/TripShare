# Đợt L — Phát triển tính năng tối đa (sau Đợt K)

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- User yêu cầu ngày 2026-12-22: "list ra các chức năng, feature, đề xuất cải thiện dựa trên code hiện tại, không còn freeze… phát triển tối đa các tính năng cần thiết". User bận: **smoke test để sau**, **quyền quyết định giao cho Orchestrator**, và cho phép Orchestrator **tự chạy migration production** (biến `DATABASE_URL_NEON_UNPOOLED` trong file env của user; script `scripts/migrate-production.mjs`).
- Feature freeze trong AGENTS.md không áp dụng cho đợt này (user mở rõ ràng).
- Nguyên tắc chọn: (1) giá trị cho một nhóm đi chơi cùng nhau, (2) không thêm dependency nếu tránh được, (3) không đổi DTO dùng chung đã đóng băng trừ khi cần, (4) mỗi tính năng một commit, có test, đi qua đủ cổng trước khi push.
- Thứ tự: L0 sửa `main` đỏ (E2E K4) → L1 ngân sách + biểu đồ chi tiêu → L2 thời tiết → L3 khoảng cách/thời gian di chuyển + sắp xếp ngày gọn → L4 bình chọn (poll) → L5 đặt chỗ (vé, khách sạn) → L6 nhật ký hoạt động chuyến đi → L7 nhân bản chuyến của mình → L8 nhắc trả tiền → L9 mẫu checklist → L10 trang /trips: đếm ngược + thống kê. Phần sau (L11+) xem §1.
- Trạng thái: **ĐÃ PUSH** 2026-12-22 (`main` `4320c23..9334ec2`): L0–L9, L11, L12, L14 xong (L10, L13, L15 có sẵn); 7 migration đã chạy trên production trước khi push. Cổng trên `834f09e`: unit 191/1571, integration 34/322, build PASS; E2E chạy từng spec trên máy. CI 5/5 xanh, production đã chạy (§3). Sau đó (2026-12-23/24) thêm L17 ngoại tệ, L14b trang admin báo cáo, L16 web push, L14c chặn đăng lại plan bị gỡ, L17b trả khoản chuyển bằng ngoại tệ, L18 offline tự làm mới + sơ đồ ngày, L19 tab chờ xác minh email biết khi xác minh ở trình duyệt khác, L20 ô tìm địa điểm có nguồn dự phòng (§2 L-D12…L-D19, §3). Còn mở: smoke test của user.

## 1. Danh sách đề xuất (đã xếp hạng)

| # | Tính năng | Vì sao | Migration | Ghi chú |
| --- | --- | --- | --- | --- |
| L0 | Sửa E2E `offline-flow` đang đỏ trên `main` | Vercel không deploy khi CI đỏ | Không | Chặn mọi việc khác |
| L1 | Ngân sách chuyến đi + biểu đồ chi tiêu (theo hạng mục, theo người, theo ngày) | Câu hỏi số 1 của nhóm: "tiêu bao nhiêu rồi, còn bao nhiêu" | `Trip.budgetAmount` | Không thư viện biểu đồ: SVG tự vẽ |
| L2 | Dự báo thời tiết theo ngày của chuyến (Open-Meteo, không key) | Đi Sa Pa/Đà Lạt cần biết mưa lạnh | Không | Chỉ khi ngày đi trong 16 ngày tới; cache 1 giờ |
| L3 | Khoảng cách + thời gian di chuyển ước tính giữa các điểm dừng; nút "Sắp xếp gọn" một ngày (gần nhất trước) | Lịch trình hợp lý hơn; doc 08 đã bỏ bản lớn, đây là bản nhỏ trong trình duyệt | Không | Haversine, tốc độ trung bình theo phương tiện |
| L4 | Bình chọn (poll) trong chuyến: câu hỏi + nhiều lựa chọn, mỗi người một phiếu hoặc nhiều | Chốt ngày, chốt khách sạn, chốt quán | `TripPoll`, `TripPollOption`, `TripPollVote` | Thông báo khi có poll mới |
| L5 | Đặt chỗ: chuyến bay, xe, khách sạn, vé tham quan (mã đặt chỗ, giờ, địa chỉ, ghi chú, link) | Mọi người tìm mã vé ở một chỗ | `TripBooking` | Hiện trong offline copy |
| L6 | Nhật ký hoạt động chuyến đi (ai thêm chi tiêu, ai vào nhóm, ai tạo poll…) | Biết nhóm đã làm gì khi vắng | `TripActivity` | Ghi trong transaction của sự kiện, giống `notify` |
| L7 | Nhân bản chuyến của mình (giữ địa điểm, lịch trình, checklist; bỏ chi tiêu, thành viên) | Đi lại một nơi, hoặc làm mẫu | Không | Dùng lại `createTripFromSnapshot` nếu được |
| L8 | Nhắc trả tiền: nút "Nhắc" trên khoản cần trả → thông báo cho người nợ | Settle up có rồi, thiếu bước đòi | Enum `NotificationType` thêm `SETTLEMENT_REMINDER` | Giới hạn 1 lần/ngày/cặp |
| L9 | Mẫu checklist (đi biển, đi núi, nước ngoài, cắm trại) thêm một lần nhiều mục | Checklist trống khó bắt đầu | Không | Chuỗi en/vi trong `messages` |
| L10 | Trang /trips: đếm ngược tới chuyến sắp tới, chuyến đang diễn ra nổi bật, chuyến đã qua tách riêng | Trang chủ của người đã đăng nhập | Không | |
| L11 | Trang hồ sơ công khai của tác giả (các plan đã đăng) | Khám phá theo người | Không | |
| L12 | Lưu (bookmark) plan công khai riêng với "thích" | Thích ≠ muốn dùng sau | `PublicPlanSave` | |
| L13 | Tìm kiếm chữ trong Explore | Hiện chỉ lọc | Không | `ILIKE` trên tên/điểm đến |
| L14 | Báo cáo nội dung xấu (plan, bình luận) | An toàn cộng đồng | `ContentReport` | Chưa có trang admin |
| L15 | Chọn giao diện sáng/tối thủ công | Hiện theo hệ thống | Không | Cookie, giống ngôn ngữ |
| L16 | Thông báo email tóm tắt / web push | Người dùng không mở app | Không/Có | Cần quyết định chi phí email: để sau |
| L17 | Chi tiêu nhiều tiền tệ (tỷ giá) | Đi nước ngoài | Có | Lớn, động tới settlement: để sau |

## 2. Quyết định (Orchestrator, được user giao quyền 2026-12-22)

- **L-D1** Làm L0 → L10 theo thứ tự trên; L11–L15 nếu còn thời gian; L16, L17 để sau (chi phí và rủi ro lớn).
- **L-D2** Migration production: Orchestrator chạy `node scripts/migrate-production.mjs status` rồi `deploy` **trước** push cần nó; chỉ migration thêm cột/bảng (không xóa, không đổi kiểu); script từ chối URL không phải Neon và không bao giờ in URL.
- **L-D3** Biểu đồ vẽ bằng SVG trong component, không thêm thư viện.
- **L-D4** Thời tiết: Open-Meteo gọi từ server (route `GET /api/v1/trips/[tripId]/weather`), cache `revalidate` 1 giờ, tọa độ lấy từ địa điểm đầu tiên đã lưu hoặc geocode điểm đến; lỗi thì ẩn khối, không báo lỗi to.
- **L-D5** Poll, đặt chỗ, nhật ký thuộc module `trips` (dữ liệu của chuyến đi, không phụ thuộc planning/expenses). Nhật ký do các module cao hơn gọi `recordTripActivity(tx, …)` qua `@/modules/trips/server`.
- **L-D6** L10, L13, L15 đã có từ các đợt trước (thẻ "đang diễn ra" + đếm ngược trên /trips; ô tìm `q` ở /discover; chọn sáng/tối trong hồ sơ). Không làm lại.
- **L-D7** L11 làm thành mục "Lịch trình khác của tác giả" trên trang plan, **không** có trang /authors/[id]: thiết kế hiện tại không đưa id người dùng ra công khai (bình luận dùng hash), nên tác giả được tìm qua plan.
- **L-D8** Nhật ký (L6) lưu người bằng id và tra tên lúc đọc; tài khoản đã xóa hiện "Ai đó"/"một thành viên cũ", không để lại tên trong dữ liệu. Mô tả chi tiêu, câu hỏi poll, tên đặt chỗ/địa điểm là bản chụp ≤ 80 ký tự.
- **L-D9** Nhắc trả tiền (L8): chỉ người được nợ nhắc người nợ, theo khoản chuyển gợi ý hiện tại; 1 lần/24 giờ/cặp/chuyến, đếm trên bảng `Notification` (không thêm bảng). Mã `REMINDER_TOO_SOON` 429.
- **L-D10** Lưu plan (L12) là riêng tư, không đếm, không đổi DTO chung (route riêng `/save`). Báo cáo (L14) chưa có trang admin: đọc trong database (`ContentReport`); mỗi người một báo cáo cho mỗi nội dung; không báo cáo nội dung của mình.
- **L-D11** Nhân bản (L7) chỉ chủ chuyến; giữ địa điểm (kể cả chưa xếp lịch, bỏ địa điểm đã lưu trữ), lịch trình, checklist (bỏ dấu xong và người lo), ảnh bìa, ngân sách, nguồn plan công khai; bỏ thành viên, chi tiêu, ảnh, poll, đặt chỗ, nhật ký.
- **L-D12** (2026-12-23, user yêu cầu làm L17) Chi tiêu bằng ngoại tệ: `Expense.amount` vẫn theo tiền của chuyến, nên cách chia, settle up, ngân sách, biểu đồ không đổi. Thêm `originalAmount`, `originalCurrency`, `exchangeRate` (đủ cả ba hoặc không có), trả về trong `ExpenseDto.original`. Server kiểm `amount` = số tiền gốc × tỷ giá, làm tròn nửa lên theo tiền chuyến (`CONVERSION_MISMATCH` 422); trình duyệt dùng cùng hàm `convertForeignAmount`. Tỷ giá tự lấy từ ExchangeRate-API bản mở (không key, có ghi nguồn, cache 12 giờ) qua `GET /api/v1/trips/[tripId]/exchange-rate?from=` (chỉ thành viên); người dùng sửa được; lỗi thì tự nhập. Hoá đơn ngoại tệ tự bật chế độ này. Thanh toán (settlement payment) vẫn chỉ theo tiền chuyến.
- **L-D13** (2026-12-23, user yêu cầu) Trang admin báo cáo `/admin/reports`: quản trị viên là tài khoản ACTIVE có email trong biến môi trường `ADMIN_EMAILS` (phân cách bằng dấu phẩy), không thêm cột vai trò, không ghi email vào repo hay database; thiếu biến thì không ai là admin và trang trả 404 (người không phải admin cũng nhận 404). Báo cáo gom theo plan hoặc bình luận, nhiều báo cáo nhất trước; "Bỏ qua" giữ nội dung, "Gỡ" ngừng công khai plan (đóng mọi báo cáo của plan đó, kể cả về bình luận) hoặc ẩn bình luận (soft delete), rồi làm mới trang tĩnh. Hàng đợi không lộ người báo cáo. Hạn chế đã biết lúc đó: tác giả vẫn công khai lại được plan đã bị gỡ (đã sửa ở L-D15).
- **L-D14** (2026-12-23, user yêu cầu "L16 thông báo web push") Chỉ web push, không email (không tốn tiền dịch vụ email). Mọi thông báo trong app (K3) cũng được đẩy tới các trình duyệt người nhận đã bật trong Hồ sơ, bằng ngôn ngữ của thiết bị đó (lưu lúc bật), cùng câu và liên kết như chuông. Gửi sau khi trả phản hồi (`after` của Next) và chỉ cho thông báo đã commit, chưa đọc. Thư viện `web-push` 3.6.7 (dependency mới; mã hoá RFC 8291 và VAPID không tự viết). Khoá VAPID qua biến môi trường; thiếu thì tắt. Endpoint chuyển sang người đăng nhập sau trên cùng trình duyệt; tối đa 10 thiết bị/người; endpoint 404/410 bị xoá. Đăng xuất và xoá tài khoản gỡ thiết bị. Văn bản thông báo chuyển từ `identity/ui` sang `identity/domain` để server dựng được.
- **L-D15** (2026-12-24, user yêu cầu "chặn đăng lại plan đã bị admin gỡ") Khi admin "Gỡ" một plan, server ghi `PublicPlan.removedAt`/`removedBy` (kể cả khi tác giả đã tự ngừng chia sẻ trước đó), và `publishPlan` trả 403 `PUBLICATION_REMOVED` (khoá dòng `FOR UPDATE`; CHECK không cho plan vừa bị gỡ vừa PUBLISHED). Tác giả nhận thông báo `PUBLIC_PLAN_REMOVED` (không hiện admin là ai, bấm mở chuyến đi); phần "Chia sẻ" trong Quản lý thay form bằng lời giải thích. Admin bỏ chặn bằng nút "Cho phép chia sẻ lại" ở tab Đã xử lý (`POST /api/v1/admin/public-plans/[id]/reinstate`); bỏ chặn không tự công khai lại, tác giả phải tự đăng. Migration backfill các plan đã bị gỡ qua L14b mà còn ẩn. Rủi ro chấp nhận: tác giả nhân bản chuyến (L7) rồi công khai bản sao thì không bị chặn (admin gỡ lại được).
- **L-D16** (2026-12-24, user yêu cầu "làm tiếp tính năng tiếp theo trong backlog": mục đầu là thanh toán bằng ngoại tệ) Một khoản chuyển gợi ý trong Settle up có thể đánh dấu "Trả bằng ngoại tệ": vẫn trả đủ khoản chuyển theo tiền chuyến (số dư, thông báo, nhật ký không đổi), chỉ ghi thêm số tiền và loại tiền thực trả (`SettlementPayment.originalAmount`/`originalCurrency`, không lưu tỷ giá). Số ngoại tệ được gợi ý theo tỷ giá hôm nay (`foreignAmountFor`, chiều ngược của `convertForeignAmount`), sửa được; không lấy được tỷ giá thì tự nhập. Mã tiền tệ giờ được kiểm theo danh sách ISO của `Intl.supportedValuesOf("currency")` cho cả chi tiêu L17 (trước đó "QQQ" vẫn qua).
- **L-D17** (2026-12-25, user yêu cầu "làm tiếp tính năng tiếp theo trong backlog"; bỏ qua "email digest" vì backlog ghi không làm; mục kế là offline bản đồ/ảnh/làm mới nền) Không migration, không dependency. (1) **Làm mới nền**: mở một chuyến đã lưu offline khi có mạng thì bản lưu tự cập nhật (tối đa 5 phút một lần) và trang `/offline` được cache lại; mất quyền xem chuyến (403/404) thì xóa bản lưu; 401 hoặc lỗi mạng thì giữ. (2) **Bản đồ**: không lưu ô bản đồ (chính sách tile của OpenStreetMap cấm tải hàng loạt để dùng offline); thay bằng sơ đồ SVG từng ngày vẽ từ tọa độ đã lưu (điểm đánh số nối nét đứt, phía Bắc ở trên) và link "Mở bản đồ" cho từng điểm dừng (Google Maps mở app, app dùng được vùng bản đồ đã tải). (3) **Ảnh**: không lưu offline (ảnh nhóm là dữ liệu riêng trên máy có thể dùng chung, và tốn hạn mức Vercel Blob).

- **L-D18** (2026-12-25, user yêu cầu "làm tiếp tính năng tiếp theo trong backlog"; mục kế là "verify-email waiting tab", plan 30 §7) Không migration, không dependency. Đăng ký thành công trả thêm một **vé chờ** ký HMAC bằng `AUTH_SECRET`, hạn 24 giờ (bằng hạn link xác minh), chỉ chứa id tài khoản; tab "Kiểm tra email" giữ vé trong `sessionStorage` và hỏi `GET /api/v1/auth/verification-status?ticket=` khi quay lại tab và mỗi 10 giây khi tab đang hiện, tối đa 30 phút; vé chỉ trả `verified: true/false`, không cấp đăng nhập (vẫn phải đăng nhập lại). Không lộ thêm gì: đăng ký đã báo email trùng (409). Giới hạn 240 lần/giờ mỗi IP. Nhánh gửi email lỗi (503) không có vé; tab mở từ link khác (không qua đăng ký) vẫn chỉ biết qua cùng trình duyệt như trước.
- **L-D19** (2026-12-26, user yêu cầu "tiếp"; mục kế là "LocationIQ cho `searchPlaces`"; bỏ qua "Photon tự host" vì cần thuê máy chủ) Không migration, không dependency. **Sửa E-D3 (plan 34) giống F-D4 (plan 35)**: ô tìm địa điểm trong chuyến vẫn hỏi Photon trước; chỉ khi Photon lỗi, quá 3 giây hoặc cầu dao đang mở mới hỏi LocationIQ `/v1/autocomplete` (ưu tiên quanh các điểm đã lưu). Photon trả danh sách rỗng thì giữ rỗng: gõ dở không được tốn hạn mức. Trần riêng 1.500 lượt/ngày nằm trong trần chung 4.500, để Photon sập thì việc gõ phím không lấy hết phần của Plan with AI. Ghi nguồn ở cả hai ô (điểm đến, địa điểm) đổi thành "Photon và LocationIQ.com" có link, vì gói miễn phí bắt buộc; trước đó ô điểm đến dùng LocationIQ dự phòng mà chưa ghi. Chưa đo bằng request thật với địa điểm nhỏ (quán, cầu) ở `/v1/autocomplete`: hình dạng response dựa trên bản ghi thật "Toky" của plan 35.
- **L-D20** (2026-12-26, user: "hãy tiếp tục làm hết tất cả tính năng đã đề xuất đi, tôi kh muốn duyệt tay nữa"; ảnh) Mọi thành viên thêm được ảnh, giới hạn vẫn 10 ảnh/Trip. Mỗi ảnh có công tắc "Share on Explore": ảnh của OWNER mặc định bật (giữ hành vi cũ), ảnh của MEMBER mặc định **tắt** vì họ chưa đồng ý công khai. Chỉ người tải được bật; OWNER được tắt. Tắt có hiệu lực ngay, bật chờ lần publish sau. Báo cáo ảnh dùng URL công khai vì id ảnh không được lộ. Admin gỡ ảnh là vĩnh viễn (`publicBlockedAt`), không ảnh hưởng Trip riêng tư.
- **L-D21** (2026-12-26; ảnh thu nhỏ) Dùng bộ thu nhỏ ảnh của Vercel qua `next/image` thay vì tự lưu bản nhỏ: không tốn lượt ghi Blob (2.000/tháng), chạy cho cả ảnh cũ. Chỉ cho phép đúng kho Blob của app (tên máy chủ suy từ token lúc build), 4 cỡ 320/640/1080/1600. Hết hạn mức miễn phí hay lỗi thì tự tải ảnh gốc. **Đánh đổi:** Vercel giữ bản thu nhỏ theo thời hạn của ảnh gốc và không xóa được khi xóa ảnh; nên ảnh tải mới có hạn 7 ngày (trước là 1 năm). Ảnh tải trước 2026-12-26 vẫn mang hạn 1 năm: nếu xóa, ai còn giữ đúng link bản thu nhỏ có thể mở được tới lúc bản đó hết hạn.

## 3. Kết quả

Nhánh `wave-l` (từ `main` = `4320c23`). Migration mới (đều chỉ thêm): `20261222000000_trip_budget`, `20261222010000_notification_types`, `20261222020000_trip_poll`, `20261222030000_trip_booking`, `20261222040000_trip_activity`, `20261222050000_public_plan_save`, `20261222060000_content_report`.

| # | Kết quả | Commit |
| --- | --- | --- |
| L0 | SW luôn lưu bản `/offline` mới nhất khi mở có mạng; bản offline có đủ ngày của chuyến; spec `offline-flow` chỉ kiểm trang được phục vụ khi offline (next dev cần HMR để hydrate). `offline-flow` 1 passed trên máy | `5c6a563`, `5a5ded0`, `b0914d8`, `55f1614` |
| L1 | `Trip.budgetAmount`, GET/PUT `/budget` (chủ chuyến sửa), thẻ ngân sách + biểu đồ theo ngày và theo người (SVG/CSS) | `5f1d95a` |
| L2 | Thời tiết Open-Meteo 16 ngày, route `/weather`, ẩn khi chuyến đã qua | `074a836` |
| L3 | Khoảng cách/thời gian giữa điểm dừng, tổng km của ngày, nút sắp xếp gần nhất trước | `1feea42` |
| L4 | Poll trong chuyến + thông báo `POLL_CREATED` | `c08d152`, `dc29e46` |
| L5 | Đặt chỗ (mã, giờ địa phương, địa chỉ, link), sao chép mã, có trong bản offline | `fa43335`, `3a48444` |
| L6 | Nhật ký hoạt động (tạo chuyến, vào/rời/bị mời ra, thêm/xóa chi tiêu, đánh dấu đã trả, poll, đặt chỗ, địa điểm) trên Tổng quan | `9c3f729` |
| L7 | Nhân bản chuyến trong hộp thoại Quản lý | `3544379` |
| L8 | Nút "Nhắc" trong Settle up + thông báo `PAYMENT_REMINDER` | `7205ef6` |
| L9 | 4 danh sách mẫu (biển, núi, nước ngoài, cắm trại), thêm một lần, bỏ mục trùng | `9c3f729` |
| L11 | "Lịch trình khác của tác giả" trên trang plan | `67ed80e` |
| L12 | Lưu plan công khai, danh sách trong trang hồ sơ | `1896ba4` |
| L14 | Báo cáo plan/bình luận | `834f09e` |
| L14b | Trang admin xem báo cáo, Bỏ qua / Gỡ, liên kết "Quản trị" trong hồ sơ; migration `20261223010000_content_report_resolution` | `2261ef7` |
| L14c | Plan bị admin gỡ không công khai lại được tới khi admin cho phép; thông báo cho tác giả; migration `20261224000000_public_plan_removed` | `466d05a` |
| L17b | Trả khoản chuyển bằng ngoại tệ trong Settle up (ghi số tiền thực trả, gợi ý theo tỷ giá); mã tiền tệ kiểm theo ISO; migration `20261224010000_settlement_original_currency` | `ca7cbc1`, `1153ac0` |
| L18 | Bản offline tự làm mới khi mở chuyến, sơ đồ từng ngày + link mở bản đồ (không migration); xem trên bản build 390 px | `81a4764`, `f39bc30` |
| L19 | Tab chờ xác minh email tự biết khi xác minh ở trình duyệt/máy khác (vé ký HMAC, hỏi định kỳ; không migration). Unit identity + http 114/114, integration `auth` 15/15, tsc PASS | `d45f5cb` |
| L20 | Ô tìm địa điểm chuyển sang LocationIQ khi Photon hỏng; ghi nguồn có link (không migration). Unit geocoding + http 142, UI planning + trips 200, integration plan + rate-limit 17/17, tsc PASS | `47c5079` |
| L21 | Ảnh: thành viên tải được, công tắc chia sẻ từng ảnh, báo cáo ảnh; migration `20261226000000_photo_sharing`, `20261226010000_content_report_photo_target`. Integration photo + moderation + public + account + trip 163/163 | `aab0577`, `5cd7ffc` |
| L22 | Ảnh thu nhỏ có dự phòng ảnh gốc; ghi nguồn bản đồ tiếng Việt; viền nút trợ lý ≥ 3:1; đường dẫn CREDITS (không migration). Unit trips 149, community 507, shared + api 286 (trước L22), phần đụng tới 296, tsc PASS | `6649f73` |
| L16 | Web push: bật/tắt trong Hồ sơ, đẩy mọi loại thông báo, `public/sw.js` hiện và mở trang; migration `20261223020000_push_subscription` | `0dad7f0` |
| L17 | Chi tiêu bằng ngoại tệ (tỷ giá tự lấy, sửa được), cột CSV mới, hoá đơn ngoại tệ; migration `20261223000000_expense_original_currency` | `c80b52a` |

CI GitHub 5/5 thành công trên `9334ec2`; production trả 401 (chưa đăng nhập) cho các route mới `activity`, `bookings`, `polls`, `budget`, `weather`, `public-plans/x/save`; `/sw.js` 200 (2026-12-23). Chưa kiểm khi đăng nhập.

Còn mở: smoke test production của user (khi đăng nhập: L14b, L14c, L16, L17, L17b, L18; L19: đăng ký bằng email mới, xác minh trên điện thoại, tab trên máy tính phải tự đổi).
