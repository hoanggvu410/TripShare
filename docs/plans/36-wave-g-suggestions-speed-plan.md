# Đợt G — Gợi ý điểm đến gọn hơn, trang công khai nhanh hơn, Plan hiện ngay, bản nháp báo tiến độ

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Bốn việc user chọn 2026-11-22 sau buổi test production: (G1) gợi ý điểm đến rối và đôi khi sai; (G2) lần mở trang đầu chậm; (G3) trang Plan trống khoảng 2 s trước khi hiện lịch trình; (G4) màn chờ bản nháp AI không báo tiến độ.
- Hiện trạng đo thật (2026-11-22, mục 3): gợi ý "Hà Giang" ra 4 dòng cùng một nơi; "Hạ Long" gợi ý **Hanoi**; "Côn Đảo" không có gợi ý nào; "Huế" kèm Hungary, Hubei, Hunan. Trang nào cũng chạy server mỗi lượt xem (chỉ `/forgot-password` tĩnh); `/api/health` (không làm gì) lần đầu 1,9 s, lần sau 0,27 s, tức độ trễ lần đầu là **khởi động function của Vercel**, không phải database. Ba lệnh đọc Liveblocks của `realtime-auth` **đã chạy song song** (Wave A); mỗi lệnh tự mất 1,0–2,0 s.
- Cách làm đề xuất: G1 lọc và gộp gợi ý phía server, thêm đảo/quần đảo/vịnh; G2 cho trang chủ, đăng nhập/đăng ký và trang plan công khai thành trang tĩnh trên CDN, phần riêng của người xem tải ở trình duyệt; G3 hiện lịch trình chỉ đọc từ database trong lúc chờ realtime; G4 route bản nháp gửi tiến độ dạng NDJSON khi trình duyệt yêu cầu.
- Không thêm dịch vụ (không Redis), không migration, không dependency mới.
- User duyệt cả 8 quyết định G-D1 đến G-D8 (2026-11-22), theo đúng cột "Khuyến nghị" ở mục 2 (G-D5 = b, cookie gợi ý). Trạng thái: **FROZEN 2026-11-22**.
- **Kết quả 2026-11-22 (mục 7):** O1, G1–G4, V1 (FAIL vì M1, đã sửa) và O2 xong trên `wave-g/wg`; unit 1052/1053 (1 test chập chờn có sẵn, chạy riêng 13/13 ×2), integration 258/258, build (`/`, `/login`, `/register` ○, `/plans/[publicPlanId]` ●), 7 E2E spec. Chưa gộp `main`, chưa push, chưa kiểm CDN trên production.
- Ước lượng: O1 0,5 ngày; G1 1 ngày; G2 2–3 ngày; G3 1,5 ngày; G4 1,5 ngày; V1 + O2 0,5 ngày. Khoảng **7–8 ngày** (ước tính, chưa đo).
- Không cải thiện được bằng plan này: lần khởi động function cho trang **sau đăng nhập** (My Trips, Trip, Plan) vẫn khoảng 2 s khi function nguội; thời gian thật của `realtime-auth` (~2 s) và của bản nháp (10–37 s).

- Task family: WG. Owner: Orchestrator. Nhãn: **[Đã xác minh trong repo]** (`main` @ `d5e0e18`), **[Đo thật]**, **[Đã xác minh trong docs]** (`node_modules/next/dist/docs`, Next 16.3.6), **[Khuyến nghị]**, **[Cần duyệt]**.

## 1. Mục tiêu và phạm vi

Trong phạm vi: danh sách gợi ý điểm đến (`suggestDestinations`); cách render trang `/`, `/login`, `/register`, `/plans/[publicPlanId]`; màn chờ realtime của trang Plan; màn chờ và route `POST /api/v1/plan-drafts`; test và docs liên quan.

Ngoài phạm vi: `/discover` (đọc `searchParams` nên luôn động; xem G-D4), các trang sau đăng nhập, logic kiểm tra realtime của WA-A5 (không nới bằng chứng an toàn), tốc độ AI và geocode của bản nháp, `searchPlaces`.

## 2. Quyết định cần duyệt

| #    | Câu hỏi                                                                                                                                                                                                                                                                                               | Khuyến nghị                                                                                                                                                                                                                                                                                              | Nguồn       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| G-D1 | Gợi ý điểm đến có nhận **đảo, quần đảo, vịnh** (Côn Đảo, Phu Quoc Island, Hạ Long Bay, Bali Island) không?                                                                                                                                                                                            | Có: `place=island\|archipelago` và `natural=bay` có `extent` được tính là vùng.                                                                                                                                                                                                                          | [Cần duyệt] |
| G-D2 | Bỏ gợi ý **không chứa chữ đã gõ** (bỏ dấu, không phân biệt hoa thường) khi chữ gõ dài ≥ 3 ký tự? Ví dụ bỏ "Hanoi" khi gõ "Hạ Long", bỏ "Hungary" khi gõ "Huế". Danh sách có thể ngắn hơn hoặc trống.                                                                                                  | Có. Trống tốt hơn gợi ý sai; người dùng vẫn gõ tự do được.                                                                                                                                                                                                                                               | [Cần duyệt] |
| G-D3 | Ẩn **phường, xã** khỏi gợi ý (tên bắt đầu "Phường", "Xã", hoặc có "Ward", "Commune"; `place=suburb\|quarter\|neighbourhood`; ranh giới hành chính cấp xã)?                                                                                                                                            | Có, trừ khi đó là kết quả duy nhất.                                                                                                                                                                                                                                                                      | [Cần duyệt] |
| G-D4 | Trang nào thành tĩnh?                                                                                                                                                                                                                                                                                 | `/`, `/login`, `/register`, `/plans/[publicPlanId]`. `/discover` giữ động (lọc theo `searchParams`).                                                                                                                                                                                                     | [Cần duyệt] |
| G-D5 | Trang tĩnh biết người xem đã đăng nhập bằng cách nào? (a) gọi `/api/auth/session` sau khi tải: navbar hiện trạng thái khách 0,3–2 s rồi đổi; (b) cookie gợi ý **không chứa bí mật** `ts_signed_in=1` (không httpOnly), đặt khi đăng nhập, xóa khi đăng xuất: navbar đúng ngay, tên và avatar tải sau. | (b). Cookie chỉ quyết định hiển thị; mọi quyền vẫn kiểm ở server. Đụng `src/auth.ts` (vùng identity, một owner).                                                                                                                                                                                         | [Cần duyệt] |
| G-D6 | Trang plan công khai tĩnh được làm mới khi nào?                                                                                                                                                                                                                                                       | Ngay khi publish, cập nhật bản publish, unpublish, thêm/xóa/đổi thứ tự ảnh (`revalidatePath`), và tối đa sau 1 giờ. Like, lượt xem, bình luận tải ở trình duyệt nên luôn mới.                                                                                                                            | [Cần duyệt] |
| G-D7 | Trang Plan hiện gì trong lúc chờ realtime?                                                                                                                                                                                                                                                            | Lịch trình **chỉ đọc** từ bản đọc trong database (read model), kèm nhãn "Connecting…", không sửa được; đổi sang bản realtime khi kết nối xong. Bản đọc có thể chậm hơn realtime vài giây.                                                                                                                | [Cần duyệt] |
| G-D8 | Màn chờ bản nháp báo tiến độ thế nào?                                                                                                                                                                                                                                                                 | Route trả **NDJSON** khi trình duyệt gửi `Accept: application/x-ndjson` (giống Trợ lý): sự kiện `destination`, `ai`, `places` (đã kiểm n/N), `done` (bản nháp) hoặc `error`. Không có header đó thì trả JSON như hôm nay (test và client cũ không đổi). Mã lỗi, rate limit, log `plan_draft` giữ nguyên. | [Cần duyệt] |

## 3. Hiện trạng

### 3.1 Gợi ý điểm đến [Đo thật] 2026-11-22, Photon `lang=en`, 20 điểm đến

| Gõ                                                                | Đang hiện                                                                                                        | Vấn đề                                                                                   |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Hà Giang                                                          | "Hà Giang · Tuyen Quang province", "Hà Giang Province · …", "Ha Giang province · Vietnam", "Ha Giang 1 Ward · …" | 4 dòng: ranh giới cũ (`boundary=historic`), tỉnh (`place=state`, không `extent`), phường |
| Đà Lạt                                                            | "Đà Lạt · …", "Da Lat · …", "Phường Xuân Hương - Đà Lạt · …", "Phường Lâm Viên …"                                | trùng và phường                                                                          |
| Mộc Châu                                                          | "Mộc Châu", "Mộc Châu Ward", "Moc Chau"                                                                          | trùng và phường                                                                          |
| Hội An                                                            | "Hội An · Vietnam", "Hội An · An Giang Province", "Xã Tân An Hội"                                                | Hội An ở An Giang là làng khác cùng tên (giữ được, nhãn đã phân biệt); xã                |
| Hạ Long                                                           | **"Hanoi · Vietnam"**                                                                                            | sai; "Hạ Long Bay" là `natural=bay` nên bị loại                                          |
| Côn Đảo                                                           | (trống)                                                                                                          | "Côn Đảo District" là `place=archipelago` nên bị loại                                    |
| Huế                                                               | "Huế", "Hungary", "Hubei", "Hunan Province", "Hull"                                                              | Photon khớp tiền tố "Hu"                                                                 |
| Ninh Bình                                                         | "Ninh Binh province", "Xã Bình Ninh", "Hoa Lư", "Tây Ninh"                                                       | xã và nơi khác tên                                                                       |
| Đà Nẵng, Hà Nội, Phú Quốc, Tokyo, Bangkok, Seoul, Bali, Singapore | 1 dòng đúng                                                                                                      | ổn                                                                                       |
| Paris                                                             | Paris (Pháp) và 4 Paris ở Mỹ                                                                                     | ổn: khác nhau, nhãn có bang                                                              |

Nguyên nhân [Đã xác minh trong repo]: `mapPhotonPlaceKind` coi **mọi** `osm_key=boundary` là `region` (kể cả phường, xã và ranh giới cũ); chỉ khử trùng theo nhãn giống hệt; không có kiểm tra tên khớp chữ gõ; `island`, `archipelago`, `bay` không phải vùng. Dự phòng LocationIQ autocomplete (Wave F) dùng cùng `toDestinationSuggestion`.

### 3.2 Tốc độ trang [Đo thật] `curl` từ máy dev, 2026-11-22

| Request                                        | Lần đầu (TTFB) | Lần sau |
| ---------------------------------------------- | -------------- | ------- |
| `/api/health` (không đọc DB, không đọc cookie) | 1,91 s         | 0,27 s  |
| `/`                                            | 2,45 s         | 0,22 s  |
| `/plans/sample-da-lat-public`                  | 0,62 s         | 0,22 s  |
| `/discover`                                    | 0,31 s         | 0,20 s  |

- Bảng route của `corepack pnpm build`: mọi trang là `ƒ` (động) trừ `/forgot-password` và `/_not-found`.
- Lý do [Đã xác minh trong repo]: `/` gọi `resolveCurrentUser()` (đọc cookie phiên) để đổi nút "Sign in"/"My Trips"; `/plans/[publicPlanId]` gọi `auth()` và `resolveCurrentUser()`, và DTO có `likedByMe`, `isMine`, `canDelete`; `/login`, `/register` đọc `searchParams` (callbackUrl); `/discover` đọc `searchParams`.
- Kết luận: lần đầu chậm vì function nguội (≈ 2 s); trang tĩnh trên CDN bỏ được bước đó cho khách chưa đăng nhập và cho người mở link plan được chia sẻ. Trang sau đăng nhập không hưởng lợi.
- [Đã xác minh trong docs] Next 16 (không bật `cacheComponents`): trang không dùng API theo request được prerender; `export const revalidate = <giây>` và `revalidatePath` làm mới (`caching-without-cache-components.md`). Không bật `cacheComponents` trong đợt này (thay đổi toàn cục, `migrating-to-cache-components.md` 950 dòng).

### 3.3 Trang Plan [Đã xác minh trong repo] + log production user gửi (2026-11-12)

- `realtime-plan-boundary.tsx`: trước khi kết nối hiện `PlanDaysSkeleton`; page server chỉ tải `places`, không tải lịch trình.
- `realtime-auth` (`realtime-service.ts:213`): `getRoom.quarantine`, `getRoom.canonical`, `getYjs` đã chạy song song; log: 1.035 / 1.632 / 1.649 ms (tổng 1.783 ms) và 1.117 / 1.150 / 2.007 ms (tổng 2.225 ms); các bước DB 4–70 ms; `identifyUser` 46–48 ms. Phần còn lại là lệnh gọi Liveblocks, không rút ngắn được mà không đổi bằng chứng an toàn của WA-A5.
- Bản đọc trong database đã có: `getMaterializedItinerary` (`planning/server/itinerary-service.ts`).

### 3.4 Màn chờ bản nháp [Đã xác minh trong repo]

- `plan-draft-waiting.tsx`: chữ cố định "Usually takes under a minute", khung xương, nút Cancel.
- `POST /api/v1/plan-drafts` trả một JSON khi xong (10–37 s đo được). Trợ lý đã stream NDJSON (`toNdjsonStream`, `assistant-service.ts:181`) và chạy được trên Vercel.

## 4. Thiết kế

### 4.1 G1 — gợi ý (`planning/server/place-search-service.ts`, test kèm)

1. Lấy 10 ứng viên như hôm nay (Photon, LocationIQ khi Photon lỗi).
2. Phân loại cho gợi ý (hàm mới, không đổi `mapPhotonPlaceKind` vì bản nháp dùng nó): tỉnh/bang/nước, thành phố/thị trấn, ranh giới hành chính cấp tỉnh hoặc huyện, ranh giới cũ (`boundary=historic`), đảo/quần đảo/vịnh (G-D1) → nhận; phường/xã (G-D3), POI, đường → bỏ.
3. Lọc tên (G-D2): so `name` bỏ dấu, chữ thường với chữ gõ (≥ 3 ký tự); giữ khi tên chứa chữ gõ hoặc chữ gõ chứa tên.
4. Gộp: cùng quốc gia, tên gốc giống nhau sau khi bỏ dấu và bỏ hậu tố ("province", "city", "tỉnh", "thành phố", "district"), và tâm cách nhau ≤ 50 km → một dòng. Dòng giữ lại: nhãn và tọa độ của ứng viên có hạng cao nhất (tỉnh/thành phố đang hiệu lực > ranh giới hành chính > ranh giới cũ), `extent` rộng nhất trong nhóm.
5. Tối đa 5 dòng, giữ thứ tự của geocoder. Không đổi DTO `DestinationSuggestionDto`.
6. Test: ghi 20 response Photon thật ở mục 3.1 thành fixture (O1); kỳ vọng từng điểm đến (Hà Giang 1 dòng có `extent` tỉnh; Hạ Long → Hạ Long Bay; Côn Đảo → Côn Đảo; Huế không có Hungary; Paris vẫn 5 dòng).

### 4.2 G2 — trang tĩnh

- `/`: bỏ `resolveCurrentUser` khỏi page; `LandingPage` đọc trạng thái đăng nhập ở trình duyệt (G-D5). `export const revalidate = 3600`.
- `/login`, `/register`: đọc `callbackUrl`, `error` bằng `useSearchParams` trong client component (bọc `Suspense` theo docs) thay vì `searchParams` ở server.
- `/plans/[publicPlanId]`: page chỉ render snapshot công khai (không người xem); `generateStaticParams` trả rỗng để render lần đầu rồi giữ (ISR); `revalidate = 3600`; không tìm thấy → 404 được cache tới lần `revalidatePath`. Like, bình luận, nút clone đọc người xem ở trình duyệt qua `GET /api/v1/public-plans/[id]` và `GET …/comments` (đã có).
- `revalidatePath("/plans/<id>")` trong `publishPlan`, cập nhật bản publish, `unpublishPlan`, và các thao tác ảnh của Trip đã publish (G-D6). Unpublish phải biến mất ngay: test integration gọi page sau unpublish.
- `GlobalNavbar` (shared layout, một owner) nhận thêm chế độ "tự đọc người xem" cho trang tĩnh.
- Bảo mật/riêng tư: HTML cache **không được** chứa dữ liệu của người xem; test kiểm HTML của trang tĩnh không có tên, email, `likedByMe`, `canDelete`.
- Kiểm: bảng route sau build có `○`/`●` cho 4 route; production `X-Vercel-Cache: HIT` từ lần thứ hai; `curl` lần đầu sau khi nghỉ.

### 4.3 G3 — Plan hiện ngay

- Page `/trips/[tripId]/plan` tải thêm `getMaterializedItinerary` (song song với `places`), truyền xuống `PlanPlaceWorkspace`.
- `realtime-plan-boundary.tsx`: khi `waitingForFirstPlan`, hiện lịch trình chỉ đọc từ dữ liệu đó (không cho sửa, nhãn "Connecting…") thay cho `PlanDaysSkeleton`; khi realtime sẵn sàng thì thay bằng bản realtime. Không đổi `realtime-auth` và WA-A5.
- Test: component test cho ba trạng thái (đang chờ có dữ liệu, đang chờ không có dữ liệu, đã kết nối); E2E `plan-flow` vẫn qua.

### 4.4 G4 — tiến độ bản nháp

- `plan-draft-service.ts`: `generatePlanDraft` nhận `onProgress?` và gọi ở các mốc (điểm đến xong, AI xong, mỗi điểm dừng đã kiểm). Không đổi kết quả, log, mã lỗi.
- Route: `Accept: application/x-ndjson` → stream sự kiện (rate limit và kiểm tra origin chạy trước khi stream, như hôm nay); lỗi sau khi đã stream → sự kiện `error` với cùng mã. Không có header → JSON như cũ.
- `plan-draft-api.ts` gửi header và đọc stream; Cancel vẫn hủy bằng `AbortController`.
- `plan-draft-waiting.tsx`: ba dòng trạng thái ("Finding <điểm đến>", "Asking the AI for a plan", "Checking places on the map: 5 of 12") thay chữ cố định.
- Test: unit cho thứ tự sự kiện; integration route ở cả hai dạng; E2E `plan-draft`.

## 5. Task và thứ tự

```text
O1 (fixture Photon 20 điểm đến; đo cold start trước khi sửa)
  → G1 (gợi ý)
  → G2 (trang tĩnh; đụng auth.ts nếu G-D5 = b và shared layout)
  → G3 (Plan hiện ngay)
  → G4 (tiến độ bản nháp)
  → V1 (verifier) → O2 (docs, closeout)
```

Một nhánh `wave-g/wg`, tuần tự (máy không chịu được việc song song). Mỗi task: gates `quick`; G2 và G4 thêm integration đầy đủ; G2, G3, G4 thêm E2E liên quan; build cho G2.

## 6. Rủi ro

| Rủi ro                                                    | Xử lý                                                                                  |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Trang plan công khai còn hiện sau unpublish               | `revalidatePath` trong service + test integration; rollback: bỏ `revalidate` (về động) |
| HTML cache chứa dữ liệu người xem                         | Page tĩnh không đọc cookie; test kiểm HTML                                             |
| Cookie gợi ý lệch thật (hết hạn phiên)                    | Chỉ ảnh hưởng nút hiển thị; server vẫn chuyển hướng tới đăng nhập                      |
| Bộ lọc tên bỏ mất gợi ý đúng (tên nước ngoài khác chữ gõ) | Fixture 20 điểm đến; chỉ áp khi chữ gõ ≥ 3 ký tự                                       |
| Bản đọc database lệch bản realtime vài giây               | Chỉ đọc, có nhãn; thay ngay khi kết nối                                                |
| Stream bị proxy gom lại                                   | Trợ lý đã chạy được; nếu hỏng, client vẫn nhận `done` cuối                             |

## 7. Kết quả

Thực hiện 2026-11-22 trên `wave-g/wg` (từ `main` @ `d5e0e18`).

| Task | Kết quả                                                                                                                                                                                                                                                                              | Bằng chứng                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| O1   | 20 response Photon thật làm fixture (`photon-suggest.json`)                                                                                                                                                                                                                          | `photon-suggest-fixtures-eval.provider.test.ts` 1 passed                                             |
| G1   | 20/20 điểm đến cho đúng kỳ vọng: Hà Giang 1 dòng (khung tỉnh cũ), Hạ Long → Hạ Long Bay, Côn Đảo có, Huế không còn Hungary/Hubei, Paris giữ 5 dòng. LocationIQ nhận `tag` mới (kiểm thật: "Côn Đảo District", "Hạ Long Bay")                                                         | `f917ec1`; `destination-suggest.test.ts`                                                             |
| G2   | `/`, `/login`, `/register`, hai popup ○; `/plans/[publicPlanId]` ● (ISR 1 h); người xem lấy ở trình duyệt (cookie gợi ý + session); làm mới khi publish, unpublish, xóa Trip, sửa/xóa ảnh công khai, thêm/xóa bình luận                                                              | `33c0a7e`, `9c17415`; bảng route `next build`; E2E landing, auth, community, engagement, publication |
| G3   | Plan hiện bản chỉ đọc từ database khi đang kết nối                                                                                                                                                                                                                                   | `bf0ae42`; `realtime-plan-boundary.test.tsx`, E2E plan-flow                                          |
| G4   | Stream NDJSON khi `Accept: application/x-ndjson`; màn chờ 3 bước                                                                                                                                                                                                                     | `aca6169`; route/service/adapter/waiting tests, E2E plan-draft                                       |
| V1   | FAIL vì M1 (bình luận đã xóa còn trong HTML cache tới 1 h) → sửa; m1 (gõ "Thành phố Hồ Chí Minh"), m4 (lỗi session làm nút Like kẹt), m5 (mất chữ khi danh sách bình luận nạp lại) cũng sửa. Kiểm lại: **PASS**; m10 (request bình luận lỗi làm khung bình luận khóa mãi) sửa sau đó | `9c17415`; integration 258/258                                                                       |
| O2   | `docs/03`, `04`, `05`, `09`, `10`, `13`                                                                                                                                                                                                                                              | commit closeout                                                                                      |

Lệch so với thiết kế (V1 m2, m6), ghi lại theo yêu cầu verifier:

- G1: khoảng gộp 80 km **hoặc** nằm trong khung của nhau (plan ghi 50 km); thêm luật loại sân bay (OSM gắn "Tokyo International Airport" là đảo) và tiền tố "Thị trấn"; đảo/quần đảo/vịnh được nhận **cả khi không có** `extent` ("Hạ Long Bay" không có); `boundary=national_park`/`protected_area` không còn được gợi ý; ranh giới cấp xã không có tiền tố "Phường/Xã" vẫn lọt.
- G2: `/login`, `/register` tĩnh hoàn toàn nên `googleEnabled` cố định lúc build (đổi env Google cần deploy lại); `/` không có `revalidate` (không cần); cookie gợi ý đặt ở trình duyệt (sau đăng nhập bằng mật khẩu, khi session trả lời), không đổi `src/auth.ts`: sau đăng nhập Google, trang chủ hiện nút khách tới khi session trả lời lần đầu.
- G2: mỗi lượt xem plan công khai gọi 3 function (session, plan, comments) + POST lượt xem (V1 m9): theo dõi Vercel Usage.

Còn mở:

- m3: `softDeleteUser`/`banUser` (identity) không làm mới trang plan; hiện không có route gọi (chỉ test). Backlog.
- Production sau deploy `1ca63ae` (2026-11-22): log build trên Vercel cho đúng `○ /`, `○ /login`, `○ /register`, `● /plans/[publicPlanId]`. Ngay sau deploy các trang còn trả `private, no-store`/`MISS` (đo lúc bản mới chưa phủ hết edge); vài giờ sau: `/`, `/login`, `/register` `HIT`/`PRERENDER`, plan công khai `HIT`/`STALE`. TTFB 0,14–0,23 s (trước: lần đầu 2,4–2,9 s, ấm 0,22–0,35 s); `/discover` (động) 0,21–0,28 s.
- m7 đã kiểm trên production 2026-11-22 (script Playwright, tài khoản test, trip tạm rồi xóa). Plan mới: MISS 1,4 s, sau đó HIT 53–65 ms. Thêm bình luận: lần mở kế tiếp `REVALIDATED` và có bình luận. Xóa bình luận: lần kế tiếp `REVALIDATED` và không còn. Unpublish: lần kế tiếp hiện trang "not found" (có `noindex`), nhưng mã HTTP là **200 chứ không phải 404**: đó là soft 404 do `loading.tsx` có từ M7 (stream bắt đầu bằng 200, `node_modules/next/dist/docs/.../not-found.md`); id không tồn tại cũng vậy. Gợi ý điểm đến: Hạ Long → "Hạ Long Bay", Côn Đảo → "Côn Đảo District", Hà Giang → "Ha Giang province", Huế → "Huế", "Thành phố Hồ Chí Minh" → "Ho Chi Minh City"; mỗi nơi 1 dòng. Trang chủ tĩnh hiện đúng header đã đăng nhập (cookie `ts_signed_in=1`). Backlog: muốn mã 404 thật thì bỏ `loading.tsx` của trang plan hoặc kiểm trong `proxy`.
- Số dòng ngoại lệ trong AGENTS.md cũ (`trip-service.ts:130`, `realtime-service.ts:316`), có từ trước đợt này.
