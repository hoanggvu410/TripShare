# M9-F7 — Explore polish, trip notes, dialog layering fix

- Task family: M9-F7. Mục 1 là sửa lỗi; mục 2–5 là **ngoại lệ đóng băng tính năng** do user duyệt 2026-10-22.
- Status: **FROZEN 2026-10-22** (user chốt Q1 = a, Q2 = a, Q3 = bỏ lọc số ngày).
- **DONE 2026-10-22** trên `agent/m9/f7-explore-notes`, merge vào `main`. User dừng việc giao verifier agent nên Orchestrator tự rà theo checklist verifier; khi rà phát hiện và sửa 2 lỗi làm mất trip notes: `transformDateRange` bỏ `notes` (thu ngắn ngày tạo lại room từ snapshot đó) và seed room realtime khi DB chưa có ngày.
  - Kiểm chứng (`07419d7`): typecheck/lint/format exit 0; unit 58 file 336/336; client boundary 0 leak; exception 1 mỗi file; build OK; `git diff --check main..HEAD` sạch; integration 107/107; `test:e2e` lần 1: 9/10 (`plan-flow.spec.ts:296` chờ plan-mode về EDIT, server log "destination stream closed early"), chạy lại: 10/10 → chập chờn, cùng bước đã từng chập chờn trước đây.
  - Snapshot: thêm `notes` tùy chọn, giữ `schemaVersion: 1`; test parse snapshot cũ, publish/republish, clone, đổi ngày, round trip encode/decode.
- Baseline: `main` sau khi merge M9-F6 (dọn copy).
- Tham khảo giao diện: ảnh Wanderlog user gửi 2026-10-22 (bố cục và hành vi, **không** sao chép logo, icon, ảnh hay thương hiệu).

## 1. Việc

| ID | Việc | Loại |
|---|---|---|
| F7-1 | Dialog/Sheet (Manage & share…) luôn nằm trên panel "Group plan" và bản đồ | Bug |
| F7-2 | Explore "Where to next?": một ô tìm + nút Search ở giữa, dưới là 3–4 gợi ý điểm đến; bỏ ô destination và lọc số ngày | UI |
| F7-3 | Note ngắn cho từng điểm trong ngày: hiển thị/sửa gọn kiểu Wanderlog ở Plan và trang public | UI |
| F7-4 | Note chung cho cả trip ("General tips"): sửa cộng tác trong Plan, hiện ở trang public | Tính năng (snapshot) |
| F7-5 | Thẻ Explore theo ảnh 4: menu ⋯ trên ảnh (Share, Clone), tên không dấu tích, mô tả 2 dòng "…", avatar + tên người share, ngày share thay tim/lượt xem, hover ảnh | UI |

## 2. Hiện trạng (đã xác minh trong repo)

- F7-1: panel "Group plan" dùng `z-[500]` làm bottom sheet mobile (`src/modules/planning/ui/plan-place-workspace.tsx:340`); Dialog/Sheet dùng `z-50` (`src/shared/ui/dialog.tsx:20,37`, `src/shared/ui/sheet.tsx:16`); Leaflet tự đặt z-index các pane 400–1000.
- F7-2: hero "Where to next?" ở `src/modules/community/ui/explore/discover.tsx:57`; API `GET /api/v1/public-plans` đã tìm full-text theo title/destination/description qua `q` (docs/03).
- F7-3: `ItineraryItem.notes` và `Day.notes` đã có trong Yjs (`src/modules/planning/domain/yjs-mutations.ts:51,60,125`), đã được materialize, publish (`projector.ts:81,98`) và hiển thị ở trang public (`public-plan-detail.tsx:133,182`). Việc còn lại là giao diện.
- F7-4: Yjs root map `root` chưa có note cấp trip; snapshot `schemaVersion: 1` chỉ có `places`, `days` và schema là `.strict()` (`src/modules/community/domain/validation.ts:77-82`).
- F7-5: thẻ Explore đã có ảnh bìa 16:9 (M9-F5); clone hiện chỉ mở từ trang chi tiết (`clone-plan-dialog.tsx`).

## 3. Quyết định đã chốt

| # | Quyết định |
|---|---|
| N1 | Note chung lưu trong Yjs: `root.notes` (string, tối đa 4.000 ký tự sau trim, rỗng = không có). Quyền sửa giống Plan: OWNER luôn được, MEMBER chỉ khi `planMode = EDIT`; ghi qua Yjs như day notes (lưu khi blur), không thêm REST write. |
| N2 | Không materialize note chung vào bảng quan hệ; không migration. |
| N3 | Snapshot: thêm trường **tùy chọn** `notes: string \| null` ở cấp gốc của `PublicPlanSnapshotV1`, giữ `schemaVersion: 1` để mọi snapshot đã publish vẫn hợp lệ. Projector copy `root.notes` lúc publish/republish (cùng ngữ nghĩa snapshot: đổi sau publish không lên public tới khi republish). Clone ghi lại `notes` vào Yjs của trip mới. |
| N4 | Privacy: note chung là nội dung Plan do owner chủ động publish, giống day/item notes; allowlist chỉ thêm đúng trường này. |
| S1 | Gợi ý điểm đến: 4 điểm đến xuất hiện nhiều nhất trong PublicPlan `PUBLISHED` (so khớp không phân biệt hoa thường), bù bằng danh sách cố định "Đà Nẵng", "Hội An", "Tokyo", "Paris" khi chưa đủ. Bấm gợi ý = tìm với `q` là điểm đến đó. |
| S2 | Bỏ ô destination riêng và lọc `durationDays` khỏi UI Explore. API vẫn giữ tham số (không đổi contract), chỉ UI thôi gửi. |
| C1 | Menu ⋯: "Share" dùng Web Share API (`navigator.share`) nếu có, nếu không thì copy link `/plans/<id>` và báo "Link copied"; "Clone" mở dialog clone có sẵn ngay trên Explore (chọn ngày đi), chưa đăng nhập thì chuyển tới login kèm `callbackUrl` về đúng plan. Menu tự làm, không thêm dependency, đủ bàn phím (Enter/Space mở, ↑↓ chọn, Esc đóng, trả focus). |
| C2 | Thẻ: ảnh 16:9 bo góc, hover ảnh hơi phóng/tối; tên 1 dòng có "…"; mô tả tối đa 2 dòng có "…"; dưới cùng avatar + tên người share bên trái, ngày share bên phải. Không có tim, lượt xem, dấu tích, nút follow. |

## 4. File và kiểm thử

| Việc | File chính | Test |
|---|---|---|
| F7-1 | `plan-place-workspace.tsx` (cô lập stacking context của khu bản đồ/panel, hạ z-index panel); nếu cần `dialog.tsx`/`sheet.tsx` | component test hoặc E2E: mở Manage & share trên Plan ở 390 và 1440, dialog nằm trên cùng (`elementFromPoint`) |
| F7-2 | `discover.tsx` (+ test), `src/app/discover/page.tsx`, service đọc gợi ý trong `src/modules/community/server/public-plan-service.ts` (hàm đọc mới, không route mới) | unit/integration: gợi ý đếm đúng, chỉ PUBLISHED, bù danh sách cố định; component: một ô + nút, chip gợi ý |
| F7-3 | `collaborative-plan-workspace.tsx`, `public-plan-detail.tsx` (+ test) | component: hiển thị/sửa note item, VIEW chỉ đọc |
| F7-4 | Yjs helpers trong `src/modules/planning/domain/**` (+ test), plan UI, `community/domain/{dto,validation,projector}.ts`, `community/server/{public-plan-service,clone-plan-service}.ts`, `public-plan-detail.tsx`, docs 02/03/05/07/11 | unit: set/clear/cắt độ dài, snapshot cũ không có `notes` vẫn parse; integration: publish copy, đổi sau publish không rò, clone giữ note, privacy allowlist; quyền VIEW/EDIT qua realtime giữ như cũ |
| F7-5 | `discover.tsx` (+ test), `clone-plan-dialog.tsx` (dùng lại), có thể `src/shared/ui/` cho menu | component: menu bàn phím, Share fallback copy, Clone mở dialog / chuyển login, cắt dòng, ngày share; E2E Explore bước clone qua menu |

Chung: gates full, integration, E2E; không thêm dependency; không đổi route/API hiện có (chỉ thêm trường snapshot tùy chọn); verifier độc lập trước merge.

## 5. Thứ tự và ước lượng

F7-1 (0,5 h) → F7-4 (3–4 h, đụng snapshot nên làm sớm) → F7-3 (1–2 h) → F7-2 (1,5–2 h) → F7-5 (2–3 h) → verifier → merge. Tổng ~8–12 giờ.

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Đổi snapshot làm hỏng plan đã publish | Trường tùy chọn, giữ `schemaVersion: 1`, test parse snapshot cũ |
| Note chung lộ thông tin riêng ngoài ý muốn | Chỉ lên public khi owner publish/republish; ghi rõ trong panel publication "Trip notes are included" |
| Menu ⋯ tự làm thiếu a11y | Theo mẫu menu button WAI-ARIA, test bàn phím |
| Web Share không có trên desktop | Fallback copy link |
