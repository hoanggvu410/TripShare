# AI-01-B2 — Bản nháp docs (Orchestrator gộp ở O2)

Nguồn: code trên nhánh `agent/ai-01/b2-draft-generation`. Mỗi mục ghi file đích, vị trí chèn và nguyên văn đoạn cần chèn. B2 không sửa trực tiếp các file đích.

---

## 1. `docs/03-api-routes.md`

### 1a. Route mới

**Vị trí:** cuối mục `# 11. Community — Publish, Explore, Clone`, ngay sau `## POST /api/v1/public-plans/:publicPlanId/clone` (trước `---` và `# 12. Route summary`). Nếu B1 chèn `POST /api/v1/plan-drafts/trips` ở cùng chỗ, đặt route này **trước** route của B1.

````markdown
## `POST /api/v1/plan-drafts`

Sinh một bản nháp lịch trình bằng AI (AI-01, plan 29). Không lưu gì vào DB; client giữ bản nháp và gửi lại snapshot qua `POST /api/v1/plan-drafts/trips` khi tạo Trip. Route là nơi duy nhất gọi nhà cung cấp AI và (cho bản nháp) Photon; trình duyệt không gọi cả hai.

**Permission:** user `ACTIVE`, same-origin (`403 INVALID_ORIGIN`). Tính năng chỉ bật khi có `AI_API_KEY`.

**Request** (`planDraftRequestSchema`, strict):

```json
{
  "destination": "Đà Lạt",
  "days": 3,
  "interests": ["cafe", "nature"],
  "pace": "balanced",
  "budget": "moderate",
  "group": "friends",
  "note": "Có trẻ nhỏ"
}
```

- `destination`: trim, 2–120 ký tự; `days`: số nguyên 1–7;
- `interests`: 1–5 giá trị khác nhau trong `food`, `cafe`, `nature`, `beach`, `history`, `culture`, `shopping`, `nightlife`, `photography`, `adventure`, `family`;
- `pace`: `relaxed` | `balanced` | `packed`; `budget`: `budget` | `moderate` | `premium`; `group`: `solo` | `couple` | `friends` | `family`;
- `note`: tùy chọn, trim, ≤ 500 ký tự; rỗng coi như không gửi.

**Thứ tự xử lý:**

1. same-origin → session `ACTIVE` + body hợp lệ → có `AI_API_KEY` (không có → `503 AI_UNAVAILABLE`, chưa đếm lượt);
2. rate limit, đúng 1 lượt mỗi request, trước mọi lần gọi ra ngoài: 5/giờ và 15/ngày theo user, 100/ngày toàn hệ thống (subject `"global"`). Lượt bị lỗi do AI vẫn tính;
3. Photon tra điểm đến (không bias, tối đa 5 ứng viên). Chọn theo thứ tự: ứng viên đầu tiên là vùng (tỉnh, bang, vùng, county, country, mọi ranh giới `boundary`) hoặc thành phố (city, town, municipality) **có `extent`**; nếu không có thì vùng/thành phố đầu tiên; nếu không có nữa thì ứng viên đầu tiên (E1 lần 2: "Bangkok" ra làng ở Indonesia trước thủ đô Thái Lan). Không có ứng viên → `422 DESTINATION_NOT_FOUND`, chưa gọi AI. Tên hiển thị (`destination` của DTO, tiêu đề dự phòng) là chữ người dùng nhập (đã trim), không phải tên địa phương của Photon ("東京都");
4. gọi AI một lần; JSON không đọc được hoặc sai schema (sai hình dạng, sai số ngày, ngày không có điểm) → gọi lại **tối đa 1 lần**, kèm lỗi đầu tiên; lần gọi lại không tính thêm lượt. Vẫn lỗi → `502 AI_DRAFT_FAILED`;
5. Photon tra từng điểm bằng `searchQuery` (bias theo tâm điểm đến; từng request một, cách nhau ≥ `GEOCODE_PACING.intervalMs` = 500 ms) và lấy **ứng viên đầu tiên nằm trong bán kính** (bước 6), không phải kết quả đầu tiên (E1 lần 2: "Đại Nội Huế" đúng nằm thứ 3). Không có ứng viên nào trong bán kính (hoặc không có ứng viên) thì tra thêm bằng `name`. Vẫn không có ứng viên trong bán kính → giữ ứng viên đầu tiên tìm được để báo `TOO_FAR`; không có ứng viên nào → `NOT_FOUND`;
6. bỏ điểm không tìm thấy (`NOT_FOUND`) hoặc ngoài bán kính điểm đến (`TOO_FAR`). Bán kính = nửa đường chéo `extent` của điểm đến + 20 km, kẹp trong 30–150 km; điểm đến không có `extent` dùng sàn 30 km (ví dụ thành phố là node OSM, như Đà Lạt), trừ khi điểm đến là **vùng** không có `extent` thì sàn 150 km (`REGION_WITHOUT_EXTENT_FLOOR_KM`, E1 lần 2: Hà Giang). Còn lại < 50% số điểm AI đề xuất → `502 AI_DRAFT_FAILED`. Ngày bị lọc hết vẫn giữ với `items` rỗng và nằm trong `emptyDays`.

**Response:** `200` `PlanDraftDto`:

```json
{
  "title": "3 ngày Đà Lạt: cafe và thiên nhiên",
  "destination": "Đà Lạt",
  "durationDays": 3,
  "snapshot": {
    "schemaVersion": 1,
    "notes": "…",
    "places": [
      {
        "key": "place_1",
        "name": "Hồ Xuân Hương",
        "address": "Phường 1, Đà Lạt, Lâm Đồng, Việt Nam",
        "latitude": 11.94508,
        "longitude": 108.44872,
        "category": "lake"
      }
    ],
    "days": [
      {
        "dayIndex": 1,
        "notes": "Trung tâm thành phố",
        "items": [{ "placeKey": "place_1", "order": 0, "startTime": "07:00", "notes": "… Khoảng 90 phút." }]
      }
    ]
  },
  "dropped": [{ "dayIndex": 2, "name": "Quán X", "reason": "NOT_FOUND" }],
  "emptyDays": [],
  "interestCoverage": { "cafe": 2, "nature": 4 },
  "generatedAt": "2026-10-25T09:00:00.000Z"
}
```

**Errors:**

- `400 VALIDATION_ERROR` / `400 INVALID_JSON`: body sai;
- `401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`, `403 INVALID_ORIGIN`;
- `422 DESTINATION_NOT_FOUND`: Photon không có kết quả cho điểm đến;
- `429 RATE_LIMITED` + `Retry-After`;
- `502 AI_DRAFT_FAILED`: output bị cắt (`finish_reason = length`, không gọi lại), model từ chối (`refusal` / `content_filter`), JSON/schema lỗi cả 2 lần, hoặc còn < 50% điểm;
- `503 AI_UNAVAILABLE`: thiếu `AI_API_KEY`, nhà cung cấp trả 429, lỗi kết nối/timeout (90 s mỗi lần gọi), hoặc status ≥ 500 hai lần liền (lần đầu trả về trong 10 s thì gọi lại 1 lần sau 2 s);
- `503 GEOCODING_UNAVAILABLE`: Photon lỗi (khi tra điểm đến hoặc tra từng điểm);
- lỗi khác của nhà cung cấp (ví dụ 400/401 do cấu hình sai) → `500 INTERNAL_ERROR` và được log.

`export const maxDuration = 300`. Server không log `destination`, `note`, prompt hay output của AI.
````

### 1b. Bảng tóm tắt

**Vị trí:** `# 12. Route summary` → `## Community`, thêm một dòng cuối bảng (B1 thêm dòng `/api/v1/plan-drafts/trips`):

```markdown
| POST   | `/api/v1/plan-drafts`                      | Authenticated ACTIVE user; same-origin; cần `AI_API_KEY` |
```

### 1c. Ghi chú 502

**Vị trí:** cuối mục `GET /api/v1/trips/:tripId/place-search`, câu "Dùng 503 vì `HttpErrorStatus` dùng chung chưa có 502 và FEAT-01 không đổi error envelope." → thay bằng:

```markdown
Dùng 503 (FEAT-01 chọn khi `HttpErrorStatus` chưa có 502; AI-01 thêm 502 cho `AI_DRAFT_FAILED`, place search giữ nguyên 503).
```

---

## 2. `docs/04-auth-permissions.md`

### 2a. Bảng rate limit

**Vị trí:** `## 22.1 Rate limit (M9-B2)`, thêm vào cuối bảng (B1 thêm dòng `planDraftCreate`):

```markdown
| `POST /plan-drafts` | user id | 5 / giờ và 15 / ngày |
| `POST /plan-drafts` | `"global"` (mọi user chung) | 100 / ngày |
```

Và thêm sau bảng:

```markdown
Cửa sổ ngày bắt đầu lúc 00:00 UTC. `POST /plan-drafts` đếm đúng 1 lượt mỗi request trước khi gọi Photon/AI; lần gọi lại AI khi JSON lỗi không tính thêm, request lỗi do AI vẫn tính. Thiếu `AI_API_KEY` trả `503` trước khi đếm.
```

### 2b. Dữ liệu gửi ra nhà cung cấp AI

**Vị trí:** mục mới ngay sau `## Clone` trong `# 20. Community authorization`:

```markdown
## Bản nháp AI (AI-01)

`POST /api/v1/plan-drafts` chỉ cần user `ACTIVE`, không đọc Trip, Place, Expense hay dữ liệu tài khoản nào. Dữ liệu đi ra bên thứ ba:

- **Nhà cung cấp AI** (mặc định Google Gemini qua endpoint OpenAI-compatible, đổi bằng `AI_PROVIDER`/`AI_BASE_URL`): system prompt cố định (luật + một ví dụ Đà Lạt) và yêu cầu đã kiểm tra dưới dạng JSON: `destination`, `days`, `interests`, `pace`, `budget`, `group`, `note` (nếu có). Không gửi user id, email, tên, IP hay dữ liệu Trip. Ở free tier (D12), Google dùng nội dung gửi lên và câu trả lời để cải thiện sản phẩm; form hiện câu D9 dặn không nhập thông tin cá nhân vào `note`.
- **Photon** (`GEOCODING_BASE_URL`, mặc định `photon.komoot.io`): tên điểm đến, rồi `searchQuery`/`name` của từng điểm AI đề xuất, kèm tọa độ tâm điểm đến làm bias. Như place search: header `User-Agent: TripShare/0.1 (+APP_URL)`, không có dữ liệu user.

Trình duyệt không gọi nhà cung cấp AI hay Photon. Log chỉ có model, `usage` (token vào/ra), thời gian, số lần gọi và số điểm bị bỏ; không bao giờ có `destination`, `note`, prompt hay output. Bản nháp không được lưu.
```

---

## 3. `docs/05-services.md`

**Vị trí:** mục mới `# 20.1 planDraftService (AI-01)` ngay sau `# 20. clonePlanService` (trước `# 21. Transaction boundaries`). Nếu B1 thêm mục cho `createTripFromSnapshot`/`createTripFromDraft` ở cùng chỗ, đặt mục này sau mục của B1.

````markdown
# 20.1 planDraftService (AI-01)

`src/modules/community/server/plan-draft-service.ts`: `generatePlanDraft(userId, input, provider = getAiProvider())` → `PlanDraftDto`. Không dùng DB, không transaction. Route (`POST /api/v1/plan-drafts`) đã kiểm origin, user `ACTIVE`, body và rate limit trước khi gọi.

```text
geocodeCandidates(destination)                  → chọn vùng/thành phố có extent > vùng/thành phố > đầu tiên;
                                                  không có: 422 DESTINATION_NOT_FOUND (chưa gọi AI)
                                                  radius = DEFAULT_REGION_RADIUS, hoặc sàn 150 km cho vùng không extent
provider.generateJson(system, user, schema)     → parseAiPlanDraft
  AiInvalidJsonError hoặc parse lỗi             → gọi lại 1 lần, user message + issue đầu tiên
  vẫn lỗi                                       → 502 AI_DRAFT_FAILED
geocodeCandidates(searchQuery, tâm)             → ứng viên đầu tiên trong bán kính; không có thì (name, tâm);
                                                  tuần tự, cách nhau ≥ 500 ms; ItemGeocode FOUND/NOT_FOUND
buildPlanDraft({ …, radius })                   → lọc TOO_FAR theo regionRadiusKm, gộp trùng, đánh key/order
isPlanDraftUsable                               → sai: 502 AI_DRAFT_FAILED
```

Một dòng log `plan_draft` mỗi request (outcome, số lần gọi, thời gian, số điểm đề xuất/giữ/bỏ, số ngày trống, điểm đến có `extent` không).

**Lớp provider** (`community/server/ai-client.ts`, file duy nhất import package `openai`):

- `interface AiProvider { generateJson(system, userJson, schema: AiJsonSchema): Promise<unknown> }`: trả JSON đã parse (chưa kiểm zod). `AiInvalidJsonError` (rỗng/không phải JSON, gọi lại được); `AppError 502 AI_DRAFT_FAILED` khi `finish_reason = length` hoặc refusal/`content_filter`; `AppError 503 AI_UNAVAILABLE` khi `RateLimitError`, `APIConnectionError` (gồm timeout) hoặc status ≥ 500 (sau 1 lần gọi lại, xem dưới); lỗi khác (400/401) giữ nguyên → 500 có log.
- `createOpenAiCompatibleProvider({ provider, apiKey, baseUrl, model })`: SDK `openai` với `maxRetries: 0`, timeout 90 s mỗi request, `max output 8000`; `response_format` và tham số theo `PROVIDER_OPTIONS[AI_PROVIDER]`. Status ≥ 500 trả về trong `AI_SERVER_ERROR_RETRY.maxFailedAfterMs` (10 s) được gọi lại **1 lần** sau `delayMs` (2 s), cùng request (E1 lần 2: Gemini 503 trả về sau 1,5–5,3 s); 429, timeout, lỗi kết nối và 5xx chậm không gọi lại, nên trường hợp xấu nhất vẫn trong `maxDuration`. Mỗi lần thất bại ghi một dòng `ai_provider_unavailable` (`attempt`, `status`, `retrying`); dòng `ai_completion` có `attempts`.
- `getAiProvider()`: đọc `getAiEnvironment()`; thiếu `AI_API_KEY` → `503 AI_UNAVAILABLE`.
- `PROVIDER_OPTIONS`:

| `AI_PROVIDER` | Base URL mặc định | Model mặc định | JSON | Tham số |
|---|---|---|---|---|
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai/` | `gemini-3.5-flash-lite` | `json_schema` strict | `max_tokens`, `temperature 0.4`, `reasoning_effort: "low"` |
| `openai` | `https://api.openai.com/v1` | `gpt-5.4-nano` | `json_schema` strict | `max_completion_tokens`, không `temperature`, `reasoning_effort: "none"` |
| `deepseek` | `https://api.deepseek.com` | `deepseek-flash` | `json_object` | `max_tokens`, `temperature 0.4`, `reasoning_effort: "none"` |
| `groq` | `https://api.groq.com/openai/v1` | `openai/gpt-oss-20b` | `json_schema` strict | `max_tokens`, `temperature 0.4`, `reasoning_effort: "low"` |
| `custom` | bắt buộc `AI_BASE_URL` | bắt buộc `AI_MODEL` | `json_object` | `max_tokens`, `temperature 0.4`, không tham số reasoning |

**Prompt** (`community/server/plan-draft-prompt.ts`): system prompt cố định (không ngày giờ/id; test ghim bằng SHA-256, đổi prompt phải cập nhật hash và chạy lại E1), gồm luật §5.3, mô tả từng trường schema bằng chữ và ví dụ Đà Lạt 2 ngày (từ `scripts/sample-plans-data.mjs`). User message = yêu cầu đã kiểm tra dưới dạng JSON; lần gọi lại thêm dòng "Your previous answer was rejected: <issue>".

**Geocoding** (`planning/server/place-search-service.ts`): `geocodeCandidates(query, bias?)` → tối đa 5 kết quả Photon dùng được, đúng thứ tự Photon (cùng request, mapping, khử trùng và Data Cache với `searchPlaces`), mỗi kết quả có `name`, `address`, tọa độ, `category`, `extent` và `kind`; truy vấn rỗng hoặc không có kết quả → `[]`; không cần quyền Trip; lỗi → `503 GEOCODING_UNAVAILABLE`. `extent` của Photon là `[minLon, maxLat, maxLon, minLat]` (đối chiếu response thật "Lam Dong", 2026-10-25), đổi sang `{ west, south, east, north }`; chỉ feature từ way/relation (ví dụ tỉnh) mới có, thành phố là node (Đà Lạt) thì `extent = null`. `kind` (`mapPhotonPlaceKind`): `region` = `place` state/province/region/county/country hoặc mọi `osm_key=boundary` (gồm `boundary=historic`, như "Tỉnh Hà Giang"); `city` = city/town/municipality; `locality` = village, hamlet, suburb, quarter, neighbourhood, …; dự phòng theo `type` của Photon; còn lại `other`.
````

**Vị trí phụ:** `# 24. Dependency direction` (nếu có danh sách phụ thuộc theo module) thêm: "`community` → `planning` (`geocodeCandidates`) cho bản nháp AI".

---

## 4. `docs/09-testing-strategy.md`

**Vị trí:** thay mục `## Future AI` (cuối `# 14. Community tests`) bằng:

```markdown
## Bản nháp AI (AI-01)

CI không gọi nhà cung cấp AI hay Photon thật.

- `plan-draft-service.test.ts`: `AiProvider` mock (không mock package `openai`) và `geocodeCandidates` mock: luồng thành công; `DESTINATION_NOT_FOUND` không gọi AI; chọn điểm đến (Bangkok: bỏ làng đứng đầu, lấy thành phố có `extent`; vùng/thành phố không `extent`; ứng viên đầu tiên); vùng không `extent` → sàn 150 km, thành phố không `extent` → 30 km; ứng viên trong bán kính thay vì kết quả đầu tiên; tra bằng `name` chỉ khi không có ứng viên trong bán kính, cứu được điểm; tất cả ở xa → `TOO_FAR`; tên hiển thị = chữ người dùng nhập; bỏ `NOT_FOUND`/`TOO_FAR`; bán kính sàn 30 km khi không có `extent`, rộng hơn và chạm trần 150 km với `extent` tỉnh; ngày bị lọc hết → `emptyDays`, vẫn 200; < 50% → 502; JSON lỗi hoặc sai số ngày rồi đúng → 2 lần gọi, issue nằm trong tin nhắn gọi lại, service không tự đếm rate limit; lỗi cả 2 lần → 502; không gọi lại khi 502 cắt/từ chối hoặc 503; Photon lỗi giữa chừng → 503; Photon từng request một, cách nhau đúng khoảng pacing; log không chứa `note`, `destination` hay nội dung AI.
- `ai-client.test.ts`: client `openai` giả (giữ lớp lỗi thật của SDK): mỗi `AI_PROVIDER` đúng base URL, model, `response_format` và tham số; `AI_BASE_URL`/`AI_MODEL` ghi đè; thiếu key → 503 và `isPlanDraftEnabled()` false; `custom` thiếu URL/model → lỗi cấu hình; `length`, refusal, `content_filter` → 502; rỗng/không phải JSON → `AiInvalidJsonError`; 429, lỗi kết nối, timeout → 503 không gọi lại; 5xx nhanh → gọi lại 1 lần sau 2 s (fake timers), thành công hoặc 503; 5xx chậm không gọi lại; 400/401 giữ nguyên; log từng lần thử, không chứa prompt, request, output hay key.
- `plan-draft-prompt.test.ts`: system prompt cố định (SHA-256), có luật "chỉ JSON" và chữ "json", mô tả mọi trường; ví dụ few-shot qua `aiPlanDraftSchema` và `parseAiPlanDraft` không cần sửa.
- `place-search-service.test.ts`: fixture Photon thật đã cắt gọn (Đà Lạt không có `extent`, Lâm Đồng có) cho thứ tự `extent`; fixture dựng lại từ truy vấn tay ngày 2026-10-26 (Bangkok: 2 làng Indonesia trước thành phố; Hà Giang: `boundary=historic`) cho `kind`; `geocodeCandidates` giữ thứ tự Photon, khử trùng như `searchPlaces`, không kiểm quyền Trip.
- `src/app/api/v1/plan-drafts/route.test.ts`: unit với Prisma mock (session, origin, body và rate limit thật): 200 đếm 3 rule đúng 1 lần trước khi sinh; 401; 403 `ACCOUNT_DISABLED`; 403 `INVALID_ORIGIN`; 400; 429 + `Retry-After` (user và global); 503 thiếu key trước khi đếm.
- E1 (chạy tay, không thuộc CI): `scripts/eval-plan-draft.mjs`, 13 yêu cầu, ≥ 2 model, key free tier (plan 29 §5.5).
```

---

## 5. `docs/10-deployment.md`

### 5a. Danh sách biến

**Vị trí:** `# 8. Environment variables`, khối `text`, thêm sau `GEOCODING_BASE_URL (tùy chọn)`:

```text
AI_API_KEY, AI_PROVIDER, AI_BASE_URL, AI_MODEL (tùy chọn; không có AI_API_KEY thì tắt bản nháp AI)
```

### 5b. Mục mới

**Vị trí:** ngay sau `## Geocoding (tìm kiếm Place, FEAT-01)` (trước `## Tile bản đồ`):

```markdown
## Bản nháp AI (AI-01)

Bốn biến server-only, đều tùy chọn (`src/shared/env/schema.ts`, `aiEnvironmentSchema`):

| Biến | Ý nghĩa |
|---|---|
| `AI_API_KEY` | Key của nhà cung cấp AI. Không đặt (hoặc rỗng) thì tính năng **ẩn hoàn toàn**: không có lối vào "Plan with AI", `/trips/new/draft` trả 404, `POST /api/v1/plan-drafts` trả `503 AI_UNAVAILABLE` |
| `AI_PROVIDER` | `gemini` (mặc định) \| `openai` \| `deepseek` \| `groq` \| `custom`. Chọn chế độ JSON, tên tham số và URL/model mặc định (bảng `PROVIDER_OPTIONS`, `docs/05` §20.1) |
| `AI_BASE_URL` | URL `http(s)` của endpoint OpenAI-compatible; mặc định theo `AI_PROVIDER`. Bắt buộc khi `custom` |
| `AI_MODEL` | Tên model; mặc định theo `AI_PROVIDER` (`gemini` → `gemini-3.5-flash-lite`). Bắt buộc khi `custom` |

Giá trị sai (provider lạ, URL không phải `http(s)`, `custom` thiếu URL/model) là lỗi cấu hình: trang bản nháp và route trả 500, các route khác không bị ảnh hưởng. Đổi nhà cung cấp hay model chỉ là đổi biến rồi redeploy, không sửa code. Khi đổi `AI_PROVIDER` thì sửa tên nhà cung cấp trong câu thông báo D9 trên form.

**Free tier (D12):** hiện chỉ dùng free tier, không bật thanh toán. Hạn mức của Gemini tính theo **project** (không theo key) và chỉ xem được trong AI Studio (`aistudio.google.com/rate-limit`); project hiện tại với `gemini-3.5-flash-lite`: RPD 500, khoảng RPM 15 / TPM 250K (đọc 2026-10-25), RPD reset lúc nửa đêm giờ Thái Bình Dương. Giới hạn của app (5/giờ, 15/ngày mỗi user, 100/ngày toàn hệ thống; mỗi bản nháp tối đa 2 lần gọi AI, mỗi lần gọi thêm tối đa 1 request khi nhà cung cấp trả 5xx nhanh; SDK không tự thử lại) giữ dưới RPD. Vượt hạn mức → nhà cung cấp trả 429 → `503 AI_UNAVAILABLE`. Ở free tier, Google dùng dữ liệu gửi lên để cải thiện sản phẩm; điều khoản Gemini chỉ cho Paid Services khi phục vụ người dùng EEA/Thụy Sĩ/Anh.

**Bật paid tier sau (tùy chọn, chỉ là cấu hình phía nhà cung cấp):** AI Studio → API keys/Projects → "Set up billing" cho project, liên kết Cloud Billing account và nạp trước tối thiểu 5 USD (Prepay). Key hiện có thừa hưởng tier và billing của project. Khi bật thì sửa câu D9 (bỏ "which may use it to improve its models") và có thể nâng giới hạn D2 trong `src/shared/http/rate-limit.ts`.

**Vercel:** thêm `AI_API_KEY` (và các biến khác nếu khác mặc định) vào Production; `.env.local` cho local. Route `POST /api/v1/plan-drafts` khai `maxDuration = 300` (cần Fluid compute như mục "Thời gian chạy hàm trên Vercel"): tối đa 2 lần gọi AI × 90 s cộng Photon.
```

### 5c. Mục `# 20. Future AI infrastructure`

**Vị trí:** đầu mục, thêm một câu:

```markdown
AI-01 (bản nháp lịch trình) chỉ gọi một nhà cung cấp OpenAI-compatible qua `AI_*` (mục "Bản nháp AI"), không có embedding, vector store hay pipeline đọc dữ liệu Trip; phần dưới vẫn là phạm vi tương lai.
```

---

## 6. `.env.example`

**Vị trí:** ngay sau khối `GEOCODING_BASE_URL=`:

```dotenv
# Optional AI plan draft (AI-01, server-side only). Without AI_API_KEY the feature is hidden.
# AI_PROVIDER: gemini (default) | openai | deepseek | groq | custom. It picks the JSON mode,
# request parameters and the default AI_BASE_URL and AI_MODEL; custom requires both.
# Free tier only for now (docs/10-deployment.md, "Bản nháp AI").
AI_API_KEY=
AI_PROVIDER=
AI_BASE_URL=
AI_MODEL=
```
