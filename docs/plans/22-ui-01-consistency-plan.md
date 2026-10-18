# UI-01 — UI/UX consistency plan

- Task family: UI-01 (post-REF-01 maintenance; **not** M9)
- Baseline: `main` @ `63daec4` + `docs/plans-folder` @ `12eade7` (merge trước khi bắt đầu)
- Status: **P0 implemented (T0–T4) on `ui/ui-01-p0`, 2026-10-17; verifier PASS (gates full: typecheck, lint, format, 164 unit, client boundary, build), 1 Major (stale E2E selectors) fixed in `a99f074`. E2E chưa chạy. P1/P2 duyệt lại sau P0.**
- Owner: Orchestrator; thực hiện bởi `frontend` agent theo Task Contract từng task, `verifier` cuối mỗi đợt
- Bằng chứng gốc: review 2026-10-17 trên dev data (3 trip seed, 3 user, 2 public plan), desktop 1440, mobile 390, light/dark. Ảnh chụp local tại `.tripshare/playwright-mcp/ui-*.png` (gitignored).

## 1. Mục tiêu và phạm vi

Làm UI nhất quán và sửa các lỗi UX đã quan sát được, theo 3 đợt độc lập: **P0 nền tảng → P1 trải nghiệm → P2 hoàn thiện**. Chỉ P0 được freeze ngay; P1/P2 được duyệt lại sau khi user xem kết quả P0.

Ngoài phạm vi (giữ nguyên các quyết định đã khóa):

- Prisma schema, migration, API route, DTO, error envelope, permission/privacy/realtime semantics;
- dependency mới trong `package.json`;
- media/file upload hoặc ảnh bìa trip (v1 đã khóa: không upload);
- hạng mục M9/M10, global Dashboard, tính năng mới.

## 2. Gốc rễ (từ khảo sát code)

| Triệu chứng | Gốc rễ |
|---|---|
| 4 kiểu ngày cho cùng một trip (`12–16/11`, `11/12/2026 – 11/16/2026`, `12–16/11/2026`, `Oct 17, 2026, 7:15 PM`) | ~10 formatter `Intl.DateTimeFormat` viết riêng ở 9 file: `trip-directory.tsx`, `expense-dashboard.tsx`, `publication-management.tsx`, `discover.tsx`, `public-plan-detail.tsx`, `trip-overview-data.ts`, `trip-overview-bento.tsx` (2 chỗ), `plan/page.tsx`, `expenses/page.tsx`, `members/page.tsx`, `trips/page.tsx` |
| Tiền `90.400 JPY` trong UI tiếng Anh | `src/shared/money/format-money.ts` cố ý dùng `vi-VN` grouping và `,` thập phân |
| Ngày khoản chi lùi 1 ngày (Machiya 11/11 trước ngày đi 12/11) | `expenseDate` là `timestamptz`; `formatExpenseDate` ép `timeZone: "UTC"` |
| Số đếm tab khác nhau mỗi trang (Plan 7 vs 6, có/không có số) | Mỗi page tự truyền count nó có sẵn vào `createCoreTripNavigation`; Overview đếm itinerary items, Plan đếm places, Members không truyền count nào khác |
| Tab con hiện skeleton "Loading trip overview…" | Chỉ có `src/app/trips/[tripId]/loading.tsx`, áp cho mọi route con |
| Header workspace khác nhau giữa các tab | Plan/Expenses/Members dùng `TripHeader` với `dateRange` và badge tự tính; Overview dùng bento hero |
| Global nav: "Expenses" sáng trên tab Expenses, "My Trips" sáng trên tab khác | Có chủ ý từ UI-R2 (`expenseActive` trong `global-navbar.tsx`) — là quyết định, xem D4 |

## 3. Quyết định (APPROVED 2026-10-17 — cột "Khuyến nghị" là quyết định đã chốt)

| # | Câu hỏi | Khuyến nghị | Phương án khác |
|---|---|---|---|
| D1 | Định dạng ngày | Một module `src/shared/format/date.ts`. Khoảng ngày trip: `12–16 Nov 2026` (khác tháng: `30 Oct – 2 Nov 2026`). Một ngày: `15 Nov 2026`. Thời điểm: `17 Oct 2026, 19:15`. Không dùng dạng số `dd/mm` hay `mm/dd` ở bất kỳ đâu | Dạng số `12/11/2026` (ngắn hơn nhưng mơ hồ với người dùng quốc tế) |
| D2 | Định dạng tiền | `en-US` grouping vì UI là tiếng Anh: `90,400 JPY`, `10,760,000 ₫`, thập phân theo currency precision | Giữ `vi-VN` grouping (`90.400 JPY`) nếu người dùng mục tiêu là người Việt |
| D3 | Ngày khoản chi hiển thị theo múi giờ nào | Múi giờ của người xem (format phía client để tránh hydration mismatch) | Giữ UTC; hoặc sau này lưu theo ngày lịch (cần đổi schema → ngoài UI-01) |
| D4 | Global nav khi đang ở trong một trip | "My Trips" sáng trên mọi tab của trip, kể cả Expenses; picker "Expenses" chỉ là lối tắt mở trip picker | Giữ hành vi UI-R2 hiện tại |
| D5 | Font | **Amended 2026-10-17 (user):** bỏ serif. `--font-display` = Bricolage Grotesque (class `font-display`) cho hero Explore, tên trip, h1 trang, h2 mục, chỉ từ ~20px; `--font-sans` = Plus Jakarta Sans cho body, h3 thẻ/dialog, tên thành viên, label, button; số tiền dùng sans + `tabular-nums`. Xem UI-01-T0 | ~~Serif chỉ cho H1 cấp trang~~ (bản đầu, đã thay) |
| D6 | Ý nghĩa số đếm tab | Plan = số địa điểm, Expenses = số khoản chi, Members = số thành viên; hiện đủ trên mọi tab | Plan = số mục lịch trình |
| D7 | Header workspace | Giữ bento hero ở Overview; thống nhất vị trí Back / Manage & share / tab và badge "Trip owner" giữa 4 tab qua một workspace shell dùng chung trong `src/app/trips/[tripId]/_components/` | Thêm `TripHeader` thu gọn vào cả Overview |
| D8 | Nhận diện trip khi không có ảnh (P1) | Màu + chữ cái theo điểm đến, tính deterministic từ `destination`, dùng cho thumbnail My Trips và cover thẻ Explore | Bỏ khối cover trống ở Explore, giữ icon chung |

## 4. Đợt P0 — nền tảng (FROZEN 2026-10-17)

Thứ tự tuần tự vì các task đụng nhiều file dùng chung: **T0 → T1 → T2 → T3 → T4**.

### UI-01-T0 — Typography (D5 amended)

Task Contract: `docs/agents/tasks/ui-01-t0-typography.md`

- `src/app/layout.tsx`: thay `Be_Vietnam_Pro` + `Lora` bằng `Bricolage_Grotesque` và `Plus_Jakarta_Sans` (variable, subsets `latin` + `vietnamese`) qua `next/font/google`; không thêm package. (Repo không dùng Geist/Geist Mono; yêu cầu "giữ Geist Mono" không áp dụng.)
- `src/app/globals.css`: token theo vai trò `--font-display`, `--font-sans` trong `@theme inline`; body dùng `--font-sans`; xóa `--font-editorial` và `.font-editorial`.
- Thay `font-editorial` và gắn `font-display` theo vị trí (h1 trang, h2 mục ≥ 20px, tên trip, hero Explore, hero auth); h3 đang dùng serif ở Expenses chuyển về sans. Không đổi cấp heading, cấu trúc HTML, copy hay logic.
- Số tiền: thêm `tabular-nums` ở những chỗ hiển thị tiền chưa có.
- Follow-up (user chọn phương án A, 2026-10-17): Plus Jakarta Sans có dấu cách hẹp (~0.17em) → `body { word-spacing: 0.06em }`; tiêu đề thẻ bento nới `letter-spacing` từ `-0.035em` lên `-0.015em`.
- `docs/13-ui-ux-spec.md` §7 Typography và bảng tóm tắt: font, token, font theo vị trí, ngày 2026-10-17.

### UI-01-T1 — Formatter dùng chung (D1, D2, D3)

Task Contract: `docs/agents/tasks/ui-01-t1-formatters.md`

- Thêm `src/shared/format/date.ts` (+ unit test) cho calendar date range, calendar date, timestamp. Dùng `YYYY-MM-DD` làm input cho ngày lịch, không qua `Date` ở UTC midnight.
- Cập nhật `src/shared/money/format-money.ts` theo D2.
- Thay mọi formatter cục bộ ở các file liệt kê trong §2 bằng module chung; xóa `formatTripDates` riêng của `trip-directory.tsx` hoặc biến nó thành re-export.
- Ngày khoản chi theo D3.
- Test phải cập nhật: `format-money.test.ts`, `expense-dashboard.test.tsx`, `trip-directory.test.ts`, `trip-overview-bento.test.tsx`, `trip-overview-data.test.ts`; E2E `expense-flow.spec.ts` ~~có 5 chuỗi số tiền/ngày~~ — kiểm lại khi làm T1: mọi số tiền < 1.000 và không assert ngày, nên không cần đổi.

### UI-01-T2 — Workspace shell nhất quán (D6, D7)

Task Contract: `docs/agents/tasks/ui-01-t2-workspace-shell.md`

- Một server helper ở tầng composition (`src/app/trips/[tripId]/_components/`) đọc đủ count (places, expenses, members) qua các entrypoint `@/modules/*/server`, để không module nào import module xếp cao hơn.
- 4 page dùng chung helper này cho tab count, badge owner và vị trí Back / Manage & share.
- Thêm `loading.tsx` riêng cho `plan/`, `expenses/`, `members/` khớp layout từng tab; giữ skeleton bento cho Overview.

### UI-01-T3 — Global nav trong trip (D4)

Task Contract: `docs/agents/tasks/ui-01-t3-global-nav.md`

- Điều chỉnh `src/shared/layout/global-navbar.tsx` (+ test) theo D4. Shared layout: task này là owner duy nhất của `shared/layout/**` trong đợt P0.

### UI-01-T4 — Sửa lỗi lẻ

Task Contract: `docs/agents/tasks/ui-01-t4-small-fixes.md`

- Explore: tách empty state "chưa có plan nào" (gợi ý chia sẻ trip) khỏi "lọc không ra kết quả" (mới có Clear filters).
- Manage trip dialog: focus ban đầu vào phần tử an toàn; hiện chế độ chỉnh sửa hiện tại (Everyone can edit / View-only) dạng segmented control; tách "Delete trip" vào vùng nguy hiểm riêng; badge "Not shared" không xuống dòng.
- Ẩn `::-ms-reveal` / `::-ms-clear` cho ô mật khẩu (Edge hiện 2 icon con mắt).
- Favicon: `src/app/icon.svg` từ `public/brand/tripshare-logo.svg` (theo file convention của Next 16 — đọc `node_modules/next/dist/docs/` trước).
- `src/shared/layout/brand.tsx`: aria-label theo đích của link ("TripShare home") thay vì "TripShare — My Trips" trên trang chưa đăng nhập.

### Tiêu chí hoàn thành P0

- Mọi ngày/tiền trên Overview, Plan, Expenses, Members, My Trips, Explore, public detail, Manage dialog hiển thị theo D1/D2; không còn `Intl.DateTimeFormat` cục bộ ngoài `src/shared/format/`.
- 4 tab hiển thị cùng bộ count và cùng vị trí header/badge; tab con không còn nháy skeleton Overview.
- Không đổi API/DTO/schema; `node scripts/check-client-boundary.mjs` vẫn `0 server leak(s)`.

## 5. Đợt P1 — trải nghiệm (bắt đầu 2026-10-18 theo yêu cầu user)

Task Contracts: `docs/agents/tasks/ui-01-p1-contracts.md` (T5 Expenses, T6 destination identity, T7 Overview, T8 Plan connecting state, T9 publication/public detail), làm tuần tự trên `ui/ui-01-p1`.

**D9 (DECIDED 2026-10-18, Orchestrator theo ủy quyền của user):** không hiện lịch trình read-only từ SQL read model khi đang kết nối; T8 chỉ làm một chỉ báo + skeleton.


1. ~~Typography theo D5~~ — đã chuyển lên P0 thành UI-01-T0.
2. Expenses: "View split" thành nút mở rộng trên cùng hàng; trên mobile đưa Suggested transfers / Group balances lên trước danh sách; ba thẻ tổng kết gọn hơn trên mobile.
3. Nhận diện trip theo D8 cho My Trips và Explore.
4. Overview: trip đang diễn ra hiện "Day 3 of 6" thay vì vòng "On the road"; Recent expenses dùng icon category thay avatar chữ cái; tên khoản chi không cắt quá sớm.
5. Plan khi realtime đang kết nối: một chỉ báo duy nhất và skeleton danh sách ngày. Việc hiển thị lịch trình read-only từ SQL read model trong lúc chờ là thay đổi hành vi → cần quyết định riêng, đối chiếu `docs/07-realtime-sync.md`.
6. Sau khi publish: link "View public page" trong Manage dialog; public detail bỏ nhãn "ITINERARY" lặp lại ở mỗi ngày, bỏ một trong ba danh sách địa điểm trùng, map sticky trên desktop.

## 6. Đợt P2 — hoàn thiện

Task Contracts: `docs/agents/tasks/ui-01-p2-contracts.md` (T10 polish/a11y, T11 cleanup). User ủy quyền (2026-10-18) cho Orchestrator tự làm P1–P2 và tự quyết theo khuyến nghị; các quyết định đó ghi trong file contract.

Thêm từ quá trình làm P0:

- `src/app/trips/[tripId]/error.tsx` có copy riêng của Overview ("Could not load the trip overview") nhưng áp cho mọi tab (T2).
- Publication panel: "Shared on 17 Oct 2026, 19:15" bị ngắt dòng giữa "Shared" và "on" ở desktop (T4).
- `/favicon.ico` gọi trực tiếp vẫn 404 (trình duyệt dùng `/icon.svg` qua `<link rel="icon">` nên không gọi); chỉ ảnh hưởng client không đọc thẻ link (T4).
- Trang `ui-kit` còn ngày mẫu viết cứng kiểu Mỹ ("Mar 12, 2027") (T1).
- Thẻ Explore tính "Shared …" theo ngày UTC, trang chi tiết theo giờ người xem; lệch tối đa 1 ngày với plan publish 0h–7h giờ Việt Nam. **User quyết định (2026-10-18): giữ nguyên** vì người dùng chủ yếu ở Việt Nam và ảnh hưởng nhỏ. Nếu sửa sau: tính theo `Asia/Ho_Chi_Minh` cố định ở server.
- Từ verifier P0 (Minor, chưa làm): bỏ `tripOverviewAccess` không còn dùng và prop `active` của `ExpenseTripPicker`; thêm test navbar cho `/trips/<id>` và picker mobile; `loadTripWorkspaceCounts` tải cả danh sách expenses chỉ để đếm; `icon.svg` còn metadata C2PA (9 KB).

- Hero card Overview: chấm trang trí đè chữ, nửa vòng tròn cam bị cắt mép.
- Mobile: tab bar có dấu hiệu cuộn ngang (fade/mask) khi bị tràn.
- Dark mode: tương phản chữ "Trip" của logo.
- A11y: marker bản đồ có accessible name là tên địa điểm; "Your group" không đọc tên hai lần.
- Kiểm tra lại cảnh báo hydration `caret-color` ở Explore trên trình duyệt không automation; chỉ sửa nếu tái hiện được.

## 7. Thực hiện và kiểm chứng

- Mỗi task là một Task Contract cho `frontend` agent (allowed files theo §4–§6), làm tuần tự trên nhánh `ui/ui-01-p0` (P1, P2 nhánh riêng sau). Không sửa `prisma/**`, `src/modules/*/server/**` logic, `package.json`.
- Mỗi task: skill `gates` mode `full`; test cập nhật kèm code, không xóa assertion để cho qua.
- Cuối mỗi đợt: `verifier` review diff; ảnh chụp trước/sau bằng Playwright MCP cho các màn hình bị đụng ở 1440 và 390, light và dark, lưu ở `.tripshare/playwright-mcp/` (không commit).
- `test:integration` chỉ khi đụng server; `test:e2e` chỉ khi user duyệt (truncate bảng `User` của DB test). **User quyết định (2026-10-18): chạy `test:e2e` một lượt sau khi xong toàn bộ UI-01 (P0–P2), không chạy sau từng đợt.** ~~`expense-flow.spec.ts` chắc chắn phải cập nhật ở T1~~ (sai, xem T1). Thực tế T4 làm hỏng `trip-flow.spec.ts` và `plan-flow.spec.ts` (nút plan-mode đổi tên); đã sửa ở `a99f074`.

## 8. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Đổi format tiền/ngày làm hỏng E2E và unit test dựa trên chuỗi | Liệt kê sẵn ở T1; cập nhật trong cùng commit |
| Format theo múi giờ người xem gây hydration mismatch | Format timestamp phía client hoặc render ngày qua client component nhỏ |
| Workspace shell vô tình làm module thấp import module cao | Helper đặt ở `src/app/**/_components`; ESLint boundaries chặn phần còn lại |
| P1 kéo dài thành redesign | P1/P2 chỉ freeze sau khi user xem kết quả P0 |
