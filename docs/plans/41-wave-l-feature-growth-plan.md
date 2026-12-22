# Đợt L — Phát triển tính năng tối đa (sau Đợt K)

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- User yêu cầu ngày 2026-12-22: "list ra các chức năng, feature, đề xuất cải thiện dựa trên code hiện tại, không còn freeze… phát triển tối đa các tính năng cần thiết". User bận: **smoke test để sau**, **quyền quyết định giao cho Orchestrator**, và cho phép Orchestrator **tự chạy migration production** (biến `DATABASE_URL_NEON_UNPOOLED` trong file env của user; script `scripts/migrate-production.mjs`).
- Feature freeze trong AGENTS.md không áp dụng cho đợt này (user mở rõ ràng).
- Nguyên tắc chọn: (1) giá trị cho một nhóm đi chơi cùng nhau, (2) không thêm dependency nếu tránh được, (3) không đổi DTO dùng chung đã đóng băng trừ khi cần, (4) mỗi tính năng một commit, có test, đi qua đủ cổng trước khi push.
- Thứ tự: L0 sửa `main` đỏ (E2E K4) → L1 ngân sách + biểu đồ chi tiêu → L2 thời tiết → L3 khoảng cách/thời gian di chuyển + sắp xếp ngày gọn → L4 bình chọn (poll) → L5 đặt chỗ (vé, khách sạn) → L6 nhật ký hoạt động chuyến đi → L7 nhân bản chuyến của mình → L8 nhắc trả tiền → L9 mẫu checklist → L10 trang /trips: đếm ngược + thống kê. Phần sau (L11+) xem §1.
- Trạng thái: **ĐANG LÀM** từ 2026-12-22.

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

## 3. Kết quả

(Cập nhật khi từng phần xong.)
