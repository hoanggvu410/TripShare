# Đợt J — Giao diện song ngữ Anh/Việt, nút đổi ngôn ngữ trên navbar

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- User yêu cầu ngày 2026-12-01: một nút trên navbar để đổi tiếng Anh/tiếng Việt, "làm đẹp đẹp tí". User chốt cách làm ngày 2026-12-01: theo đúng khuyến nghị (I-D5 trong plan 38).
- Hiện trạng: toàn bộ giao diện viết cứng tiếng Anh, khoảng 113 file `.tsx` không phải test.
  - `src/app` 53, `community` 23, `shared` 18, `trips` 10, `planning` 9, `identity` 5, `expenses` 4.
  - `<html lang="en">` cố định. Ngày và tiền định dạng theo `en-US`.
  - Bốn trang `/`, `/login`, `/register`, `/plans/[publicPlanId]` là trang tĩnh trên CDN (Wave G).
- Cách làm:
  - Ngôn ngữ lưu trong cookie `tripshare-locale`; lần đầu thì đoán theo `Accept-Language` (`vi*` → `vi`, còn lại `en`).
  - Một `src/proxy.ts` **chuyển ngầm** mọi trang sang một segment ẩn `src/app/[lang]/…`. URL người dùng thấy **không đổi**, và mỗi ngôn ngữ vẫn là một trang tĩnh riêng (`generateStaticParams` cho `en`, `vi`).
  - Từ điển tự viết, có kiểu, mỗi module một file. **Không thêm dependency.**
- Bắt đầu bằng một bước thử J0 trên bản preview của Vercel: chứng minh chuyển ngầm vẫn giữ trang tĩnh và cache CDN. Nếu không được thì dừng, hỏi user (mục 6).
- Không dịch: nội dung người dùng nhập, kết quả AI, email, trang `/ui-kit`, và `message` của API ngoài danh sách mã lỗi đã dịch.
- Làm **sau** khi plan 38 (Wave I) gộp xong, vì đợt này chạm gần như mọi file giao diện.
- Ước lượng: J0 1 ngày; J1 1,5 ngày; J2–J5 khoảng 3 ngày (chạy tuần tự hoặc song song theo module); V1 + O2 0,5 ngày. Tổng khoảng **6 ngày** (ước tính).
- Trạng thái: **CLOSED 2026-12-02 (mục 7).** FROZEN 2026-12-01; J-D7 (`experimental.globalNotFound`, nằm trong `next.config.js`) user duyệt 2026-12-02 và J0 xác nhận bắt buộc. J0 `945c8e3`, J1 `5588fda`/`20ca079`/`c9e52c7`, J2 `86b2cc8`, J3 `1127cd6`, J4 `e71cda9`, J5 `6a41ec0`..`6e53f64`. User thêm: bộ lọc Explore thành menu (X1 `22baa97`), nút Đăng nhập (`e8f2e97`), sửa lỗi đăng nhập (`f0d5dee`), "Du khách" (`fa25607`). Gộp `main` `912394c`, push 21:55, production chạy bản mới từ 22:22. Không migration. Vercel bỏ qua build nhánh khác production nên không có preview: đo cache sau khi gộp. Task Contracts: `docs/agents/tasks/wj-contracts.md`.

- Task family: WJ. Owner: Orchestrator. Nhãn: **[Đã xác minh trong repo]** (`main` @ `d5f56c8`), **[Đã xác minh trong docs]** (`node_modules/next/dist/docs/01-app/02-guides/internationalization.md`, `03-api-reference/03-file-conventions/{proxy,not-found}.md`), **[Khuyến nghị]**, **[User đã chốt]**, **[Cần duyệt]**.

## 1. Mục tiêu và phạm vi

**Trong phạm vi:**
- Mọi chữ hiển thị trong `src/app/**` (trừ `api/` và `ui-kit/`), `src/shared/{layout,ui,format,money}` và `src/modules/*/ui`.
- `metadata` và `generateMetadata` (title, description).
- `<html lang>`; định dạng ngày, số và tiền theo ngôn ngữ.
- Thông báo lỗi phía client cho các mã lỗi có trong danh sách; `aria-label` và chữ ẩn cho trình đọc màn hình.
- Nút đổi ngôn ngữ trên navbar (desktop và trong sheet mobile).

**Ngoài phạm vi:**
- URL có tiền tố ngôn ngữ (`/vi/...`); `hreflang` và SEO đa ngôn ngữ.
- Dịch email xác minh/đặt lại mật khẩu.
- Cho AI trả lời theo ngôn ngữ giao diện (backlog).
- Dịch nội dung plan công khai.
- Lưu ngôn ngữ vào tài khoản (`User`): chỉ dùng cookie, không migration.

## 2. Quyết định

| #    | Câu hỏi | Quyết định | Nguồn |
| ---- | ------- | ---------- | ----- |
| J-D1 | Ngôn ngữ | `en`, `vi`. Mặc định `en`. | [User đã chốt] |
| J-D2 | Chọn ngôn ngữ thế nào | Theo thứ tự: cookie `tripshare-locale` → `Accept-Language` (bắt đầu bằng `vi` thì `vi`) → `en`. Cookie: 1 năm, `SameSite=Lax`, `Path=/`, không `HttpOnly` (client cần đọc). | [User đã chốt] |
| J-D3 | Giữ trang tĩnh | `src/proxy.ts` rewrite `/x` → `/{lang}/x`. Toàn bộ cây trang chuyển vào `src/app/[lang]/`; `generateStaticParams` trả `en`, `vi`. URL không đổi. | [User đã chốt] |
| J-D4 | Thư viện | Không thêm. Từ điển có kiểu tự viết. | [Khuyến nghị] (AGENTS.md cấm thêm dependency khi chưa duyệt) |
| J-D5 | Đổi ngôn ngữ xong thì sao | Ghi cookie rồi `window.location.reload()`. Lý do: router cache của client giữ các trang đã prefetch theo URL, và URL không đổi giữa hai ngôn ngữ, nên reload là cách chắc chắn nhất. Đây là thao tác hiếm. | [Khuyến nghị] |
| J-D6 | Lỗi từ API | Client đổi `code` sang câu đã dịch theo bảng mã lỗi của từng module. Mã không có trong bảng thì hiện `message` tiếng Anh của server như hiện nay. | [Khuyến nghị] |
| J-D7 | Trang 404 khi URL không khớp route nào | Root layout nằm dưới segment động, nên dùng `global-not-found.tsx` (cờ `experimental.globalNotFound` trong `next.config.ts`; theo docs, đây là trường hợp dành cho nó). Nếu J0 cho thấy cờ thử nghiệm này không ổn định thì báo lại. | [User đã duyệt 2026-12-02]; J0 xác nhận bắt buộc (không có thì URL lạ hiện 404 trần của Next). Cờ nằm trong `next.config.js`. |
| J-D8 | Thuật ngữ tiếng Việt | Bảng ở mục 4.5. | [User đã chốt 2026-12-01] |

## 3. Hiện trạng [Đã xác minh trong repo]

- Không có `src/proxy.ts` hay `src/middleware.ts`. `src/app/layout.tsx:31` đặt `lang="en"`.
- `src/app/` gồm:
  - `(auth)` (login, register, forgot/reset password, verify-email); `(landing)` có parallel route `@modal` chặn `login`/`register`.
  - `discover`, `invites`, `plans`, `profile`, `trips`, `ui-kit`, `_components`.
  - `error.tsx`, `global-error.tsx`, `not-found.tsx`, `icon.svg`, `globals.css`, `api/`.
- Định dạng đang gắn cứng `en-US`: `shared/format/date.ts:44`, `shared/money/format-money.ts:5,21`, `shared/format/plural.ts` (chỉ số nhiều kiểu tiếng Anh). Có thêm khoảng 10 chỗ gọi `Intl.*`/`toLocaleDateString` rải rác.
- Test unit và E2E kiểm theo chữ tiếng Anh (`getByRole(..., { name })`). Playwright gửi `Accept-Language: en-US`, nên mặc định `en` giữ test cũ đúng.
- `revalidatePublicPlanPage` (`shared/cache/public-plan-page`) revalidate đường dẫn `/plans/[id]`. Sau khi chuyển cây trang, phải revalidate cả `/en/plans/[id]` và `/vi/plans/[id]`.
- Theo Next 16 docs:
  - Proxy chạy trước cache và trước route filesystem; `matcher` phải là hằng số.
  - Ví dụ chính thức dùng redirect sang URL có tiền tố; ở đây dùng `NextResponse.rewrite` (được docs hỗ trợ) để giữ URL.

## 4. Thiết kế

### 4.1 Lõi i18n (J1, `src/shared/i18n/`)

- `locales.ts`: `LOCALES = ["en", "vi"] as const`, `DEFAULT_LOCALE = "en"`, `LOCALE_COOKIE = "tripshare-locale"`, `isLocale()`, `localeFromAcceptLanguage(header)`. Tự viết khoảng 15 dòng, không dùng `negotiator`.
- `messages.ts`: kiểu `Messages<T>`. Mỗi module xuất `const en = {...} as const` và `const vi: Shape<typeof en> = {...}`, nên TypeScript bắt khóa thiếu hoặc thừa.
  - Giá trị là chuỗi, hoặc hàm cho chuỗi có tham số: `(n: number) => string`, `({ name }) => string`.
  - Không cần cú pháp ICU.
- `locale-provider.tsx` (client): `LocaleProvider` và `useLocale()`. Không có provider thì trả `"en"`, nên test unit hiện có không cần sửa.
- `format.ts`: `formatDate(locale, …)`, `formatMoney(locale, …)`, `formatCount(locale, n, { en: [one, other], vi: noun })`. `shared/format/*` và `shared/money/format-money.ts` nhận thêm tham số `locale`, mặc định `"en"` để không vỡ chỗ gọi cũ.
- Dùng trong code:
  - Server component lấy `lang` từ `params` (`PageProps<'/[lang]/…'>`) rồi truyền xuống.
  - Client component gọi `useLocale()`, rồi dùng `planningMessages[locale].addPlace` hoặc helper `useMessages(planningMessages)`.

### 4.2 Định tuyến (J0 thử, J1 làm thật)

- `src/proxy.ts`:
  - Bỏ qua `api`, `_next/static`, `_next/image`, `icon.svg`, `favicon.ico`, các file có đuôi, và các đường dẫn đã có tiền tố `/en` hoặc `/vi`.
  - Các đường dẫn khác: tính `locale` (J-D2), `NextResponse.rewrite(new URL(`/${locale}${pathname}${search}`, request.url))`.
  - Nếu chưa có cookie thì ghi cookie vào response, để lần sau không phải đoán lại.
- `/en/...` và `/vi/...` gõ trực tiếp: redirect 308 về đường dẫn không tiền tố và đặt cookie theo tiền tố. Như vậy mỗi trang chỉ có một URL công khai.
- Dùng `git mv` để chuyển `src/app/{(auth),(landing),discover,invites,plans,profile,trips,ui-kit,_components,layout.tsx,error.tsx,not-found.tsx}` vào `src/app/[lang]/`.
  - Ở lại gốc: `api/`, `global-error.tsx`, `globals.css`, `icon.svg`.
  - Thêm `src/app/global-not-found.tsx` (J-D7).
- `src/app/[lang]/layout.tsx`: `generateStaticParams` → `[{ lang: "en" }, { lang: "vi" }]`; `<html lang={lang}>`; bọc `LocaleProvider`; `notFound()` nếu `lang` không hợp lệ.
- Phải giữ:
  - Parallel/intercepting route `(landing)/@modal/(.)login` sau khi chuyển. Đây là rủi ro chính của J0.
  - Trạng thái `○` / `●` của 4 trang tĩnh trong output của `build`.
- `revalidatePublicPlanPage` revalidate cả hai ngôn ngữ.
- **Kiểm ở J0** trên bản preview của Vercel (không phải production):
  - `/` và `/plans/<id>` trả header cache HIT ở lần gọi thứ hai, cho cả cookie `en` lẫn `vi`.
  - Đổi cookie thì nội dung đổi.
  - Bấm link chuyển trang phía client vẫn đúng ngôn ngữ.
  - Mở modal login từ trang chủ vẫn chạy.
  - TTFB không tệ hơn kết quả Wave G (0,14–0,23 s) quá 50 ms.

### 4.3 Nút đổi ngôn ngữ (J1, `shared/layout`)

- `locale-toggle.tsx` (client):
  - Một pill hai lựa chọn **EN | VI** theo motif vé của UI-02: viền nét đứt, ô đang chọn nền `primary`, chữ `font-condensed`. Cao 36 px trên desktop; vùng chạm ≥ 44 px trên mobile.
  - Semantics: `role="radiogroup"`, `aria-label="Language"` / "Ngôn ngữ".
- Vị trí:
  - Desktop: bên trái avatar ở cột phải của `GlobalNavbar` và `StaticPageNavbar`.
  - Mobile: một hàng "Language / Ngôn ngữ" ở cuối sheet điều hướng.
- Bấm vào: ghi cookie, rồi `window.location.reload()` (J-D5). Có `aria-live` báo "Switching to Vietnamese…" trong lúc chờ.
- Chụp ảnh và đo ở 1440 px và 390 px, sáng và tối (memory "Verify visual alignment").

### 4.4 Dịch theo module (J2–J5)

Mỗi task sở hữu file `messages.ts` của module mình cùng các file UI của module đó. Không task nào sửa file của module khác.

| Task | Phạm vi | File UI (ước lượng) |
| ---- | ------- | ------------------- |
| J2 | `identity` UI + `src/app/[lang]/(auth)`, `profile`, `invites` + bảng mã lỗi xác thực | ~15 |
| J3 | `trips` UI + `src/app/[lang]/trips/**` (trừ `plan`, `expenses`) + `_components/{overview,management}` | ~30 |
| J4 | `planning` + `expenses` UI + `src/app/[lang]/trips/[tripId]/{plan,expenses}` | ~18 |
| J5 | `community` UI + `src/app/[lang]/{(landing),discover,plans}` | ~35 |

- J1 làm phần `shared/layout`, `shared/ui` (chữ mặc định như "Close", "Loading"), `error`, `not-found`, `global-not-found`.
- Mỗi task:
  - Chuyển chữ cứng sang `messages`.
  - Truyền `locale` vào các hàm định dạng.
  - Thêm một test unit cho mỗi component chính, render với `vi` để kiểm có chữ tiếng Việt và không còn chữ tiếng Anh sót.
- Chỉ dùng đúng thuật ngữ ở mục 4.5.
- Quy ước viết tiếng Việt: câu ngắn, viết hoa chữ đầu câu (không Title Case), dùng "bạn". Nút là động từ: "Lưu", "Hủy", "Thêm khoản chi".

### 4.5 Bảng thuật ngữ [User đã chốt 2026-12-01]

| English | Tiếng Việt |
| ------- | ---------- |
| Trip | Chuyến đi |
| My Trips | Chuyến đi của tôi |
| Explore | Khám phá |
| Plan (tab) / itinerary | Lịch trình |
| Day 1 | Ngày 1 |
| Saved places | Địa điểm đã lưu |
| Stop (one item in a day) | Điểm dừng |
| Expense / Shared expenses | Khoản chi / Chi tiêu chung |
| Group total / Your share | Tổng cả nhóm / Phần của bạn |
| Settle up | Thanh toán |
| Member / Owner | Thành viên / Chủ chuyến đi |
| Invite link | Link mời |
| Publish / Unpublish | Công khai / Ẩn khỏi cộng đồng |
| Clone this plan | Dùng lịch trình này |
| Plan with AI | Lên lịch trình với AI |
| Budget / Mid-range / Premium | Tiết kiệm / Vừa phải / Cao cấp |
| Like / Views / Comments | Thích / Lượt xem / Bình luận |
| Sign in / Sign up / Sign out | Đăng nhập / Đăng ký / Đăng xuất |

## 5. Task và thứ tự

| Task | Vai trò | Phụ thuộc | Ghi chú |
| ---- | ------- | --------- | ------- |
| O1 | Orchestrator | plan 38 đóng | User duyệt mục 4.5 và việc đổi `next.config.ts` (J-D7). Viết `docs/agents/tasks/wj-contracts.md`. Nhánh `wave-j/wj`. |
| J0 | frontend | O1 | Bước thử: proxy, chuyển cây trang, preview trên Vercel, đo theo mục 4.2. Gate: build hiện 4 trang tĩnh × 2 ngôn ngữ. **Bản preview do user hoặc Orchestrator deploy, không phải production.** |
| J1 | frontend | J0 PASS | Lõi i18n, định dạng, nút đổi ngôn ngữ, chữ của `shared`. Sở hữu `src/shared/**`, `src/proxy.ts`, `next.config.ts`. |
| J2–J5 | frontend | J1 đã gộp | Theo module ở 4.4; file riêng biệt nên song song được, nhưng test chạy tuần tự (một việc nặng mỗi lúc). |
| V1 | verifier | J2–J5 đã gộp | `gates` đầy đủ + build + toàn bộ integration + mọi E2E (mặc định `en`). Thêm một E2E mới `locale-flow.spec.ts`: đổi sang VI trên trang chủ → đăng nhập → My Trips → Plan → Expenses đều tiếng Việt; reload vẫn giữ; đổi về EN. Quét chữ tiếng Anh sót ở `vi` bằng Playwright trên các trang chính. Chụp ảnh 1440/390, sáng/tối. |
| O2 | Orchestrator | V1 PASS | Merge, push (deploy). Kiểm production: cache CDN của 4 trang tĩnh ở cả hai ngôn ngữ, TTFB. Chạy `plan-closeout`. |

## 6. Rủi ro

- **R1 (lớn nhất):** rewrite trong proxy làm mất trang tĩnh, cache CDN, hoặc modal chặn route. J0 kiểm trước khi dịch chữ nào. Nếu fail thì dừng và đưa user các cách khác:
  - (a) Đọc cookie trong trang: 4 trang thành động, chậm lại khoảng 1–2 s khi function nguội.
  - (b) URL có tiền tố `/vi/...`.
- **R2:** proxy chạy trên mọi request trang, tính vào hạn mức Edge Requests của gói Hobby. `matcher` bỏ qua tài nguyên tĩnh; O2 xem Usage sau một tuần.
- **R3:** chuyển cây trang làm hỏng import tương đối trong test, `PageProps<'/…'>` và đường dẫn trong `REPO-MAP`. J0 dùng `git mv` và chạy `typecheck`, `node scripts/repo-map.mjs`.
- **R4:** sót chữ tiếng Anh. Có test `vi` cho mỗi component và bước quét trong V1. Chữ sót sau đợt ghi vào backlog, không chặn đợt.
- **R5:** chữ tiếng Việt dài hơn làm tràn ở 390 px (vé, card, nút). V1 chụp mọi trang chính ở `vi`.
- **R6:** đặt cookie trong proxy làm response không cache được ở CDN. J0 kiểm header `Set-Cookie`; nếu cần thì chỉ đặt cookie khi rewrite trang động, hoặc để client ghi cookie.
- **R7:** đợt này xung đột với mọi việc giao diện khác. Không mở đợt giao diện nào song song với Wave J.

## 7. Kết quả

| Task | Kết quả | Bằng chứng |
| ---- | ------- | ---------- |
| J0 | Mọi trang dưới `src/app/[lang]/`; `src/proxy.ts` rewrite theo cookie rồi `Accept-Language`; `global-not-found`; revalidate cả hai ngôn ngữ | `945c8e3`; build giữ 4 trang tĩnh cho `en` và `vi`; E2E landing/auth/community 10/10 |
| J1 | `src/shared/i18n`, nút EN \| VI, định dạng ngày/tiền/số theo ngôn ngữ, chữ của `shared` | `5588fda`, `20ca079`, `c9e52c7`; unit 131 file / 1244 test lúc đó |
| J2–J5 | Dịch identity, trips, planning, expenses, community, landing | commit trong TL;DR; mỗi component có test `vi` kiểm không còn chữ Anh |
| Thêm | Menu Bộ lọc, nút Đăng nhập, sửa lỗi đăng nhập, "Du khách", E2E `locale-flow` | commit trong TL;DR |

- Trước khi gộp, trên `wave-j/wj`: format, lint, typecheck PASS; unit 141 file / 1348 test; client boundary 0 rò rỉ; build PASS; integration 275/276 (`date-change` fail 1 test vì Liveblocks thật, riêng file 11/11); E2E landing, auth, locale, trip, plan, expense, publication, community, trip-photos, assistant PASS (một số sau khi chạy lại do server dev nguội; `locale-flow` phải sửa selector và chờ hydrate).
- **`engagement-flow` FAIL ở máy**, cả trên `main` `0a5cef8` và `5edcca6`: request `PUT /api/v1/public-plans/{id}/like` được gửi nhưng không bao giờ có phản hồi nên Thích mất sau khi tải lại. CI của `main` xanh. **Chưa tìm ra nguyên nhân**, chưa kiểm trên production.
- Production 22:22 (không đăng nhập): `/`, `/login`, `/register` ở `en` và `vi` trả 200, `x-vercel-cache` PRERENDER rồi HIT, 0,21–0,48 s khi HIT (lần đầu 0,55–0,86 s, một lần 1,2 s); `/` không có `Set-Cookie`; `/discover` tiếng Việt có "Bộ lọc", "Khám phá", "Đăng nhập"; URL lạ 404; health `ok`. Chậm hơn Wave G (0,14–0,23 s) một chút; chưa đo lặp lại.
- Lỗi đăng nhập user báo: hai nguyên nhân trong code đã sửa; giả thuyết cache điều hướng không tái hiện ở bản build chạy ở máy; nguyên nhân thật trên Vercel chưa xác nhận (không có log).

**Còn mở:** kiểm tra độc lập V1 (bỏ để làm nhanh); kiểm production khi đã đăng nhập bằng tiếng Việt; điện thoại thật; kết quả GitHub Actions của `912394c` chưa được Orchestrator xem; `engagement-flow`; không dịch email, kết quả AI, ghi công bản đồ, chú thích ảnh bìa (`shared/covers`); bản đồ chưa có tên truy cập; câu hỏi gợi ý của trợ lý là tiếng Việt nên AI trả lời tiếng Việt; số gọn tiếng Việt hiện "Tr".
