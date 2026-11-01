# Đợt A — Tốc độ, độ bền bản nháp AI và trải nghiệm tạo trip

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Mục tiêu: sửa trang chậm, bản nháp AI báo "Map search is unavailable", thêm gợi ý điểm đến, khoảng ngân sách, lối vào Plan with AI (Explore / My Trips), form đăng nhập/đăng ký đồng nhất (+ Confirm password, Google ở đăng ký), kết nối realtime nhanh.
- Quyết định: A-D1…A-D12 ở §2 (ngân sách thấp <500k, vừa 500k–2tr, cao >2tr VND/người/ngày; nước ngoài tự đổi thang; không dùng model dự phòng trả phí).
- Task: A1 đo, O1 contracts, A2 gợi ý điểm đến + độ bền nháp AI (backend), A3 combobox (frontend), A4 form auth, A5 realtime connect nhanh, V1, O2; follow-up F1 (popup auth kích thước cố định) và F2 (hint đồng bộ không khóa) ở §10.
- Trạng thái: **đã đóng 2026-11-02.** A2–A5, F1, F2 đều trên `origin/main` và đã deploy. Số đo realtime sau F2 **chưa đo bằng số** (log `realtime_auth`/`realtime_hint` chưa được gửi); user smoke test trên production và báo ổn, nên đóng theo xác nhận của user. Đo số sau này nếu cần (xem `docs/agents/STATUS.md`).
- Hợp đồng: `docs/agents/tasks/wa-contracts.md`. Số liệu đo: §8 (A1), §9 (A5), §10 (sau deploy).

- Task family: WA (Đợt A sau góp ý người dùng thử, 2026-10-28). Sau AI-01 (đã merge `main` @ `b3d94ec`, CI xanh).
- Status: **FROZEN 2026-10-29** — user duyệt plan và A-D6–A-D10, thêm A-D11 (form đăng nhập/đăng ký). Task Contracts: chưa viết.
- Owner: Orchestrator; `backend` / `frontend` agent theo Task Contract; `verifier` cuối đợt.
- Nhãn: **[Đã xác minh trong repo]**, **[Khuyến nghị]**, **cần xác minh** — như plan 29.
- Ước lượng: A1 0,5–1 ngày; O1 0,5 ngày; A2 2–3 ngày; A3 2–3 ngày (A2 ∥ A3 sau O1); V1 + O2 1 ngày. Khoảng **1–1,5 tuần**.
- Bối cảnh lịch: user bảo vệ sau ~3 tuần (từ 2026-10-28). Đợt A tuần 1, Đợt B (like/view/comment) tuần 2, Đợt C (chat tối thiểu) tuần 3; Đợt D (ảnh) cắt, để sau bảo vệ.

## 1. Mục tiêu và phạm vi

**Mục tiêu:** sửa những gì người dùng thử đang gặp — trang chậm, bản nháp AI hay báo "Map search is unavailable" — và làm việc tạo trip dễ hơn: thấy nút Plan with AI ở nhiều chỗ, budget có số tiền, gợi ý điểm đến khi gõ.

**Trong phạm vi:**

1. **Tốc độ (A1):** đo thời gian phản hồi sau khi user đổi Vercel Function Region sang Singapore (`sin1`, 2026-10-28, trên dashboard); tìm điểm nghẽn còn lại; sửa nhanh nếu rẻ.
2. **Bản nháp AI bền hơn (A2):** một lần tra Photon lỗi không làm hỏng cả bản nháp; bớt số lần tra; ghi chú ≤ 200 ký tự; nhịp Packed 4–5 điểm/ngày.
3. **Gợi ý điểm đến (A2 + A3):** API gợi ý thành phố/tỉnh/quốc gia khi gõ, dùng ở form tạo Trip và form Plan with AI; bản nháp AI dùng luôn tọa độ của gợi ý đã chọn.
4. **Budget có số tiền (A2 + A3):** 3 mức có khoảng tiền, tự đổi giữa trong nước và nước ngoài; đưa vào prompt.
5. **Lối vào Plan with AI (A3):** thêm ở Explore và ở My Trips khi đã có trip.
6. **Form đăng nhập / đăng ký (A4):** một kích thước chung cho cả hai, không cần thanh cuộn ở màn hình thường; thêm "Continue with Google" vào form đăng ký.

**Ngoài phạm vi:** đổi framework (app đã là React qua Next.js); nhà cung cấp AI dự phòng hoặc đổi model (user, 2026-10-29: giữ Gemini free, theo dõi, thêm OpenRouter khi hết hạn mức); nhà cung cấp geocoding dự phòng; cache kết quả tra trong database (Next Data Cache 1 ngày đã gom truy vấn trùng trên Vercel); like/view/comment, chat, ảnh (Đợt B, C, D).

## 2. Quyết định

| # | Quyết định | Trạng thái |
|---|---|---|
| A-D1 | Vercel Function Region = Singapore `sin1`, cùng region Neon (`aws-ap-southeast-1`); đặt trên dashboard, không thêm `vercel.json` | **Đã làm** (user, 2026-10-28) |
| A-D2 | Budget, VND/người/ngày, chưa gồm vé máy bay. Trong nước: Low budget < 500k; Medium 500k–2 triệu; Premium > 2 triệu. Nước ngoài: Low budget < 1,5 triệu; Medium 1,5–4 triệu; Premium > 4 triệu. Nhãn "Budget" đổi thành **"Low budget"**, "Mid-range" thành **"Medium"** | **Đã chốt** (user, 2026-10-28/29) |
| A-D3 | Ghi chú tối đa 200 ký tự (hiện 500) | **Đã chốt** |
| A-D4 | Nhịp độ: Relaxed 2–3, Balanced 3–4, **Packed 4–5** điểm/ngày (hiện 5–6); "không bóp quá, đủ dùng" | **Đã chốt** |
| A-D5 | Giữ Gemini free (`gemini-3.5-flash-lite`), không model dự phòng; khi hết hạn mức free → thêm OpenRouter (DeepSeek V4 Flash) | **Đã chốt** (user, 2026-10-29) |
| A-D6 | Trong nước / nước ngoài xác định bằng mã quốc gia của gợi ý điểm đến đã chọn (`VN` = trong nước). Chưa chọn gợi ý (gõ tự do) → hiện mức trong nước, server không đổi | **Đã chốt** (user, 2026-10-29) |
| A-D7 | Chọn gợi ý → ô điểm đến hiện tên địa danh (ví dụ "Hà Giang"); danh sách gợi ý hiện thêm tỉnh/quốc gia để phân biệt. Trip lưu `destination` là chữ đó như hiện nay (không đổi schema) | **Đã chốt** |
| A-D8 | Gợi ý điểm đến chỉ cho người đã đăng nhập (cả hai form đều cần đăng nhập); rate limit 60 request/phút/user | **Đã chốt** |
| A-D9 | Photon lỗi khi tra **từng điểm** → điểm đó tính `NOT_FOUND`, bản nháp vẫn trả về (vẫn áp ngưỡng 50%). Photon lỗi khi tra **điểm đến** → vẫn 503, trừ khi người dùng đã chọn gợi ý (khi đó không cần tra điểm đến) | **Đã chốt** |
| A-D10 | Bỏ lần tra lại bằng `name` cho mỗi điểm (mỗi điểm 1 request Photon) | **Đã chốt** |
| A-D11 | Popup đăng nhập và đăng ký dùng **cùng chiều rộng và cùng chiều cao** (theo form cao hơn), không đổi kích thước khi chuyển qua lại; hiện đủ, **không thanh cuộn** ở 1440×900 và 390×844 (sáng/tối); chỉ khi màn hình thấp hơn mức đó mới cho cuộn (để không cắt mất nút, đúng yêu cầu truy cập). Form đăng ký có **"Continue with Google"** như form đăng nhập (chỉ hiện khi Google OAuth đã cấu hình; Google tạo tài khoản theo luật đăng ký hiện có). Áp dụng cho cả popup và trang `/login`, `/register` đầy đủ | **Đã chốt** (user, 2026-10-29) |
| A-D12 | Form đăng ký thêm ô **"Confirm password"** (nhập lại mật khẩu): kiểm khớp phía client (thông báo lỗi tại ô, không gửi request khi chưa khớp) và phía server (schema đăng ký nhận thêm trường xác nhận, sai → 400 `VALIDATION_ERROR`); tính vào chiều cao chung của A-D11 | **Đã chốt** (user, 2026-10-29) |

## 3. Hiện trạng liên quan

[Đã xác minh trong repo] (`main` @ `b3d94ec`):

- **Tốc độ:** các trang server gom truy vấn bằng `Promise.all` (ví dụ `src/app/trips/[tripId]/plan/page.tsx`); NextAuth dùng `session.strategy = "jwt"` (`src/auth.ts:43`); `requireCurrentUser` vẫn đọc DB để kiểm tài khoản ACTIVE. Mỗi service mở transaction + kiểm quyền, nên một trang có nhiều lượt khứ hồi DB. Trước 2026-10-28, function chạy ở `iad1` (Mỹ) còn Neon ở Singapore → mỗi lượt khứ hồi ~200 ms (ước lượng, cần đo). Repo không có `vercel.json`.
- **Bản nháp AI:** `plan-draft-service.ts` — tra điểm đến, AI, rồi tra từng điểm tuần tự (`GEOCODE_PACING` 500 ms, `DRAFT_DEADLINE` 270 s); một lần Photon lỗi ở bất kỳ bước nào → 503 `GEOCODING_UNAVAILABLE` ("Map search is unavailable" trên UI). Ghi chú không gửi tới Photon; ghi chú dài làm AI chọn điểm cụ thể/ít nổi tiếng hơn → nhiều lần tra (cả `searchQuery` lẫn `name`) → lâu hơn và dễ gặp Photon lỗi.
- **Photon** trả `countrycode` trong properties (ví dụ Đà Lạt: `"countrycode":"VN"`) nhưng `place-search-service.ts` chưa map trường này.
- **Lối vào:** "Plan with AI" có ở `/trips/new` và My Trips **khi trống** (`trip-directory.tsx:182-214`); chưa có ở Explore (`src/modules/community/ui/explore/discover.tsx`) và My Trips khi đã có trip.
- **Form đăng nhập/đăng ký:** popup `src/app/(landing)/_components/auth-modal.tsx:89` có `max-h-[calc(100dvh-2rem)] overflow-y-auto`, chiều cao theo nội dung → form đăng ký (cao hơn) tràn và hiện thanh cuộn, kích thước đổi khi chuyển qua lại. `LoginForm` nhận `googleEnabled` (`src/modules/identity/ui/auth-forms.tsx:194-330`; trang `/login` truyền theo `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET`), `RegisterForm` thì không có nút Google. Trang đầy đủ dùng `auth-shell.tsx`.
- **Budget:** `BUDGET_LABELS` ở `src/modules/community/ui/draft/plan-draft-options.ts:34` ("Budget", "Mid-range", "Premium"), không có số tiền; giá trị enum `budget | moderate | premium` giữ nguyên.

## 4. Thiết kế

### 4.1 A1 — Đo tốc độ (Orchestrator)

1. Trang công khai (`/`, `/discover`, một `/plans/[id]`): `curl` TTFB 5 lần mỗi trang, lần đầu (lạnh) và các lần sau (ấm).
2. Trang cần đăng nhập (`/trips`, `/trips/[id]/plan`, `/trips/[id]/expenses`): Playwright trên production với tài khoản thử do user cung cấp (hoặc user đo bằng DevTools), ghi TTFB và thời gian tới khi trang dùng được.
3. Đối chiếu Vercel logs (thời gian function) và Neon (scale-to-zero của free plan, cần xác minh có tắt được không).
4. Kết luận: nếu TTFB ấm < ~500 ms thì dừng ở đây; nếu còn chậm, ghi điểm nghẽn cụ thể (cold start function, Neon thức dậy, truy vấn nối tiếp, bundle JS lớn như Leaflet/Liveblocks) và đề xuất sửa trong một task nhỏ riêng.

### 4.2 Domain (O1, đóng băng trước A2 ∥ A3)

`src/modules/community/domain/plan-draft.ts`:

- `note` tối đa **200**.
- `PLAN_DRAFT_STOPS_PER_DAY.packed = { min: 4, max: 5 }`.
- Thêm vào `planDraftRequestSchema` trường tùy chọn `destinationPlace: { name, countryCode, latitude, longitude, extent | null, kind }` (strict, kiểm tọa độ hợp lệ).
- Hằng số budget dùng chung UI và prompt: `PLAN_DRAFT_BUDGET_RANGES = { domestic: {...}, international: {...} }` (VND/người/ngày theo A-D2) và `isDomesticCountry(countryCode)` (`VN`).
- DTO gợi ý: `DestinationSuggestionDto { name, label (tên + tỉnh/quốc gia), countryCode, latitude, longitude, extent | null, kind }`.

### 4.3 A2 — Backend

- `planning/server/place-search-service.ts`: map `countrycode` (+ `state`, `country` để làm `label`) vào ứng viên; thêm `suggestDestinations(query)` (chỉ ứng viên `region`/`city`/`country`, tối đa 5, cùng Photon + Data Cache).
- Route mới `GET /api/v1/destinations/suggest?q=` (đăng nhập, `q` 2–80 ký tự, rate limit rule mới `destinationSuggest` 60/phút/user) → `{ results: DestinationSuggestionDto[] }`; Photon lỗi → 503 `GEOCODING_UNAVAILABLE`.
- `plan-draft-service.ts`: dùng `destinationPlace` khi có (bỏ bước tra điểm đến); tra từng điểm 1 lần (A-D10); Photon lỗi ở bước tra điểm → `NOT_FOUND` (A-D9) và log số điểm lỗi do Photon; giữ pacing, deadline, ngưỡng 50%.
- `plan-draft-prompt.ts`: nhịp Packed 4–5; đưa khoảng tiền của mức budget (trong nước hay nước ngoài theo `destinationPlace.countryCode`, mặc định trong nước) vào yêu cầu gửi AI.

### 4.4 A3 — Frontend

- Component dùng chung `DestinationCombobox` (ở `src/shared/ui/` hoặc `src/modules/planning/ui/`, quyết định ở O1 theo ranh giới module): gõ ≥ 2 ký tự, debounce ~300 ms, hủy request cũ, bàn phím + screen reader như `place-search.tsx` (FEAT-01), danh sách hiện `label`; gõ tự do vẫn được.
- Form Plan with AI: dùng combobox; gửi `destinationPlace` khi đã chọn gợi ý; nhãn budget "Low budget / Medium / Premium" kèm khoảng tiền, tự đổi theo `countryCode`; đếm ghi chú /200.
- Form tạo Trip (`trip-form.tsx`): dùng combobox cho ô điểm đến (chỉ điền chữ, không đổi API tạo Trip).
- Lối vào Plan with AI: nút ở đầu trang Explore (khi tính năng bật và đã đăng nhập; chưa đăng nhập → đi qua đăng nhập) và ở đầu My Trips khi đã có trip.
- Cập nhật E2E `plan-draft.spec.ts` (gợi ý được stub bằng `page.route`) và test component.

### 4.5 A4 — Form đăng nhập / đăng ký (frontend)

- `RegisterForm` nhận `googleEnabled` và hiện "Continue with Google" cùng vị trí, cùng kiểu như `LoginForm`; popup `(.)register` và trang `/register` truyền cờ giống `/login`.
- Ô "Confirm password" (A-D12) dưới ô mật khẩu; schema đăng ký phía server kiểm khớp (A4 cần sở hữu `src/modules/identity/domain/validation.ts` và route đăng ký cho trường này — auth là contract dùng chung, Orchestrator ghi rõ trong contract).
- `AuthModal` và `auth-shell.tsx`: một kích thước chung cho hai chế độ (chiều rộng cố định, chiều cao tối thiểu bằng form đăng ký); thu gọn khoảng cách nếu cần để vừa 1440×900 và 390×844 không cuộn; dưới các kích thước đó vẫn cho cuộn.
- Kiểm bằng ảnh chụp và đo (Playwright): kích thước khung popup giống nhau ở hai chế độ, `scrollHeight <= clientHeight` ở 1440×900 và 390×844, sáng/tối; E2E auth hiện có vẫn qua.

## 5. Rủi ro

| Rủi ro | Mức | Xử lý |
|---|---|---|
| Gợi ý điểm đến gửi thêm nhiều request tới Photon public | Trung bình | Debounce, tối thiểu 2 ký tự, hủy request cũ, rate limit 60/phút/user, Data Cache 1 ngày |
| Khoảng tiền budget không đúng mọi nơi (Nhật/Âu đắt hơn Thái) | Thấp | Ghi "ước tính"; chỉnh số sau theo phản hồi |
| Đổi region chưa đủ nhanh (cold start, Neon thức dậy) | Trung bình | A1 đo rồi mới sửa; không đoán |
| Đổi domain đã đóng băng của AI-01 | Thấp | O1 sửa và test trước, A2/A3 dùng bản mới |

## 6. Task DAG

```text
A1 (Orchestrator: đo tốc độ, độc lập)
O1 (Orchestrator: chốt §2, sửa domain §4.2 + test, contracts)
 ├─► A2 backend: gợi ý điểm đến, countryCode, bản nháp bền hơn, prompt budget
 ├─► A3 frontend: combobox, form AI + tạo Trip, budget, lối vào Explore/My Trips
 └─► A4 frontend: form đăng nhập/đăng ký cùng kích thước, Google ở đăng ký (độc lập, file khác A3)
A2, A3, A4 ─► V1 verifier ─► O2 docs + merge main
```

## 7. Backlog ghi nhận (ngoài Đợt A)

- **Trang "Check your email" không biết email đã được xác minh** (user báo 2026-10-29): đăng ký → mở Gmail ở tab/ứng dụng khác → bấm link xác minh, trang xác minh báo thành công; nhưng tab TripShare ban đầu vẫn đếm ngược "gửi lại" và không hiện thông báo đã xác minh. Đăng nhập lại vẫn được (tài khoản đã xác minh đúng). Hướng sửa ở plan sau: tab chờ tự phát hiện (hỏi server định kỳ trạng thái xác minh, hoặc `BroadcastChannel`/`storage` khi xác minh xảy ra trên cùng trình duyệt) rồi chuyển sang "Email verified. Sign in to continue.".

## 8. Kết quả thực hiện

### A1 — Đo tốc độ production (2026-10-29, Orchestrator)

Sau khi user đổi Function Region sang `sin1` và redeploy. Spec Playwright tạm (Chrome desktop, từ máy user ở Việt Nam, chỉ đọc; tạo 1 trip thử rồi xóa, DELETE 204), tài khoản thử do user cung cấp. Mỗi trang 3 lần; số liệu là `PerformanceNavigationTiming` (ms tính từ lúc bắt đầu điều hướng).

| Trang | TTFB | Tải xong (`load`) |
|---|---|---|
| `/` lần đầu (server nguội) | **2.912** | 3.639 |
| `/`, `/discover` (ấm, chưa đăng nhập) | 33–36 | 275–870 |
| Đăng nhập (bấm → "Where to next") | — | 1.500 |
| `/discover`, `/trips`, `/trips/new`, `/profile` (đã đăng nhập) | 33–38 | 198–692 |
| `/trips/:id`, `/plan`, `/expenses`, `/members` | 33–83 | 230–491 |

Trang Plan — thời gian tới khi realtime sẵn sàng:

| Lần mở `/trips/:id/plan` | Trang tải xong | `POST /realtime-auth` ở server | "Connected" |
|---|---|---|---|
| Lần đầu (tạo room Liveblocks) | 460 | 4.496 | 6.592 |
| Lần 2 | 287 | 9.659 | 11.144 |
| Lần 3 | 379 | 6.854 | 7.806 |
| Gọi thẳng `realtime-auth` ×3 | — | 4.049 / 8.970 / 4.150 | — |

Một lần đo trước đó: Plan "Connected" sau 12.456 ms.

Kết luận:

1. Đổi region đã giải quyết phần HTML: khi ấm, mọi trang trả byte đầu sau ~35 ms và tải xong dưới ~0,9 s.
2. **Điểm nghẽn chính còn lại là `realtime-auth` (4–10 s mỗi lần mở Plan)**: `authorizeRealtime` gọi `syncItinerary` (đồng bộ Yjs ↔ DB qua API Liveblocks, thử lại tối đa 3 lần với chờ 0,5/1/2 s khi gặp 503) trước `identifyUser`, kể cả khi không có thao tác ngày nào đang chờ. Đây nhiều khả năng là cảm giác "trang nào cũng chậm" của người dùng thử khi vào Plan. → thêm task **A5** (§9).
3. Khởi động nguội ~3 s cho request đầu sau thời gian rảnh (Vercel function cold start và/hoặc Neon scale-to-zero của free plan); chấp nhận ở quy mô hiện tại, theo dõi.

## 9. Bổ sung sau A1 — A5 (chờ user duyệt)

**A5 — realtime-auth nhanh (backend, collaboration/planning):** đo từng bước trong `realtime-auth` trên production (log thời gian từng lời gọi Liveblocks và DB, không log nội dung); thêm đường nhanh: chỉ chạy `syncItinerary` khi DB có thao tác ngày đang chờ (pending date intent), còn lại chỉ `identifyUser`; giữ nguyên bảo đảm đúng đắn của M4/M6 (không có thao tác chờ thì Yjs và DB đã khớp theo thiết kế). Mục tiêu: "Connected" < 2 s khi ấm. Rủi ro: đụng phần đồng bộ realtime (lõi M4) → bắt buộc integration + E2E realtime + provider test Liveblocks. Ước lượng 1–2 ngày.

## 10. Sau khi Wave A lên production (2026-11-01) — đo lại và việc tiếp theo

Bản `78cf780` lên `www.tripshare.tech` (Vercel Ready, Production, Current). Đo trên production bằng tài khoản thử của user (Playwright, tạo 1 trip thử rồi xóa) và log Vercel `realtime_auth` do user cung cấp.

- "Connected" khi mở Plan: trước Wave A 6,6–12,5 s; sau Wave A 2,8–4,2 s khi không có tranh chấp khóa, 5,4–9,2 s khi các lần mở nối tiếp nhau.
- Log `realtime_auth`: đường nhanh hoạt động (`path: "fast"`, `connect.check` ~0,7 s, `identifyUser` 25–478 ms; tổng 1.226 ms khi không chờ khóa). Nhưng ở 3/4 lần mở nối tiếp, `db.lock` chờ **2.504–3.684 ms** (lần còn lại 15 ms).
- Nguyên nhân: `SyncHintController` (client) gọi ngay `POST /api/v1/trips/:id/itinerary-sync` mỗi khi Plan kết nối xong; route này chạy `syncItinerary` **đầy đủ** (đo được ~4–5 s) và giữ khóa advisory của trip. Mọi `realtime-auth` hoặc đồng bộ khác của cùng trip phải chờ khóa. Với nhóm nhiều người cùng mở Plan, các lần chờ cộng dồn.
- Cảnh báo log `SECURITY WARNING: The SSL modes 'prefer', 'require', 'verify-ca'…` từ `pg`: chỉ là cảnh báo; việc cần làm phía user là đặt `sslmode=verify-full` trong `DATABASE_URL` (Vercel) — giữ nguyên hành vi hiện tại, tránh đổi nghĩa khi `pg` v9 ra.
- Lỗi Google `redirect_uri_mismatch` do mở bản deploy qua URL riêng của deployment (bị Vercel Authentication khóa), không phải domain chính đã đăng ký với Google; dùng `https://www.tripshare.tech`.

Việc tiếp theo (user yêu cầu 2026-11-01): **WA-F1** (form đăng nhập/đăng ký đồng nhất hơn, gọn, không cuộn) và **WA-F2** (bỏ tranh chấp khóa do đồng bộ định kỳ). Contract: `docs/agents/tasks/wa-contracts.md`.
