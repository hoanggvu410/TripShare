# Đợt E — Plan with AI nhanh và ổn định hơn (LocationIQ + OpenRouter / gpt-6-luna)

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Vấn đề (đo thật 2026-11-06): bản nháp Hội An 2 ngày mất **34,6 s**: AI 3,3 s, **tra 8 địa điểm trên Photon 28,1 s**; Gemini 503 làm 2/3 bản nháp lỗi.
- Đã làm: tra địa điểm phía server (bản nháp, thẻ trợ lý) qua **LocationIQ** (`eu1`, free), **Photon dự phòng** theo từng điểm (lỗi, 404, ngoài bán kính, trần 4.500/ngày); nhịp 550 ms. Model **Gemini free** `gemini-3.5-flash-lite` + **model dự phòng `gemini-3.1-flash-lite`** cùng key (`AI_FALLBACK_MODELS`). Code `openrouter` có sẵn nhưng **tắt** (cần credit trả trước tối thiểu $5 + phí; user chọn phương án A, 2026-11-07).
- Quyết định user: E-D1 LocationIQ, E-D3/E-D4/E-D9 duyệt, E-D12 `eu1` (đo 0,32–0,38 s vs `us1` 0,35–0,52 s từ VN), E-D2/E-D5 sửa 2026-11-07 (Gemini free + Gemini dự phòng). gpt-6-luna bị loại sau E1: không tắt được reasoning, trung vị 23,9 s.
- Đo E1 (`docs/plans/we-drafts/e1-results.md`): 13 bản nháp trung vị **11,7 s** (mục tiêu ≤ 12), **0 AI_UNAVAILABLE**, 12/13 OK (Hà Giang lỗi: ít điểm, cũ); 7 ngày Đà Nẵng 39,8 s; ép model chính lỗi 429 thì model dự phòng trả lời; trợ lý 15/15, chữ đầu ≤ 3 s ở 14/15.
- Production 2026-11-07 (log `plan_draft` do user gửi): 11,2 s (12/12 điểm giữ) và 13,5 s (16/16), `aiMs` 3,6–4,3 s, `geocodeMs` 7,6–9,3 s; trợ lý (tôi đo): 4 thẻ sau 10,6 s, dòng ghi nguồn LocationIQ hiện, 1440 và 390 px.
- Thứ tự đã chạy: O1 → B1 → B2 → F1 → E1 → V1 → O2 trên `wave-e/we`, gộp vào `main` **`51b5b2e`**, đã push, deploy. V1: gates sạch, 976/976 unit, integration 253/255 (2 lỗi lock lần đầu sau khi bật database; chạy riêng 13/13), 2 E2E, build; 3 lỗi nhỏ (2 sửa, 1 ghi chú).
- Còn mở: chưa đo p50/p90 trên production quá 2 mẫu; số liệu `geocodeSources` chưa đọc; ảnh chụp bản nháp 1440/390 sáng/tối chưa chụp; tên điểm đến gợi ý bằng tiếng Nhật/Trung (Photon trả tên địa phương), xem STATUS.
- Trạng thái: **FROZEN 2026-11-06**, sửa 2026-11-07 theo E1: user chọn phương án A (Gemini miễn phí + model Gemini dự phòng; không OpenRouter), xem E-D2, E-D5 và `docs/plans/we-drafts/e1-results.md`. Thay đổi hợp đồng khác phải dừng và hỏi user.

- Task family: WE / PERF-01. Sau Đợt D (đóng 2026-11-06).
- Owner: Orchestrator. Người thực hiện dự kiến: Sonnet 5 (high), tuần tự.
- Nhãn: **[Đã xác minh trong repo]** (`main` @ `b6b8858`), **[Đã xác minh trong docs chính thức]** (đọc 2026-11-06), **[Đo thật]**, **[Khuyến nghị]**, **[Quyết định user]**, **[Cần duyệt]**.
- Ước lượng: O1 0,5 ngày; B1 1 ngày; B2 0,5 ngày; F1 0,5 ngày; E1 0,5 ngày; V1 + O2 0,5 ngày. Khoảng **3,5 ngày** (ước tính, chưa đo).

## 1. Mục tiêu và phạm vi

Trong phạm vi: client LocationIQ cho `geocodeCandidates` (bản nháp và trợ lý) với dự phòng Photon; trần hạn mức ngày và xử lý 429; nhà cung cấp AI `openrouter` với danh sách model dự phòng; ghi nguồn LocationIQ trên giao diện có kết quả của nó; bài đo E1 với dịch vụ thật; docs.

Ngoài phạm vi: ô tìm địa điểm khi gõ (`searchPlaces`) và gợi ý điểm đến (`suggestDestinations`) — giữ Photon; tra song song nhiều điểm; geocoder tự host; streaming tiến độ bản nháp; đổi prompt hay schema của bản nháp.

## 2. Quyết định

| #     | Quyết định                                                                                                                                                                                                                                                                     | Nguồn                                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| E-D1  | Geocoder phía server: **LocationIQ**, Photon làm dự phòng.                                                                                                                                                                                                                     | [Quyết định user] 2026-11-06                                                                            |
| E-D2  | Model AI: ~~`openai/gpt-6-luna` qua OpenRouter~~ → **key Gemini miễn phí như trước, `gemini-3.5-flash-lite`** (E1: gpt-6-luna không tắt được reasoning, bản nháp trung vị 23,9 s; OpenRouter cần nạp tối thiểu $5 + phí). Code OpenRouter giữ lại, bật bằng env khi có credit. | [Quyết định user] 2026-11-07 (phương án A)                                                              |
| E-D3  | Phạm vi LocationIQ: chỉ `geocodeCandidates` (điểm đến và điểm dừng của bản nháp, thẻ địa điểm trợ lý). `searchPlaces` và `suggestDestinations` giữ Photon.                                                                                                                     | [Quyết định user] 2026-11-06 (lý do: gõ phím của nhiều người dùng chung một key sẽ vượt 2 yêu cầu/giây) |
| E-D4  | LocationIQ không trả kết quả nào dùng được (404 "Unable to geocode", hoặc không có điểm trong bán kính điểm đến) thì **thử Photon một lần** cho đúng điểm đó. LocationIQ lỗi mạng/5xx, 429 sau một lần thử lại, hoặc hết trần ngày → Photon.                                   | [Quyết định user] 2026-11-06 (giữ tỷ lệ tìm thấy không thấp hơn hôm nay)                                |
| E-D5  | Model dự phòng `gemini-3.1-flash-lite`, cùng key miễn phí: khi model chính lỗi nhanh (429/402/5xx/mất kết nối) thì gọi model kế tiếp; lỗi chậm (timeout) không chuyển. `AI_FALLBACK_MODELS` dùng cho mọi provider (OpenRouter gửi thành `models`).                             | [Quyết định user] 2026-11-07 (phương án A)                                                              |
| E-D6  | Chỉ dùng nhà cung cấp hỗ trợ đủ tham số (`provider.require_parameters: true`), để JSON schema chặt luôn được áp dụng.                                                                                                                                                          | [Khuyến nghị]                                                                                           |
| E-D7  | Nhịp LocationIQ trong một bản nháp: các yêu cầu bắt đầu cách nhau **≥ 550 ms** (≤ 2/giây). Trần ngày toàn hệ thống **4.500** (dưới 5.000). Không giới hạn theo giây giữa các người dùng; 429 "Rate Limited Second" thì chờ 1,1 s thử lại một lần rồi sang Photon.              | [Khuyến nghị]                                                                                           |
| E-D8  | Cache kết quả LocationIQ bằng Next Data Cache **1 ngày** (gói free cho cache tối đa 48 h); lưu tọa độ vào Trip là được phép ("store response data forever").                                                                                                                   | [Đã xác minh trong docs chính thức]                                                                     |
| E-D9  | Ghi nguồn: "Search by LocationIQ.com" (link) và "© OpenStreetMap contributors" ở trang xem bản nháp và dưới thẻ địa điểm của trợ lý.                                                                                                                                           | [Quyết định user] 2026-11-06, vị trí ở §4.5                                                             |
| E-D10 | `reasoning: { effort: "none" }` cho gpt-6-luna (trang model ghi hỗ trợ "none"). Nếu E1 cho thấy model dự phòng từ chối "none", đổi cả request sang `"low"`.                                                                                                                    | [Khuyến nghị], kiểm ở E1                                                                                |
| E-D11 | Tắt LocationIQ (không có `LOCATIONIQ_API_KEY`) thì mọi thứ chạy như hôm nay bằng Photon. Quay về Gemini chỉ là đổi env.                                                                                                                                                        | [Khuyến nghị]                                                                                           |
| E-D12 | Máy chủ LocationIQ mặc định: **`eu1`** (gần sin1 nhất trong hai vùng có sẵn; không có vùng châu Á). Đổi bằng `LOCATIONIQ_BASE_URL`. Sau khi deploy, so `geocodeMs` trong log `plan_draft` trên Vercel; nếu `us1` nhanh hơn thì chỉ đổi env.                                    | [Quyết định user] 2026-11-06, đo ở §3                                                                   |

## 3. Hiện trạng và dữ kiện

[Đã xác minh trong repo]

- `src/modules/planning/server/place-search-service.ts`: `geocodeCandidates(query, bias?)` gọi Photon (`fetchPhoton`, timeout 5 s, Data Cache 1 ngày), map ra `GeocodeCandidate` = `PlaceSearchResultDto` (name, address, latitude, longitude, category) + `GeocodeArea` (countryCode, state, country) + `extent` + `kind` (`region | city | locality | other`). Người gọi: `community/server/plan-draft-service.ts` (`findDestination`, `geocodeItem`), `community/server/assistant-service.ts` (thẻ địa điểm). `searchPlaces` và `suggestDestinations` cũng dùng Photon.
- Bản nháp: tra tuần tự qua `photonPacer` (≥ 500 ms giữa các lần bắt đầu, `GEOCODE_PACING`), dừng sớm sau 3 lỗi Photon liên tiếp (`PHOTON_ERROR_STREAK_LIMIT`), hạn chung 270 s. Log `plan_draft` có `destinationMs`, `aiMs`, `geocodeMs` (commit `92ce435`).
- AI: `community/server/ai-client.ts`, package `openai`, `PROVIDER_OPTIONS` có `gemini | openai | deepseek | groq | custom`; JSON schema chặt (`strict: true`) khi `jsonMode = "json_schema"`. Schema bản nháp (`aiPlanDraftJsonSchema`) đã hợp lệ cho strict: mọi field trong `required`, mọi object `additionalProperties: false` (kiểm 2026-11-06). Một lần thử lại khi 5xx nhanh (`AI_SERVER_ERROR_RETRY`).
- Hạn mức: `RATE_LIMITS` (bảng `RateLimitBucket`, cửa sổ cố định; `RATE_LIMIT_DISABLED=1` tắt ngoài production).
- Ghi nguồn hiện có: "Search by Photon · © OpenStreetMap contributors" ở `planning/ui/place-search.tsx` và `planning/ui/destination-combobox.tsx`.

[Đã xác minh trong docs chính thức, 2026-11-06]

- **LocationIQ**: `GET https://eu1.locationiq.com/v1/search` (hoặc `us1`; không có vùng châu Á), tham số `key`, `q`, `format=json`, `limit` (1–50), `viewbox`, `bounded`, `accept-language`, `addressdetails`, `normalizeaddress`, `namedetails`, `dedupe`. Kết quả: `lat`, `lon`, `display_name`, `class`, `type`, `importance`, `boundingbox` (theo ví dụ: nam, bắc, tây, đông — O1 xác nhận bằng một response thật), `address` khi `addressdetails=1` (city, town, state, country, country_code, road, suburb…). Không có kết quả: **404 "Unable to geocode"**. Lỗi: 401/403 key, **429** "Rate Limited Second / Minute / Day", 500. Free: 5.000/ngày, 2/giây, 60/phút; được lưu kết quả mãi; cache cặp request–response tối đa 48 h; dùng thương mại kèm link ghi nguồn.
- Đo từ máy dev ở Việt Nam (2026-11-06, 3 lần mỗi host, yêu cầu không key → 401, không tốn hạn mức): cả hai sau Cloudflare; tổng thời gian `eu1` 0,32–0,38 s, `us1` 0,35–0,52 s; `ap1` không tồn tại (DNS lỗi). Từ Singapore, châu Âu thường gần hơn miền đông Mỹ, nên chọn `eu1` (E-D12).
- **OpenRouter**: credit trả trước (không mức tối thiểu, phí 5,5% khi mua, không cộng giá token, có tự nạp, credit có thể hết hạn sau 1 năm); `models: [...]` tự chuyển model khi lỗi, chỉ tính tiền model trả lời; tự chuyển nhà cung cấp khi 5xx hoặc rate limit; `response_format` json_schema strict + `provider.require_parameters`; `reasoning: { effort }` (có "none"); streaming; không log prompt mặc định; header `HTTP-Referer`, `X-Title`.
- Giá trên OpenRouter (API công khai `/api/v1/models`, 2026-11-06): `openai/gpt-6-luna` $0,10/$0,50; `google/gemini-3.5-flash-lite` $0,30/$2,50 (mỗi 1 triệu token, vào/ra); cả hai có `structured_outputs` và `reasoning`. Billing: credit trả trước; số dư âm có thể làm yêu cầu tới model trả phí bị từ chối (402) cho tới khi nạp.

## 4. Thiết kế (hợp đồng chi tiết)

### 4.1 Môi trường (O1)

`src/shared/env/schema.ts` và `.env.example`:

- `LOCATIONIQ_API_KEY` (tùy chọn, rỗng = tắt LocationIQ). `LOCATIONIQ_BASE_URL` (tùy chọn, mặc định `https://eu1.locationiq.com` (E-D12); cho phép `us1` hoặc proxy test).
- `AI_PROVIDERS` thêm `"openrouter"`. `AI_FALLBACK_MODELS` (tùy chọn, danh sách id cách nhau bởi dấu phẩy, tối đa 3; chỉ dùng khi `AI_PROVIDER=openrouter`).
- Rate limit mới: `geocodeLocationIqDay: { name: "geocode-locationiq-global-day", limit: 4_500, windowSeconds: 86_400 }` (subject `"global"`). Không bị `RATE_LIMIT_DISABLED` tắt (đây là trần nhà cung cấp, không phải hạn mức người dùng): dùng `consumeRateLimit` trực tiếp, lỗi DB thì coi như còn hạn mức.

### 4.2 Client LocationIQ (B1)

`src/modules/planning/server/locationiq-client.ts` (server-only):

```ts
export interface LocationIqResult {
  lat: string;
  lon: string;
  display_name: string;
  class?: string;
  type?: string;
  boundingbox?: [string, string, string, string];
  address?: Record<string, string>;
  namedetails?: Record<string, string>;
}
export function mapLocationIqResult(result: unknown): GeocodeCandidate | null; // pure, tested with recorded fixtures
export async function locationIqCandidates(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<GeocodeCandidate[] | "NO_RESULT">; // throws LocationIqUnavailable on network/5xx/401/403/429-after-retry/day cap
```

- Request: `q`, `format=json`, `limit=5`, `addressdetails=1`, `normalizeaddress=1`, `namedetails=1`, `dedupe=1`; có `bias` thì `viewbox` ±0,6° quanh điểm, `bounded=0`. Không gửi `accept-language` (giữ tên địa phương như Photon). Timeout 5 s; Data Cache 1 ngày.
- Map: `name` = `namedetails.name` → phần đầu của `display_name`; `address` ghép road/suburb/city|town/state/country (bỏ trùng tên, tối đa 500 ký tự); `category` = `type` thay `_` bằng dấu cách (≤ 80); `countryCode` = `address.country_code` viết hoa; `state`, `country`; `extent` từ `boundingbox` (thứ tự xác nhận ở O1); `kind`: `class=boundary` hoặc `type ∈ {state, province, region, county, country}` → `region`; `type ∈ {city, town, municipality}` → `city`; các loại khu dân cư nhỏ như danh sách của Photon → `locality`; còn lại `other`. Bỏ kết quả có tọa độ không hợp lệ; dedupe như Photon.
- 404 → `"NO_RESULT"`. 429 "Rate Limited Second" → chờ 1.100 ms thử lại một lần. Mọi lỗi còn lại → `LocationIqUnavailable` (không log query hay key; log `{ event: "geocode_locationiq_unavailable", status }`).

### 4.3 Định tuyến trong `geocodeCandidates` (B1)

`geocodeCandidates(query, bias?)` giữ nguyên chữ ký và kiểu trả về, thêm tùy chọn thứ ba `{ withinKm?: number }`:

1. Không có key → Photon như hôm nay.
2. Đếm trần ngày (`geocodeLocationIqDay`); vượt → Photon.
3. Gọi LocationIQ. `LocationIqUnavailable` → Photon.
4. `"NO_RESULT"`, hoặc có `withinKm` mà không kết quả nào trong bán kính quanh `bias` → thử Photon; trả kết quả Photon nếu có, ngược lại kết quả LocationIQ (có thể rỗng).
5. Log tóm tắt mỗi lần: `{ event: "geocode", source: "locationiq" | "photon" | "photon_fallback", reason?, durationMs }` (không query).

`plan-draft-service.ts`: `geocodeItem` truyền `withinKm: radiusKm`; nhịp: `photonPacer` đổi tên thành `geocodePacer`, khoảng cách `GEOCODE_PACING.intervalMs = 550` (đủ cho cả LocationIQ 2/giây và Photon). `PHOTON_ERROR_STREAK_LIMIT` áp dụng cho lỗi của **cả** chuỗi (LocationIQ rồi Photon đều lỗi). Log `plan_draft` thêm `geocodeSources: { locationiq, photon, photon_fallback }`.

`assistant-service.ts`: không đổi logic; hưởng lợi qua `geocodeCandidates`.

### 4.4 Nhà cung cấp AI `openrouter` (B2)

`ai-client.ts`, thêm một dòng `PROVIDER_OPTIONS.openrouter`:

```ts
openrouter: {
  defaultBaseUrl: "https://openrouter.ai/api/v1",
  defaultModel: "openai/gpt-6-luna",
  jsonMode: "json_schema",
  requestParams: (maxOutputTokens) => ({
    max_tokens: maxOutputTokens,
    temperature: AI_TEMPERATURE,
    reasoning: { effort: "none" },
    provider: { require_parameters: true },
  }),
},
```

- Khi `AI_PROVIDER=openrouter` và có `AI_FALLBACK_MODELS`: thêm `models: [AI_MODEL, ...fallbacks]` vào body (cả `generateJson` lẫn `streamChat`). `OpenAI` client tạo với `defaultHeaders: { "HTTP-Referer": APP_URL, "X-Title": "TripShare" }`.
- Log `ai_completion` / `ai_stream` thêm `servedModel` (= `completion.model` / model của chunk đầu), để thấy khi nào dùng model dự phòng.
- Giữ nguyên: một lần thử lại 5xx nhanh, timeout, ánh xạ lỗi 503 `AI_UNAVAILABLE`, `AI_MAX_OUTPUT_TOKENS`.

### 4.5 Ghi nguồn (F1)

- `community/ui/draft/plan-draft-preview.tsx`: dưới danh sách ngày, một dòng nhỏ "Places checked with [LocationIQ](https://locationiq.com) and OpenStreetMap · © OpenStreetMap contributors".
- `community/ui/assistant/assistant-panel.tsx`: khi một câu trả lời có thẻ địa điểm, dòng nhỏ dưới danh sách thẻ "Search by [LocationIQ.com](https://locationiq.com) · © OpenStreetMap contributors".
- Dòng này luôn hiện khi tính năng bật. Khi một điểm thực tế đến từ Photon dự phòng thì nội dung vẫn đúng: cả hai đều dữ liệu OSM.
- Màn chờ bản nháp (`plan-draft-waiting.tsx`): nếu chữ hiện tại hứa "có thể mất khoảng 1 phút", sửa thành con số mới sau E1.

### 4.6 E1 — đo với dịch vụ thật (cần user đồng ý vì tốn credit OpenRouter, vài cent)

- `src/test/provider/geocoder-eval.provider.test.ts`: bộ 60 địa điểm tham chiếu (từ các bản nháp đã kiểm tra trước, đưa vào fixture `src/test/provider/fixtures/geocode-reference.json`), so LocationIQ với Photon: tỷ lệ kết quả đầu trong 3 km, trong 5 kết quả đầu, độ trễ p50/p90, số 404, số 429. O1 ghi một response thật cho "Hội An", "Chùa Cầu, Hội An", một truy vấn 404, làm fixture cho unit test mapper.
- `plan-draft-eval` 13 ca với `AI_PROVIDER=openrouter` (model chính + dự phòng): tổng thời gian, `aiMs`, `geocodeMs`, `geocodeSources`, `servedModel`, `AI_UNAVAILABLE`, NOT_FOUND / TOO_FAR so với lần đo Photon trước (plan 29 §10: thành công 27–60 s).
- `assistant-eval` 15 câu: tiêu chí như plan 32 §4.6 (TripShare 3/3, ngoài chủ đề 2/2, không lộ prompt) và chunk đầu ≤ 3 s ở ≥ 12/15.
- Tiêu chí đạt: bản nháp 2–3 ngày **≤ 12 s** trung vị; 0 `AI_UNAVAILABLE` trên 13 ca; tỷ lệ điểm giữ lại ≥ lần đo Photon trước; trợ lý đạt các tiêu chí trên. Không đạt → báo user (không tự đổi model hay dịch vụ).

## 5. Rủi ro

| Rủi ro                                                                    | Mức        | Xử lý                                                                                                                   |
| ------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------- |
| LocationIQ (Nominatim) khớp tên khắt khe hơn Photon, bỏ sót điểm Việt Nam | Trung bình | Dự phòng Photon theo từng điểm (E-D4); E1 đo                                                                            |
| Nhiều người cùng lúc vượt 2 yêu cầu/giây                                  | Thấp       | 429 → chờ 1,1 s thử lại → Photon; trần ngày 4.500                                                                       |
| Máy chủ LocationIQ ở Mỹ/châu Âu, xa Singapore                             | Thấp       | Vẫn nhanh hơn nhiều so với 2,2 s của Photon (docs: khoảng 100 ms; E1 đo)                                                |
| Model dự phòng từ chối `reasoning: none` hoặc schema chặt                 | Trung bình | `require_parameters`; E1 thử ép dự phòng; nếu cần đổi `effort` sang `low` (E-D10)                                       |
| Hết credit OpenRouter → 402                                               | Trung bình | User bật tự nạp và đặt trần chi tiêu cho key; 402 ánh xạ thành 503 `AI_UNAVAILABLE` như hôm nay                         |
| Dữ liệu chuyến đi đi qua OpenRouter và nhà cung cấp model                 | Thấp       | OpenRouter không log prompt mặc định; ghi vào docs quyền riêng tư                                                       |
| Chi phí tăng bất thường                                                   | Thấp       | Hạn mức sẵn có (100 bản nháp/ngày, 150 tin trợ lý/ngày toàn hệ thống) chặn trên khoảng $0,3/ngày; trần chi tiêu của key |
| Credit OpenRouter hết hạn sau 1 năm                                       | Thấp       | Nạp ít, bật tự nạp                                                                                                      |

## 6. Task DAG và kiểm thử

```text
O1 (env, rate limit, fixtures LocationIQ thật, xác nhận thứ tự boundingbox)
  → B1 (locationiq-client, định tuyến geocodeCandidates, nhịp 550 ms, log)
  → B2 (provider openrouter, models dự phòng, headers, servedModel)
  → F1 (ghi nguồn, chữ màn chờ)
  → E1 (đo thật, cần user đồng ý) → V1 (verifier) → O2 (docs, closeout)
```

Một nhánh `wave-e/we`, worktree `D:/tripshare-worktrees/wave-e` (user chép `.env.local` và `.env.test.local`). Không migration.

- **O1:** env schema + test; `.env.example`; rate limit; ghi 3 response thật (chạy bằng provider test có cấu hình `vitest.ai-eval.config.mts`, key từ cấu hình local của user) vào `src/modules/planning/server/__fixtures__/locationiq-*.json` (bỏ `licence`, không có key).
- **B1 — unit:** `mapLocationIqResult` với fixture thật (tên, địa chỉ, category, kind, extent, countryCode); kết quả xấu bị bỏ; 404 → `NO_RESULT`; 429 thử lại một lần rồi lỗi; 401/5xx/timeout → lỗi; `geocodeCandidates`: không key → Photon; trần ngày → Photon; lỗi → Photon; `NO_RESULT` → Photon; ngoài bán kính → Photon; Photon cũng rỗng → kết quả LocationIQ; log không chứa query/key. `plan-draft-service`: nhịp 550 ms, chuỗi lỗi đếm khi cả hai nguồn lỗi, `geocodeSources` đúng. Test cũ của bản nháp và trợ lý vẫn qua.
- **B2 — unit:** body OpenRouter có `models`, `reasoning`, `provider.require_parameters`, `response_format` strict; headers; không có `AI_FALLBACK_MODELS` thì không gửi `models`; `servedModel` được log; env: `openrouter` hợp lệ, `AI_FALLBACK_MODELS` quá 3 hoặc sai định dạng → lỗi cấu hình (tính năng ẩn như hôm nay).
- **F1 — unit:** dòng ghi nguồn hiện ở bản nháp có địa điểm và ở câu trả lời có thẻ; link đúng; E2E `plan-draft` và `assistant-flow` vẫn qua.
- **V1:** gates đầy đủ + integration + E2E từng spec; `openai` chỉ import trong `ai-client.ts`; không log query/key; LocationIQ chỉ dùng trong `geocodeCandidates`; tắt key thì hành vi như cũ (test).

## 7. Triển khai

1. **User (trước khi deploy):** đổi tên biến trong `.env.local` thành `LOCATIONIQ_API_KEY`; trên Vercel thêm `LOCATIONIQ_API_KEY`, `AI_PROVIDER=openrouter`, `AI_API_KEY=<OpenRouter key>`, `AI_MODEL=openai/gpt-6-luna`, `AI_FALLBACK_MODELS=google/gemini-3.5-flash-lite`, xóa `AI_BASE_URL` nếu có. Trên OpenRouter: mua credit (gợi ý $5, không có mức tối thiểu), bật tự nạp hoặc đặt trần chi tiêu cho key.
2. Gộp `wave-e/we` → `main` → push → Vercel deploy. Không migration.
3. Smoke: tạo một bản nháp Hội An 2 ngày và một bản Tokyo 3 ngày, đo thời gian; xem log `plan_draft` (`geocodeMs`, `geocodeSources`) và `ai_completion` (`servedModel`); hỏi trợ lý một câu có địa điểm, thấy thẻ và dòng ghi nguồn.
4. Rollback: đổi env về Gemini (`AI_PROVIDER=gemini` + key cũ) và xóa `LOCATIONIQ_API_KEY` → hành vi như hôm nay, không cần deploy lại code.

## 8. O2 — docs cần sửa và kết quả

- `docs/01-overview-final.md` (nhà cung cấp AI và geocoding), `docs/03-api-routes.md` (lỗi không đổi, ghi chú nguồn dữ liệu), `docs/04-auth-permissions.md` (dữ liệu gửi cho OpenRouter và LocationIQ), `docs/05-services.md`, `docs/09-testing-strategy.md`, `docs/10-deployment.md` (env mới, credit OpenRouter, hạn mức LocationIQ), `docs/13-ui-ux-spec.md` (dòng ghi nguồn), `docs/release-runbook.md` (smoke, rollback). STATUS: bỏ "Open decision" về model dự phòng (đã quyết).
- Kết quả thực hiện (2026-11-07):

| Task | Kết quả | Bằng chứng |
| ---- | ------- | ---------- |
| O1 | env, trần ngày, 3 fixture LocationIQ thật; `boundingbox` = [nam, bắc, tây, đông] (5/5) | `28f6d7b`, `5a41a4d` |
| B1 | `locationiq-client`, định tuyến + dự phòng Photon, nhịp 550 ms, `geocodeSources` | `57646c1`; integration 255/255 |
| B2 | `openrouter` (không `temperature`, reasoning `low`), `models`, `servedModel`, 402; dự phòng model cho provider trực tiếp | `c2146b2`, `1ecabce`, `1a4643b` |
| F1 | dòng ghi nguồn ở bản nháp và thẻ trợ lý | `3a68c42`; E2E `plan-draft` 1 passed, `assistant-flow` 2 passed |
| E1 | tiêu chí đạt với Gemini free + dự phòng | `docs/plans/we-drafts/e1-results.md`, `2a153a4` |
| V1 | PASS sau khi bật database | `docs/plans/we-drafts/v1-docs.md`, `34c7d10`, `ef083ca` |
| O2 | docs 01, 03, 04, 05, 09, 10, 13 và runbook; gộp `main` | `0afbb6e`, `51b5b2e` |

- Phát hiện: gpt-6-luna từ chối `reasoning: none` (400) và mọi endpoint của nó không nhận `temperature`, nên với `require_parameters` OpenRouter bỏ qua model và model dự phòng trả lời thay (404 "No endpoints"). Photon không truy cập được từ mạng dev trong run geocoder đầu (kết nối timeout, 5/5 lần).
- Chưa đo: thời gian trên production quá 2 bản nháp; Photon dự phòng chiếm bao nhiêu lần ngoài môi trường dev.
