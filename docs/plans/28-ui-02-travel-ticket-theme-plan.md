# UI-02 — Theme "Travel ticket", landing page và đăng nhập dạng popup

- Task family: UI-02. Thay đổi giao diện toàn app + tính năng mới (landing, login popup).
- Status: **FROZEN 2026-10-23** — user chốt D1–D4 và Q1–Q4 theo khuyến nghị. **D4 sửa 2026-10-23:** user yêu cầu bắt đầu ngay; làm trên nhánh `ui/ui-02-travel-ticket`, **không merge vào `main` trước khi M9 release** (trừ khi user quyết khác).
- **Tiến độ 2026-10-23** (nhánh `ui/ui-02-travel-ticket`, chưa commit): T1–T9 đã code; còn V1 (kiểm tra trên app chạy thật) và phần còn lại của D1.
  - Kiểm chứng đã chạy: `typecheck` (tsc trên toàn repo trừ `.next/` cũ — `.next/types` còn trỏ tới `src/app/page.tsx` đã xoá, tự sinh lại khi Next chạy) exit 0; `lint` exit 0; `format:check` pass; `test:unit` 63 file / 403 test pass (thêm test tương phản WCAG cho token, landing, popup); `check-client-boundary` 0 leak; exception 1 mỗi file.
  - **Sửa 2026-10-24:** ghi chú cũ "Windows Application Control chặn `next-swc`" là sai. Chỉ sandbox của agent chặn file native; chạy ngoài sandbox thì `corepack pnpm build` exit 0 và `corepack pnpm dev` phục vụ `/` (200) và `/abc` (404). Chưa chạy `test:e2e`, `test:integration`.
  - Ngoại lệ hex còn lại (có lý do): màu route Leaflet (`trip-overview-map.tsx`, `place-map.tsx`) vì Leaflet nhận màu literal; `DESTINATION_TONES` (`destination-mark.tsx`) là swatch thương hiệu cố định, test so giá trị.
  - **Lượt 3 (2026-10-24, theo canvas https://claude.ai/artifact/TkAtgNLgCUua2FLJSuzbiH):** Explore, Public plan, Plan editor, Members, Profile; form New trip, Add expense, Manage & share, Add place, Clone, Invite, Forgot/Reset password; 404 "Off the map." (`src/app/not-found.tsx`, `src/app/_components/off-the-map.tsx`).
    - Manage & share: 4 mục luôn hiện, cột trái chỉ cuộn tới mục (không dùng tab như canvas) để E2E vẫn bấm thẳng nhóm "Plan editing" và phần chia sẻ sau khi mở popup. Xoá trip giữ dialog xác nhận cũ, không thêm bước gõ tên trip.
    - Trang nhận lời mời không có tên/ngày trip: chưa có API xem trước theo token (cần đổi backend).
    - Form Add expense tính số lẻ bằng `currencyFractionDigits` (`src/shared/money/format-money.ts`, dùng `Intl`) thay vì `expenses/domain/money`, vì file đó kéo Prisma client vào bundle trình duyệt.
  - **Quyết định user 2026-10-24:** bỏ chip "Planned by N friends" (không đổi DTO công khai); rating "★ 4.8 · 3 comments" chỉ có trên canvas, không code; bỏ KRW khỏi form tạo trip (Expenses chỉ hỗ trợ VND/JPY/USD/EUR).
  - **User yêu cầu 2026-10-24:** `/` luôn là landing (đã đăng nhập thì nút thành "My Trips"); đăng xuất về `/`; `/login`, `/register` mở trực tiếp hoặc do bị chuyển hướng thì hiện landing kèm popup, đóng popup về `/`. Dữ liệu demo cho dev: `node scripts/seed-sample-plans.mjs --confirm=tripshare_dev` rồi `node scripts/seed-ui-demo.mjs --confirm=tripshare_dev` (trip theo ngày hôm nay cho `ui-review@example.com`, thêm ảnh nền cho plan công khai chưa có).
  - **Quyết định user 2026-10-24:** gộp UI-02 vào `main` trước M9 V1 (thay D4 "sau M9 release"): gộp `main` vào nhánh, chạy đủ gate kể cả build, integration, E2E, rồi mới gộp vào `main`. V1, D1, R1 làm trên bản đã gộp.
  - Khác plan: popup đặt trong layout riêng `src/app/(landing)/` (slot `@modal`) thay vì ở `src/app/` → không phải sửa `src/app/layout.tsx` cho slot. **Cập nhật 2026-10-24:** slot chặn `/login`, `/register` khi điều hướng mềm từ **mọi** trang (Explore, sau verify/reset…); `src/app/(landing)/default.tsx` hiện landing phía sau popup. Mở trực tiếp hoặc bị chuyển hướng thì `src/app/(auth)/login|register/page.tsx` dựng landing + cùng popup; đóng popup về `/`.
- Owner: Orchestrator. Thực hiện bởi `frontend` agent theo Task Contract; `verifier` cuối đợt.
- Nguồn thiết kế: prototype C "Travel ticket" trên canvas https://claude.ai/artifact/AaTfiYJRs4rid9FdUHyhUz (artboard `Ticket.dc.html`). Prototype A, B chỉ để tham khảo.
- Nhãn: **[Đã xác minh trong repo]** = đọc trực tiếp ở `main` @ `2ce31f4`; **[Khuyến nghị]** = đề xuất của Orchestrator; **cần xác minh** = phải đọc tài liệu Next 16 trong `node_modules/next/dist/docs/` trước khi code.

## 1. Mục tiêu và phạm vi

**Mục tiêu:** toàn app dùng chung ngôn ngữ hình ảnh của prototype C: nền giấy kem, chữ navy, nút xanh, coral làm điểm nhấn, chữ display condensed, vài motif vé/hóa đơn/bảng giờ. Có landing page cho khách chưa đăng nhập; đăng nhập/đăng ký mở dạng popup trên landing.

**Trong phạm vi:**

- token màu, bo góc, font (light + dark "vé đêm");
- logo (icon tô phẳng) và wordmark;
- primitive UI: Button, Input, Card, Dialog, Sheet, Badge;
- global navbar và page container;
- quét toàn bộ màn hình bỏ màu viết cứng, áp token mới;
- 3 điểm nhấn motif: thẻ trip = vé, settle-up = hóa đơn, lịch trình ngày (chỉ đọc) = bảng giờ khởi hành;
- landing page ở `/` cho khách chưa đăng nhập;
- login/register dạng popup (intercepting route), giữ trang `/login`, `/register` đầy đủ làm fallback;
- trang auth còn lại (forgot/reset/verify) restyle theo theme mới;
- cập nhật `ui-kit`, tài liệu design system.

**Ngoài phạm vi:** đổi logic auth, session, NextAuth config; đổi API/DTO/Prisma; thiết kế lại bố cục Plan editor (realtime) — Plan chỉ nhận token mới; tính năng mới khác; thêm dependency.

## 2. Hiện trạng (khảo sát chỉ đọc, 2026-10-23)

[Đã xác minh trong repo]

- **Bảng màu và font của prototype C trùng với theme hiện tại.** `src/app/globals.css:3-37` đã có `#204ecf` (primary), `#f26749` / `#c14530` (coral), `#ea9836` (yellow), `#fcded6` (sand), nền light `#fff9f6`, nền dark `#131b2d`. Font Bricolage Grotesque + Plus Jakarta Sans nạp ở `src/app/layout.tsx:10-19`. → Việc đổi theme là **đổi vai trò màu**, không đổi bảng màu.
- Token dùng `light-dark()` + `:root[data-theme]`; người dùng chọn System/Light/Dark ở `src/modules/identity/ui/account-controls.tsx` (localStorage `tripshare-theme`, script chống nháy ở `layout.tsx:33-38`).
- Khác biệt chính so với C:
  - `--surface-muted` `#f2f5ff`, `--surface-raised` `#e6ecfc`, `--border` `#dce3f2` ngả xanh (C ngả ấm: giấy/cát);
  - `--text` light `#202940` (C dùng navy `#131b2d`);
  - bo góc nhỏ: `--radius-control` 0.5rem, `--radius-card` 0.625rem, `--radius-card-lg` 0.875rem (C: nút 14px, thẻ 24px);
  - navbar: thanh viên thuốc có viền + `backdrop-blur`, item active là pill xanh, nút "New Trip" viền vàng (`src/shared/layout/global-navbar.tsx:44-45,84-88,129-149`). C: thanh phẳng, link chữ, một nút chính;
  - wordmark: "Trip" `fill-primary`, "Share" `--accent-coral` (`src/shared/layout/brand-wordmark.tsx:73-81`);
  - logo icon `public/brand/tripshare-logo.svg` dùng gradient `#2160E8 → #8A5C9E → #FF6035`.
- Mức dùng token: `rounded-control` 82 chỗ, `rounded-card` 37, `bg-surface-muted` 59, `font-display` 31, `bg-yellow` 13, `backdrop-blur` 3. 89 file `.tsx` (không tính test).
- Màu viết cứng (hex) còn ở 9 file: `trip-overview-bento.tsx`, `trip-overview-map.tsx`, `trip-overview-styles.tsx`, `ui-kit/page.tsx`, `public-plan-detail.tsx`, `place-map.tsx`, `global-navbar.tsx`, `button.tsx`, `destination-mark.tsx`.
- Không có test ảnh chụp (`toHaveScreenshot`/snapshot). Test unit kiểm class/màu: `brand.test.tsx`, `global-navbar.test.tsx`, `button.test.tsx`; `globals-css.test.ts` kiểm vị trí `border-color` trong `@layer base` (phải giữ).
- `src/app/page.tsx` hiện redirect: có user → `/discover`, không → `/login`.
- `/login` là đích của nhiều chỗ: `src/auth.ts:63` (`pages.signIn`, `pages.error`), `current-user.ts:16,21`, `invites/accept/page.tsx:22`, `clone-plan-dialog.tsx:58`, `plan-card-menu.tsx:126`, `expense-trip-picker.tsx:60`, `auth-forms.tsx:392,448,652`. Form `LoginForm`/`RegisterForm` (`src/modules/identity/ui/auth-forms.tsx`) độc lập với khung `AuthShell` (`auth-shell.tsx`, 51 dòng) → dùng lại được trong popup.
- Settle-up đã có `reduction` (số lần chuyển trước/sau rút gọn, FEAT-01) ở `src/modules/expenses/ui/settle-up.tsx:61` → con dấu "Settled in N, not M" dùng **dữ liệu thật**.
- `next/font` hỗ trợ `axes` cho font biến thiên (`node_modules/next/dist/docs/01-app/03-api-reference/02-components/font.md:160`) → có thể nạp trục `wdth` của Bricolage để có chữ condensed.

## 3. Quyết định

### 3.1 Đã chốt (user, 2026-10-23)

| # | Quyết định |
|---|---|
| D1 | **Giữ dark mode**, làm bản "vé đêm": nền navy, chữ màu giấy, mặt phụ navy nhạt; giữ lựa chọn System/Light/Dark như hiện tại. |
| D2 | **Logo giữ hình, tô phẳng**: bỏ gradient, icon dùng navy + coral; wordmark "Trip" = màu chữ chính (navy / giấy ở dark), "Share" = coral chữ (`#c14530` light, `#f26749` dark). |
| D3 | **Re-skin + 3 điểm nhấn**: token, navbar, nút, logo, form, dialog cho toàn app; motif vé ở thẻ trip, hóa đơn ở settle-up, bảng giờ ở lịch trình chỉ đọc. Kèm landing + popup login. |
| D4 | **Viết plan ngay, làm sau M9.** Plan freeze trước; bắt đầu code khi M9 release xong. |

### 3.2 Đã chốt (user đồng ý theo khuyến nghị, 2026-10-23)

| # | Câu hỏi | Khuyến nghị |
|---|---|---|
| Q1 | Ảnh landing: dùng ảnh CC BY/public domain từ Wikimedia (cần credit ở footer, như prototype) hay ảnh do user cung cấp? | Dùng 5 ảnh Wikimedia đã chọn trong prototype (giấy phép cho dùng thương mại, credit ở footer); thay bằng ảnh riêng khi có. Lưu ở `public/landing/`, tối ưu bằng `next/image`. |
| Q2 | Nội dung demo trên vé ở landing (điểm đến, lịch trình mẫu) lấy từ đâu? | Nội dung tĩnh, biên tập sẵn trong code (5 điểm đến, như prototype). Không gọi API ở landing → không thêm tải DB, không lộ dữ liệu user. |
| Q3 | Ngôn ngữ landing | Tiếng Anh, khớp app. |
| Q4 | "Start a trip" trên landing mở popup đăng ký hay đăng nhập? | Mở popup **đăng ký**; "Sign in" mở popup **đăng nhập**; hai popup chuyển qua lại được. |

## 4. Thiết kế chi tiết

### 4.1 Token (UI-02-T1)

Giữ tên token cũ để không phải sửa ~200 class; chỉ đổi giá trị và thêm vài token mới. Mọi cặp chữ/nền phải đạt WCAG AA (4.5:1 chữ thường, 3:1 chữ ≥ 24px và viền control).

| Token | Light hiện tại → mới | Dark hiện tại → mới |
|---|---|---|
| `--background` | `#fff9f6` (giữ) | `#131b2d` (giữ) |
| `--surface` | `#ffffff` (giữ) | `#1d2940` (giữ) |
| `--surface-muted` | `#f2f5ff` → giấy ấm, ví dụ `#fbefe9` | `#202f4c` (giữ) |
| `--surface-raised` | `#e6ecfc` → cát `#fcded6` | `#2a3b5b` (giữ) |
| `--text` | `#202940` → navy `#131b2d` | `#f6f4f3` → giấy `#fff9f6` |
| `--text-secondary`, `--text-muted` | chỉnh ấm nhẹ, giữ ≥ 4.5:1 trên `--surface-muted` | giữ |
| `--border`, `--border-strong` | xanh xám → ấm (ví dụ `#ecdcd4`, `#b9a69c`), `--border-strong` ≥ 3:1 với nền | giữ |
| `--primary*` | giữ (`#204ecf`) | giữ |
| `--radius-control` | 0.5rem → 0.875rem (14px) | — |
| `--radius-card` / `--radius-card-lg` | 0.625/0.875rem → 1rem / 1.5rem | — |

Token mới:

- `--ink` (chữ display, = `--text`), `--paper` (= `--background`);
- `--stamp` = `--accent-coral-text` (con dấu, nhấn chữ);
- `--board`, `--board-foreground`, `--board-accent`: bảng giờ khởi hành. Light: `#131b2d` / `#fff9f6` / `#ea9836`. Dark: `#0d1424` / `#fff9f6` / `#ea9836` (tối hơn nền để vẫn nổi);
- `--perforation`: màu lỗ đục trên vé (= `--background` của mặt đặt vé).

Font: thêm `axes: ["wdth", "opsz"]` cho `Bricolage_Grotesque` (**cần xác minh** subset `vietnamese` còn đúng khi bật axes, và đo dung lượng font tăng bao nhiêu); thêm utility `font-condensed` (`font-stretch: 75%`) cho số giờ, tên thành phố trên vé.

Giá trị cuối cùng do T1 chốt bằng phép đo tương phản; bảng trên là điểm xuất phát. Thêm unit test tính tương phản cho các cặp token quan trọng (đọc trực tiếp `globals.css`, không thêm dependency).

### 4.2 Logo (UI-02-T2)

- `public/brand/tripshare-logo.svg`: giữ path, bỏ `<linearGradient>`; phần xanh → navy `#131b2d`, phần cam → coral `#f26749`. Vì logo là file `<img>` nên **không** đổi màu theo dark mode → tạo thêm bản dark (`tripshare-logo-dark.svg`: giấy + coral) và chọn theo theme, **hoặc** chuyển icon sang SVG inline dùng token như `BrandWordmark`. [Khuyến nghị] SVG inline (một nguồn, tự theo theme).
- `src/app/icon.svg` (favicon): cùng màu phẳng.
- `BrandWordmark`: "Trip" `fill-foreground`, "Share" `fill-[var(--stamp)]`.
- Sửa `brand.test.tsx` theo class mới.

### 4.3 Primitive (UI-02-T3)

- **Button** (`src/shared/ui/button.tsx`): bo 14px; hover nhấc `-translate-y-0.5`, active nhấn; giữ min-height 44px (`default`) để mật độ app không đổi; `lg` = 52px dùng cho landing và dialog.
  - `primary`: nền xanh (giữ);
  - `secondary`: thành nút viền 2px màu chữ (`inset ring`), nền trong — kiểu "Sign in" của C;
  - `outline`: gộp với `secondary` hoặc giữ viền xanh; chốt trong T3 sau khi xem chỗ dùng;
  - `accent` (vàng): chỉ còn cho trạng thái "Voting"/nhấn phụ, không dùng cho hành động chính;
  - `destructive`: giữ.
  - `prefers-reduced-motion`: bỏ chuyển động nhấc.
- **Input**: viền 2px `--border-strong`, bo 12px, focus = viền xanh + ring `--primary-soft`.
- **Card**: bo `--radius-card`, nền `--surface`; bỏ shadow lúc nghỉ, chỉ giữ ở thứ nổi (menu, dialog).
- **Dialog / Sheet**: bo 24px, scrim navy 66%, animation "pop" ngắn; giữ toàn bộ hành vi Radix (focus trap, Esc).
- **Badge**: thêm biến thể `confirmed` (navy nhạt) và `voting` (vàng) cho bảng giờ.
- Cập nhật `src/app/ui-kit/page.tsx` hiển thị đủ biến thể ở light và dark.

### 4.4 Navbar (UI-02-T4)

Theo thanh nav của C: phẳng, không pill container, không blur.

- Nền `--background` đặc (bỏ `bg-background/95 backdrop-blur`), viền dưới chỉ hiện khi đã cuộn (hoặc bỏ hẳn).
- Trái: logo + wordmark. Giữa: link chữ "Explore", "My Trips", picker "Expenses"; hover nền `--surface-raised` bo 12px; **active** = chữ đậm + gạch chân dày 3px màu `--stamp` (không còn pill xanh), giữ `aria-current="page"`.
- Phải: nút **primary** "+ New Trip" (thay viền vàng), avatar.
- Mobile: Sheet giữ nguyên hành vi, đổi style theo primitive mới.
- Sửa `global-navbar.test.tsx` (class active, nút New Trip). Giữ nguyên logic `isActive`.

### 4.5 Quét toàn app (UI-02-T5)

- Thay 9 file hex viết cứng bằng token (bản đồ marker giữ màu xanh/coral nhưng đọc từ token).
- Rà 13 chỗ `bg-yellow`: hành động chính → `primary`; trạng thái → badge.
- Rà `rounded-full` (30 chỗ): giữ cho avatar/chấm/chip; nút thường về `rounded-control`.
- Tiêu đề trang (`font-display`) to hơn, tracking chặt hơn theo C; không đổi cấp heading.
- Màn hình: discover, trips list, trip overview, plan (chỉ token), expenses, members, profile, public plan, invites, error pages.

### 4.6 Ba điểm nhấn motif (UI-02-T6)

1. **Thẻ trip = vé** (`src/modules/trips/ui/directory/trip-directory.tsx`): ảnh bìa trên, tên điểm đến chữ condensed to, ngày đi/về, cuống bên phải có hàng lỗ đục + avatar thành viên. Không có điểm đi (trip không lưu "From"), nên vé chỉ có "To". Mobile: cuống xuống dưới.
2. **Settle-up = hóa đơn** (`src/modules/expenses/ui/settle-up.tsx`): khối giấy trắng, mép răng cưa (SVG), danh sách chuyển khoản, con dấu xoay "Settled in N, not M" lấy từ `reduction` thật; chỉ hiện con dấu khi `reduction` cho thấy có rút gọn. Giữ nguyên checklist "mark paid" và thông báo `aria-live`.
3. **Lịch trình chỉ đọc = bảng giờ** (`public-plan-detail.tsx` và phần preview lịch trình ở trip overview): nền `--board`, giờ chữ condensed màu `--board-accent`, tên điểm màu giấy. **Không** áp vào Plan editor realtime.

Animation (lật bảng, đóng dấu) ngắn, chỉ transform/opacity, có fallback `prefers-reduced-motion`.

### 4.7 Landing page (UI-02-T7)

- `src/app/page.tsx`: có user → `redirect("/discover")` (giữ); không có user → render landing. Lỗi khi resolve user → coi như khách (giữ hành vi hiện tại).
- Component ở `src/app/_components/landing/` (lớp composition, vì landing gộp nhiều module về mặt nội dung nhưng **không gọi server module nào**, theo Q2).
- Section theo prototype C: hero + vé chọn điểm đến (5 điểm đến tĩnh, chỉnh số người/số đêm) → bảng giờ ngày đầu (đổi theo điểm đến) → hóa đơn mẫu → "Postcards" plan cộng đồng mẫu → CTA "Boarding now" → footer có credit ảnh.
- Phần tương tác là client component nhỏ; phần còn lại là server component. Ảnh qua `next/image` với `sizes`, ảnh hero `priority`.
- Responsive 390 / 768 / 1440; không cuộn ngang; mỗi section có heading; `h1` duy nhất.
- Metadata: title/description cho trang chủ.

### 4.8 Login/Register dạng popup (UI-02-T8)

**Cần xác minh** trước khi code: đọc tài liệu parallel routes + intercepting routes của Next 16 trong `node_modules/next/dist/docs/`.

- Thêm slot `@modal` ở `src/app/` với `default.tsx` trả `null`, và `@modal/(.)login/page.tsx`, `@modal/(.)register/page.tsx` render `LoginForm`/`RegisterForm` trong Dialog kiểu vé (cuống xanh bên trái như prototype).
- Điều hướng **mềm** tới `/login` (bấm Link trên landing) → popup trên landing. Điều hướng **cứng** (gõ URL, redirect server từ NextAuth, `current-user.ts`, link email) → trang `/login` đầy đủ như hiện tại (restyle theo theme mới). Nhờ vậy mọi chỗ đang trỏ tới `/login` ở §2 **không phải đổi**.
- Đóng popup: nút X, Esc, bấm scrim → `router.back()`. Đăng nhập thành công: form đã `router.push(redirectTo)` → slot phải đóng; cần catch-all `@modal/[...rest]/page.tsx` trả `null` hoặc tương đương (**cần xác minh** cách Next 16 xử lý slot khi điều hướng mềm).
- `callbackUrl` giữ nguyên qua popup (mặc định `/discover` từ landing).
- "Forgot password?", "Resend verification" trong popup dẫn tới trang đầy đủ.
- Không đổi `auth-forms.tsx` ngoài phần trình bày nếu cần; không đổi `src/auth.ts`.

### 4.9 Trang auth đầy đủ (UI-02-T9)

`AuthShell` restyle theo dialog vé (cuống trái xanh + form phải; mobile một cột). Áp cho login, register, forgot, reset, verify-email.

## 5. Task, thứ tự, quyền sở hữu file

| ID | Việc | Phụ thuộc | File sở hữu (độc quyền trong lúc làm) |
|---|---|---|---|
| UI-02-T0 | Freeze plan, chốt Q1–Q4, viết Task Contract | M9 xong | `docs/plans/28-*`, `docs/agents/tasks/ui-02-*` |
| UI-02-T1 | Token + font + test tương phản | T0 | `src/app/globals.css`, `src/app/globals-css.test.ts`, `src/app/layout.tsx` (chỉ phần font) |
| UI-02-T2 | Logo + wordmark + favicon | T1 | `public/brand/*`, `src/app/icon.svg`, `src/shared/layout/brand*.tsx` |
| UI-02-T3 | Primitive + ui-kit | T1 | `src/shared/ui/{button,input,card,dialog,sheet,badge}.tsx` + test, `src/app/ui-kit/page.tsx` |
| UI-02-T4 | Navbar | T2, T3 | `src/shared/layout/global-navbar.tsx` + test, `page-container.tsx`, `expense-trip-picker.tsx` (style) |
| UI-02-T5 | Quét toàn app | T3, T4 | các file màn hình trong `src/modules/*/ui/**`, `src/app/**` **trừ** file của T6–T9 |
| UI-02-T6 | 3 motif | T3 | `trip-directory.tsx`, `settle-up.tsx`, `public-plan-detail.tsx`, phần lịch trình trong `src/app/trips/[tripId]/_components/overview/*` + test liên quan |
| UI-02-T7 | Landing | T2, T3 | `src/app/page.tsx`, `src/app/_components/landing/**`, `public/landing/**` |
| UI-02-T8 | Popup auth | T3, T7 | `src/app/@modal/**`, `src/app/layout.tsx` (nhận slot) |
| UI-02-T9 | Trang auth đầy đủ | T3 | `src/modules/identity/ui/auth-shell.tsx`, `src/app/(auth)/**` (chỉ trình bày) |
| UI-02-V1 | Verifier | T1–T9 | chỉ đọc |
| UI-02-D1 | Tài liệu | V1 | `docs/ui/tripshare-design-system.html`, `docs/13-ui-ux-spec.md`, `docs/ui/component-map.md`, `AGENTS.md` (dòng milestone) |

Thứ tự: T1 → (T2 ∥ T3) → T4 → (T5 ∥ T6 ∥ T7 ∥ T9) → T8 → V1 → D1. T5, T6, T7, T9 có file rời nhau nên làm song song được (worktree riêng). `src/app/layout.tsx` có hai owner theo thời điểm (T1 rồi T8), không chồng nhau.

## 6. Kiểm chứng

Mỗi task: skill `gates` (typecheck, lint, format, unit, client boundary, đếm exception). Riêng:

- T1: test tương phản pass cho mọi cặp light + dark.
- T7, T8: `build`; E2E mới (Playwright) — landing → bấm "Sign in" → popup → đăng nhập → tới `/discover`; mở thẳng `/login` → trang đầy đủ; Esc đóng popup. Trước `test:e2e` chạy `node scripts/check-test-db.mjs`.
- V1:
  - `test:integration` và toàn bộ `test:e2e` (các test hiện có tìm theo role/text, phải vẫn pass);
  - chụp màn hình mọi route ở 1440 / 768 / 390, light và dark;
  - `impeccable` audit (a11y, responsive) cho landing, trips, expenses, public plan;
  - `design-taste-frontend` inspector cho landing (0 FAIL);
  - kiểm bàn phím: popup trap focus, Esc, trả focus; navbar Tab đúng thứ tự.

## 7. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Tương phản dark mode tụt khi đổi màu ấm | Test tương phản tự động ở T1; V1 chụp dark mọi route |
| Slot `@modal` không đóng sau khi đăng nhập / điều hướng | Xác minh docs Next 16 trước; catch-all `null`; E2E riêng |
| Popup che mất luồng redirect của NextAuth | Popup chỉ cho điều hướng mềm; redirect server luôn ra trang đầy đủ |
| Đổi bo góc/khoảng cách làm vỡ layout mật độ cao (Plan, Expenses) | Giữ min-height control 44px; Plan chỉ đổi token; V1 so ảnh trước/sau |
| Font tăng dung lượng khi bật trục `wdth` | Đo trong T1; nếu tăng nhiều, chỉ dùng condensed ở landing (nạp riêng) |
| Ảnh CC BY thiếu credit | Footer credit bắt buộc; danh sách nguồn trong `public/landing/CREDITS.md` |
| Sửa token ảnh hưởng mọi màn hình cùng lúc | T1 tách riêng, merge trước; T5 rà từng màn |

## 8. Tiêu chí hoàn thành

- Không còn mã màu hex viết cứng trong `src/**/*.tsx` ngoài nội dung landing tĩnh đã ghi lý do.
- Landing ở `/` cho khách; popup login/register chạy bằng điều hướng mềm; `/login` và `/register` vẫn chạy đầy đủ.
- Light và dark đạt AA; gates, integration, E2E pass với lệnh và kết quả được ghi.
- Tài liệu design system cập nhật theo token mới.
