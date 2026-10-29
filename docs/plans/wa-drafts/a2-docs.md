# WA-A2 — Docs draft (gợi ý điểm đến, bản nháp AI bền hơn, budget trong prompt)

Task WA-A2 không sửa docs dùng chung; Orchestrator chép các đoạn dưới vào đúng chỗ ở O2. Mỗi mục ghi file, vị trí chèn và văn bản. Nguồn: plan 30 §2 (A-D2, A-D6–A-D10), §4.3; code trên branch `agent/wa/a2-destinations`.

Ghi chú về O1: giới hạn `note` 500 → 200 (A-D3), nhịp Packed 4–5 (A-D4) và trường `destinationPlace` là của O1; các đoạn dưới có nhắc tới cho đủ, nếu O2 đã ghi phần O1 thì chỉ giữ phần A2.

---

## 1. `docs/03-api-routes.md`

### 1.1 Route mới — chèn ngay sau mục `GET /api/v1/trips/:tripId/place-search?q=&lat=&lon=` (trước `---` / `# 6. Plan — Comments`)

```markdown
---

## `GET /api/v1/destinations/suggest?q=`

Gợi ý thành phố/tỉnh/quốc gia khi người dùng gõ ô điểm đến (Đợt A, plan 30 §4.3) ở form tạo Trip và form Plan with AI. Proxy server-side tới cùng geocoder Photon như place search; trình duyệt không gọi Photon. Route không đọc hay ghi DB ngoài session và rate limit.

**Permission:** user `ACTIVE` đã đăng nhập (A-D8); không cần Trip. Không cần same-origin (GET, không đổi dữ liệu).

**Thứ tự:** session `ACTIVE` → rate limit `destinationSuggest` 60 request/phút theo user id (đếm trước khi kiểm query, như place search) → `destinationSuggestQuerySchema` → Photon.

**Query:** `q` bắt buộc, trim, 2–80 ký tự; sai hoặc thiếu → `400 VALIDATION_ERROR`.

**Upstream:** `<GEOCODING_BASE_URL>/api/?q=&limit=10`, không `lang`, không bias; timeout 5 s; `User-Agent: TripShare/0.1 (+APP_URL)`; Next `fetch` với `next: { revalidate: 86400 }` (Data Cache, như place search). Xin 10 kết quả vì danh sách chỉ giữ thành phố và vùng, còn một tiền tố ngắn ("Ha") khớp cả đường và POI.

**Response:** `200` `DestinationSuggestResponseDto`, tối đa 5 kết quả theo thứ tự Photon, có thể rỗng:

    {
      "results": [
        {
          "name": "Đà Lạt",
          "label": "Đà Lạt · Lâm Đồng, Việt Nam",
          "countryCode": "VN",
          "latitude": 11.9402416,
          "longitude": 108.4375758,
          "extent": null,
          "kind": "city"
        }
      ]
    }

Mapping từ Photon feature (dùng lại mapping của place search, rồi):

- chỉ giữ `kind` `city` (place city/town/municipality, hoặc `type` city) và `region` (place state/province/region/county/country, mọi `osm_key=boundary`, hoặc `type` state/county/country); quốc gia tính là `region`; bỏ `locality` và `other`;
- `name` = tên Photon (như place search), cắt 120 ký tự (bằng giới hạn `destination` của Trip và `destinationPlace.name`);
- `label` = `name`, rồi ` · ` + `state`, `country` nối bằng `", "`, bỏ phần rỗng, phần trùng `name` và phần lặp (không phân biệt hoa thường); không còn phần nào thì `label = name`;
- `countryCode` = `countrycode` của Photon viết hoa, chỉ nhận đúng 2 chữ cái `A–Z`, không thì `null`;
- `extent` = `extent` Photon `[minLon, maxLat, maxLon, minLat]` đổi sang `{ west, south, east, north }`, hoặc `null`;
- kết quả trùng `label` chỉ giữ cái đầu tiên.

Mỗi kết quả (bỏ `label`) là một `destinationPlace` hợp lệ cho `POST /api/v1/plan-drafts`.

**Errors:**

- `400 VALIDATION_ERROR`: `q` sai;
- `401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`;
- `429 RATE_LIMITED` + `Retry-After`;
- `503 GEOCODING_UNAVAILABLE`: lỗi mạng, timeout, upstream non-2xx hoặc body không phải FeatureCollection. UI hiện gợi ý nhẹ "Suggestions unavailable", vẫn gõ tự do được.

Server không log `q`.
```

### 1.2 Bảng route — mục `## Plan` (bảng tổng hợp ở cuối file), thêm dòng ngay sau dòng `/api/v1/trips/:tripId/place-search`

```markdown
| GET    | `/api/v1/destinations/suggest`                                 | Authenticated ACTIVE user                       |
```

### 1.3 `POST /api/v1/plan-drafts` — thay các đoạn sau

**Request** — thêm vào khối JSON ví dụ và danh sách trường (sau dòng `note`):

```markdown
- `note`: tùy chọn, trim, ≤ 200 ký tự (Đợt A, A-D3; trước là 500); rỗng coi như không gửi;
- `destinationPlace`: tùy chọn (Đợt A), gợi ý người dùng đã chọn từ `GET /api/v1/destinations/suggest`: `{ name (1–120), countryCode ("VN", 2 chữ hoa, hoặc null), latitude, longitude, extent ({ west, south, east, north } hoặc null), kind ("region" | "city") }`, strict, tọa độ trong khoảng hợp lệ. Client gửi khi đã chọn gợi ý và bỏ khi người dùng sửa chữ trong ô.
```

**Thứ tự xử lý, bước 3** — thay câu đầu bằng:

```markdown
3. Có `destinationPlace` → dùng luôn tọa độ, `extent` và `kind` của nó, **không** tra Photon cho điểm đến (nên Photon lỗi ở bước này không xảy ra). Không có → Photon tra điểm đến (không bias, tối đa 5 ứng viên). Chọn theo thứ tự: … (giữ nguyên phần còn lại của bước 3). Bán kính (bước 6) tính như nhau cho cả hai đường: vùng không `extent` → sàn 150 km. Tên hiển thị luôn là chữ người dùng nhập (`destination`), không phải `destinationPlace.name` hay tên Photon;
```

**Bước 4** — thêm câu cuối:

```markdown
User message gửi AI có thêm `budgetPerPersonPerDay`: khoảng tiền của mức `budget` theo VND/người/ngày, chưa gồm vé máy bay (A-D2), ví dụ `"500,000–2,000,000 VND per person per day, flights excluded"`. Trong nước hay nước ngoài theo `destinationPlace.countryCode` (`VN` hoặc không có gợi ý/không có mã → trong nước, A-D6).
```

**Bước 5** — thay cả bước:

```markdown
5. Photon tra **mỗi điểm đúng 1 lần** bằng `searchQuery` (bias theo tâm điểm đến, tối đa 5 ứng viên; Đợt A, A-D10 bỏ lần tra lại bằng `name`) và lấy **ứng viên đầu tiên nằm trong bán kính** (bước 6), không phải kết quả đầu tiên (E1 lần 2: "Đại Nội Huế" đúng nằm thứ 3). Không có ứng viên nào trong bán kính → giữ ứng viên đầu tiên để báo `TOO_FAR`; không có ứng viên nào → `NOT_FOUND`. **Photon lỗi khi tra một điểm** (lỗi mạng, timeout, non-2xx, body sai) → điểm đó tính `NOT_FOUND`, tra tiếp các điểm sau; bản nháp vẫn trả về nếu qua ngưỡng 50% ở bước 6 (A-D9). Sau **3 lần Photon lỗi liên tiếp** (`PHOTON_ERROR_STREAK_LIMIT`) mọi điểm còn lại tính `NOT_FOUND` mà không gọi Photon (Photon sập thì bản nháp kết thúc nhanh thay vì chờ timeout từng điểm); một lần tra thành công đặt lại chuỗi đếm. Điểm không có ứng viên (`[]`) không phải lỗi và cũng đặt lại chuỗi;
```

**Đoạn pacing ngay sau danh sách bước** — thay bằng:

```markdown
Mọi request Photon của một bản nháp (bước 3 nếu có, và bước 5) đi tuần tự, bắt đầu cách nhau ≥ `GEOCODE_PACING.intervalMs` = 500 ms (giãn cách tính theo từng bản nháp), kể cả sau một lần lỗi. Cả bản nháp có hạn chót `DRAFT_DEADLINE.ms` = 270 s tính từ lúc bắt đầu: không request Photon nào bắt đầu sau hạn, khi đó trả `503 GEOCODING_UNAVAILABLE` (hạn chót không bị coi là lỗi của một điểm).
```

**Errors** — thay hai dòng:

```markdown
- `502 AI_DRAFT_FAILED`: output bị cắt (`finish_reason = length`, không gọi lại), model từ chối (`refusal` / `content_filter`), JSON/schema lỗi cả 2 lần, hoặc còn < 50% điểm mà **không** có điểm nào bị bỏ vì Photon lỗi;
- `503 GEOCODING_UNAVAILABLE`: Photon lỗi khi tra **điểm đến** (chỉ khi không có `destinationPlace`); còn < 50% điểm và **ít nhất 1 điểm** bị bỏ vì Photon lỗi ("Map search is unavailable, so too few places could be checked."); hoặc bản nháp chạm hạn chót 270 s. Photon lỗi ở vài điểm mà vẫn còn ≥ 50% thì bản nháp vẫn `200`;
```

---

## 2. `docs/04-auth-permissions.md`

### 2.1 Mục bản nháp AI, gạch đầu dòng **Nhà cung cấp AI** — thay danh sách trường

```markdown
… yêu cầu đã kiểm tra dưới dạng JSON: `destination`, `days`, `interests`, `pace`, `budget`, `budgetPerPersonPerDay` (khoảng tiền cố định theo mức budget, Đợt A), `group`, `note` (nếu có). `destinationPlace` (tọa độ gợi ý) không gửi cho AI. Không gửi user id, …
```

### 2.2 Cùng mục, gạch đầu dòng **Photon** — thay bằng

```markdown
- **Photon** (`GEOCODING_BASE_URL`, mặc định `photon.komoot.io`): tên điểm đến (chỉ khi người dùng không chọn gợi ý), rồi `searchQuery` của từng điểm AI đề xuất (mỗi điểm 1 lần, Đợt A A-D10), kèm tọa độ tâm điểm đến làm bias; tuần tự, cách nhau ≥ 500 ms. Gợi ý điểm đến (`GET /api/v1/destinations/suggest`) gửi chữ người dùng đang gõ (≥ 2 ký tự, client debounce). Như place search: header `User-Agent: TripShare/0.1 (+APP_URL)`, không có dữ liệu user.
```

### 2.3 Bảng rate limit — thêm dòng ngay sau `GET /trips/:tripId/place-search`

```markdown
| `GET /destinations/suggest` | user id | 60 / phút |
```

### 2.4 Bảng/mục quyền theo route (nếu có danh sách route cần đăng nhập)

```markdown
`GET /api/v1/destinations/suggest` chỉ cần user `ACTIVE` đã đăng nhập (A-D8), không đọc Trip; không cần same-origin vì là GET không đổi dữ liệu.
```

---

## 3. `docs/05-services.md`

### 3.1 `# 11.1 placeSearchService` → `## Functions` — thay khối code

```ts
searchPlaces(userId, tripId, query) // query đã parse bằng placeSearchQuerySchema ở route
mapPhotonResponse(body)             // thuần: FeatureCollection → tối đa 5 PlaceSearchResultDto
mapPhotonFeature(feature)           // thuần: một feature → DTO hoặc null
geocodeCandidates(query, bias?)     // AI-01: tối đa 5 GeocodeCandidate, không kiểm quyền Trip
suggestDestinations(query)          // Đợt A: tối đa 5 DestinationSuggestionDto (city/region)
mapPhotonArea(feature)              // thuần: { countryCode, state, country }
toDestinationSuggestion(candidate)  // thuần: city/region → DTO, kind khác → null
```

Thêm đoạn ngay sau đoạn `GEOCODING_BASE_URL …` cuối mục 11.1:

```markdown
**Gợi ý điểm đến** (Đợt A): `suggestDestinations(query)` không kiểm quyền Trip (route `GET /api/v1/destinations/suggest` đã kiểm user `ACTIVE` và rate limit). Cùng `fetchPhoton` (timeout, User-Agent, Data Cache 1 ngày) nhưng `limit=10`, không bias; map như `geocodeCandidates`, giữ `kind` `city`/`region`, khử trùng theo `label`, tối đa 5. Mapping: `docs/03-api-routes.md` route `destinations/suggest`.
```

### 3.2 `# 20.2 planDraftService (AI-01)` — thay khối `text` luồng

```text
destinationPlace có?                            → có: dùng tọa độ/extent/kind của gợi ý, không tra Photon
geocodeCandidates(destination)                  → không: chọn vùng/thành phố có extent > vùng/thành phố > đầu tiên;
                                                  không có: 422 DESTINATION_NOT_FOUND (chưa gọi AI)
                                                  Photon lỗi: 503 GEOCODING_UNAVAILABLE (chưa gọi AI)
                                                  radius = DEFAULT_REGION_RADIUS, hoặc sàn 150 km cho vùng không extent
provider.generateJson(system, user, schema)     → parseAiPlanDraft
  AiInvalidJsonError hoặc parse lỗi             → gọi lại 1 lần, user message + issue đầu tiên
  vẫn lỗi                                       → 502 AI_DRAFT_FAILED
geocodeCandidates(searchQuery, tâm)             → 1 lần mỗi điểm (A-D10); ứng viên đầu tiên trong bán kính,
                                                  không có thì ứng viên đầu tiên (→ TOO_FAR); rỗng → NOT_FOUND;
                                                  Photon lỗi → NOT_FOUND cho riêng điểm đó (A-D9);
                                                  3 lỗi liên tiếp → các điểm còn lại NOT_FOUND, không gọi Photon
buildPlanDraft({ …, radius })                   → lọc TOO_FAR theo regionRadiusKm, gộp trùng, đánh key/order
isPlanDraftUsable                               → sai (< 50%): có điểm mất vì Photon lỗi → 503 GEOCODING_UNAVAILABLE,
                                                  không có → 502 AI_DRAFT_FAILED
```

Thay đoạn ngay dưới:

```markdown
Mọi lần gọi `geocodeCandidates` của một bản nháp (điểm đến nếu có, và từng điểm) đi qua `photonPacer`: tuần tự, bắt đầu cách nhau ≥ `GEOCODE_PACING.intervalMs` (500 ms), và không bắt đầu sau hạn chót `DRAFT_DEADLINE.ms = 270_000` tính từ lúc bắt đầu bản nháp (→ `503 GEOCODING_UNAVAILABLE`), để Photon chậm không đẩy request quá `maxDuration` 300 s. Lỗi hạn chót do pacer ném, ngoài lời gọi Photon, nên không bị tính là lỗi của một điểm. Chỉ `AppError GEOCODING_UNAVAILABLE` (lỗi Photon) được đổi thành `NOT_FOUND`; lỗi khác vẫn ném ra. Sau `PHOTON_ERROR_STREAK_LIMIT = 3` lỗi Photon liên tiếp, các điểm còn lại bị đánh `NOT_FOUND` ngay, không qua pacer; lần tra thành công (kể cả không có ứng viên) đặt lại chuỗi. Tên hiển thị của điểm đến là chữ người dùng nhập, không phải tên Photon hay `destinationPlace.name`.

Một dòng log `plan_draft` mỗi request (outcome, số lần gọi, thời gian, số điểm đề xuất/giữ/bỏ, `droppedPhotonError` = số điểm bị bỏ vì Photon lỗi, `skippedAfterPhotonErrors` = số điểm không tra vì đã 3 lỗi liên tiếp (cả hai nằm trong `droppedNotFound`); outcome `GEOCODING_UNAVAILABLE` khi bản nháp < 50% vì Photon, số ngày trống, điểm đến có `extent` không, `destinationPicked` = có `destinationPlace` không). Chỉ số đếm và boolean.
```

### 3.3 Cùng mục, đoạn **Prompt** — thêm câu cuối

```markdown
User message có thêm `budgetPerPersonPerDay` (`planDraftBudgetText`): khoảng tiền của mức budget từ `PLAN_DRAFT_BUDGET_RANGES_VND[planDraftBudgetScope(destinationPlace?.countryCode)]`, dạng "under 500,000 VND per person per day, flights excluded" / "500,000–2,000,000 VND …" / "over 2,000,000 VND …" (số nhóm bằng dấu phẩy viết tay, không phụ thuộc locale). System prompt mô tả trường này và luật 5 yêu cầu chọn ăn uống, vé, hoạt động vừa khoảng tiền; ví dụ request trong system prompt nay chính là user message của ví dụ Đà Lạt (có `budgetPerPersonPerDay`). Hash SHA-256 đã cập nhật (Đợt A A2); E1 chưa chạy lại cho prompt này (A2 không được gọi AI thật).
```

### 3.4 Cùng mục, đoạn **Geocoding** — thêm câu

```markdown
Mỗi `GeocodeCandidate` có thêm `countryCode` (`countrycode` Photon viết hoa, 2 chữ cái, hoặc `null`), `state`, `country` (Đợt A, `mapPhotonArea`).
```

---

## 4. `docs/09-testing-strategy.md`

Trong danh sách unit test AI-01 (các dòng `plan-draft-service.test.ts`, `place-search-service.test.ts`, `src/app/api/v1/plan-drafts/route.test.ts`), thay/thêm:

```markdown
- `plan-draft-service.test.ts` (Đợt A thay phần tra bằng `name`): mỗi điểm đúng 1 lần tra bằng `searchQuery`, không tra bằng `name` kể cả khi tra bằng tên sẽ cứu được điểm; Photon lỗi ở một điểm → chỉ điểm đó `NOT_FOUND`, tra tiếp, bản nháp 200, log `droppedPhotonError`; pacing giữ nguyên quanh lần lỗi; Photon sập (mọi điểm lỗi) → sau 3 lỗi liên tiếp không gọi Photon nữa (đúng 1 + 3 request), 503, log `skippedAfterPhotonErrors`; tra thành công đặt lại chuỗi, lỗi xen kẽ còn ≥ 50% → 200; < 50% có ≥ 1 điểm lỗi Photon → 503; < 50% không có lỗi Photon → 502; hạn chót vẫn 503 khi các điểm đang lỗi; lỗi không phải Photon vẫn ném ra; Photon lỗi khi tra điểm đến (không có `destinationPlace`) → 503, không gọi AI; `destinationPlace`: không tra điểm đến, bias theo tọa độ gợi ý, tên hiển thị = chữ người dùng, vùng không `extent` → 150 km, thành phố không `extent` → 30 km, `extent` của gợi ý mở rộng bán kính; có gợi ý + Photon lỗi một số điểm → vẫn 200. Các test cũ (chọn điểm đến, retry AI, log không chứa nội dung) giữ nguyên.
- `plan-draft-prompt.test.ts`: hash mới; ví dụ request = user message; `budgetPerPersonPerDay` đúng khoảng cho `VN` (trong nước), `JP` (nước ngoài), không gợi ý hoặc `countryCode: null` (trong nước), cả 3 mức; thứ tự key cố định; lần gọi lại mang cùng khoảng; `destinationPlace` không gửi cho AI.
- `place-search-service.test.ts`: fixture Photon thật có `countrycode` ("VN"); `mapPhotonArea` (viết hoa, mã sai → `null`); `label` (bỏ phần trùng tên/lặp); chỉ giữ `city`/`region` (quốc gia là `region`); tên cắt 120; `suggestDestinations` gửi `limit=10`, cùng header/timeout/Data Cache, không kiểm quyền Trip, tối đa 5, khử trùng theo `label`, mỗi kết quả qua `planDraftDestinationPlaceSchema`; lỗi upstream → 503 và không log query.
- `src/app/api/v1/destinations/suggest/route.test.ts`: unit với Prisma mock (session và rate limit thật), service mock: 200 `{ results }` (đếm rule `destinationSuggest` đúng 1 lần, trước khi gọi service, `q` đã trim); 200 rỗng; 401; 403 `ACCOUNT_DISABLED`; 429 + `Retry-After` ≤ 60; 400 (thiếu, rỗng, 1 ký tự, 81 ký tự); biên 2 và 80 ký tự; 503 `GEOCODING_UNAVAILABLE`.
```

---

## 5. `docs/10-deployment.md`

### 5.1 Đoạn "Photon là **điểm lỗi duy nhất** …" — thay bằng

```markdown
Photon là upstream duy nhất của place search (FEAT-01), gợi ý điểm đến (Đợt A) và bản nháp AI (AI-01). Khi Photon sập hoặc từ chối: place search và gợi ý điểm đến trả `503 GEOCODING_UNAVAILABLE` (form vẫn gõ tự do được); bản nháp AI chỉ trả 503 khi lỗi ở bước tra **điểm đến** (người dùng không chọn gợi ý) — lỗi khi tra từng điểm làm điểm đó bị bỏ (`NOT_FOUND`), bản nháp vẫn trả về nếu còn ≥ 50% điểm, không thì `503 GEOCODING_UNAVAILABLE` (Đợt A, A-D9; Orchestrator chốt 2026-10-29). Sau 3 lỗi Photon liên tiếp bản nháp ngừng gọi Photon cho các điểm còn lại, nên Photon sập chỉ tốn tối đa 3 request (mỗi request ≤ 5 s) cho phần điểm. Trong E1 của AI-01 (~250 request Photon trong ~1 giờ), Photon public từ chối/hết giờ ở 2 đợt, kể cả từ mạng khác. Từ Đợt A mỗi bản nháp gửi 1 request cho điểm đến (0 nếu đã chọn gợi ý) + 1 request mỗi điểm (đến 35 với 7 ngày nhịp Packed; tối đa 56 = 7 × `PLAN_DRAFT_MAX_ITEMS_PER_DAY`), tuần tự, cách nhau ≥ 500 ms. Gợi ý điểm đến thêm request khi gõ (debounce ~300 ms, ≥ 2 ký tự, 60/phút/user, Data Cache 1 ngày). Backlog sau release (user, 2026-10-26): thêm geocoder dự phòng, hoặc chuyển sang Photon tự host qua `GEOCODING_BASE_URL`.
```

### 5.2 Đoạn "Trình duyệt không gọi Photon; route `GET /api/v1/trips/:tripId/place-search` là nơi duy nhất gọi upstream …" — thay câu đầu

```markdown
Trình duyệt không gọi Photon; chỉ server gọi, qua `GET /api/v1/trips/:tripId/place-search`, `GET /api/v1/destinations/suggest` và `POST /api/v1/plan-drafts` (timeout 5 s, Next Data Cache `revalidate: 86400` cho response `200`, header `User-Agent: TripShare/0.1 (+APP_URL)`).
```
