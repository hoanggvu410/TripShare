# FEAT-01-B1 — Draft text for shared docs (docs/01, docs/03, docs/05)

Per the FEAT-01 shared-docs rule, B1 does not edit `docs/01-overview-final.md`, `docs/03-api-routes.md` or `docs/05-services.md`. The Orchestrator merges the blocks below in O2 and then deletes this draft folder. Each block names the insertion point and the action (replace / insert after). Text inside each fence goes in verbatim.

Source of truth: plan 23 G1–G6, G9; plan 24 §2; implementation on branch `agent/feat-01/b1-place-search`. None of the anchors below are touched by `b2-docs.md` (B2 replaces the `expenses` row of the docs/05 table; B1 replaces the `planning` row).

---

## 1. `docs/01-overview-final.md`

### 1.1 §5 "v1 Core" → **Bản đồ & địa điểm**: insert after the bullet `- Hiển thị địa điểm trên bản đồ (OpenStreetMap/Leaflet)`

````markdown
- Tìm địa điểm theo tên khi thêm Place: server proxy tới Photon (dữ liệu OpenStreetMap), tối đa 5 gợi ý, chọn một gợi ý thì form tự điền tên, địa chỉ, tọa độ, category; trình duyệt không gọi Photon trực tiếp. Khi tìm kiếm không khả dụng, click bản đồ hoặc nhập tọa độ tay vẫn dùng được
````

---

## 2. `docs/03-api-routes.md`

### 2.1 §1.3 Error response, HTTP status table: insert one row after `| \`422\`  | validation nghiệp vụ thất bại                   |`

````markdown
| `503`  | dịch vụ bên ngoài tạm thời không khả dụng       |
````

### 2.2 §5 Plan — Places: insert a new section after the `DELETE /api/v1/trips/:tripId/places/:placeId` section, i.e. after its line `**Response:** \`204 No Content\`.` and the following `---`, before `# 6. Plan — Comments`

````markdown
## `GET /api/v1/trips/:tripId/place-search?q=&lat=&lon=`

Tìm địa điểm theo tên để điền form thêm Place (FEAT-01 G1–G6). Route là proxy server-side tới geocoder tương thích Photon (mặc định `https://photon.komoot.io`, đổi qua env tùy chọn `GEOCODING_BASE_URL`); trình duyệt không gọi Photon trực tiếp. Route không tạo hay sửa Place.

**Permission:** User `ACTIVE` là member hiện tại của Trip, mọi `planMode` (tìm kiếm là thao tác đọc; tạo Place vẫn theo quyền `POST /places`). Quyền được kiểm tra **trước** khi gọi upstream; request bị từ chối không gọi ra ngoài.

**Query:**

- `q`: bắt buộc, trim, 3–200 ký tự;
- `lat`, `lon`: tùy chọn, phải đi cùng nhau; `lat` trong `-90..90`, `lon` trong `-180..180`; giá trị rỗng coi như không gửi. Dùng làm location bias (client gửi trung bình tọa độ các Place active của Trip; không có Place thì không gửi). Bias chỉ ảnh hưởng thứ tự kết quả.

Sai → `400 VALIDATION_ERROR`.

**Upstream:** `<GEOCODING_BASE_URL>/api/?q=&limit=5[&lat=&lon=]`, không gửi `lang` để giữ tên địa phương (ví dụ tiếng Việt); timeout 5 s; header `User-Agent: TripShare/0.1 (+APP_URL)`; Next `fetch` với `next: { revalidate: 86400 }` (Data Cache chỉ lưu response `200`, khóa theo URL + headers; route vẫn động vì đọc session).

**Response:** `200`, tối đa 5 kết quả, có thể rỗng:

```json
{
  "results": [
    {
      "name": "My Khe Beach",
      "address": "Vo Nguyen Giap, Son Tra, Da Nang, Vietnam",
      "latitude": 16.0544,
      "longitude": 108.2461,
      "category": "beach"
    }
  ]
}
```

Mapping từ Photon feature:

- `name` = `properties.name`, nếu không có thì `street housenumber`, nếu không có thì `city`; không có cả ba thì bỏ feature;
- `address` = nối `street housenumber`, `district`, `city`, `state`, `country` bằng `", "`, bỏ phần rỗng, phần trùng `name` và phần lặp (so sánh không phân biệt hoa thường); rỗng → `null`;
- `category` = `osm_value` với `_` thay bằng khoảng trắng, hoặc `null`;
- cắt `name` 160, `address` 500, `category` 80 ký tự (khớp `createPlaceSchema`, nên kết quả lưu được nguyên trạng);
- bỏ feature có tọa độ thiếu, không phải số hoặc ngoài khoảng hợp lệ; bỏ kết quả trùng (cùng `name` và tọa độ làm tròn 5 chữ số).

**Errors:**

- `400 VALIDATION_ERROR`: query sai;
- `401 AUTH_REQUIRED`, `403 ACCOUNT_DISABLED`, `403 FORBIDDEN`, `404 TRIP_NOT_FOUND`: như các route Plan khác;
- `503 GEOCODING_UNAVAILABLE`: lỗi mạng, timeout, upstream non-2xx (kể cả `429` throttle) hoặc body không phải GeoJSON FeatureCollection. Dùng 503 vì `HttpErrorStatus` dùng chung chưa có 502 và FEAT-01 không đổi error envelope.

Server không log raw query. Rate limit theo user cho route này thuộc M9 (G9); FEAT-01 chỉ dựa vào auth và debounce phía client.

---
````

### 2.3 §12 Route summary → `## Plan` table: insert one row after `| GET    | \`/api/v1/trips/:tripId/places/:placeId\`                        | Trip member                                     |`

````markdown
| GET    | `/api/v1/trips/:tripId/place-search`                           | ACTIVE Trip member, any `planMode`              |
````

---

## 3. `docs/05-services.md`

### 3.1 §2 "Không có caching layer trong v1": insert after the paragraph `Với quy mô 20–30 user, direct database queries là đủ.`

````markdown
Ngoại lệ duy nhất (FEAT-01): `placeSearchService` gọi Photon bằng Next `fetch` với `next: { revalidate: 86400 }`, nên Next Data Cache giữ response Photon `200` cho cùng URL tối đa một ngày. Cache này chỉ chứa dữ liệu bản đồ công khai, không chứa dữ liệu authorization/business; quyền vẫn đọc trực tiếp từ PostgreSQL trước mỗi lần tìm kiếm. Không thêm Redis hay bảng cache.
````

### 3.2 §7 Service catalog code block: insert `placeSearchService` on a new line after `placeService`

````text
placeSearchService
````

### 3.3 §7 "Vị trí trong code (REF-01)" table: replace the `planning` row

Replace:

````markdown
| `planning` | `place-service`, `comment-service`, `itinerary-service`, `itinerary-sync-service`, `date-change-service`, `date-intent-service`, `plan-access`, `plan-materialization` |
````

with:

````markdown
| `planning` | `place-service`, `place-search-service`, `comment-service`, `itinerary-service`, `itinerary-sync-service`, `date-change-service`, `date-intent-service`, `plan-access`, `plan-materialization` |
````

### 3.4 New section: insert after §11 placeService, i.e. after its final paragraph (beginning `M3 đã dùng relational guard tạm thời.`) and the following `---`, before `# 12. commentService`

The heading uses `11.1` so later section numbers do not change (same pattern as `# 8.1 emailService`).

````markdown
# 11.1 placeSearchService

## Responsibility

Tìm địa điểm theo tên qua geocoder tương thích Photon cho form thêm Place (FEAT-01 G1–G6). Không đọc hay ghi Place; không write database.

Code: `src/modules/planning/server/place-search-service.ts`, export qua `@/modules/planning/server`.

## Functions

```ts
searchPlaces(userId, tripId, query) // query đã parse bằng placeSearchQuerySchema ở route
mapPhotonResponse(body)             // thuần: FeatureCollection → tối đa 5 PlaceSearchResultDto
mapPhotonFeature(feature)           // thuần: một feature → DTO hoặc null
```

## Flow

```text
prisma.$transaction(requirePlanAccess(tx, userId, tripId))   // đọc, write = false, mọi planMode
        ↓ (bị từ chối → AppError hiện có, không gọi upstream)
URL = <GEOCODING_BASE_URL>/api/?q=&limit=5[&lat=&lon=]       // không gửi lang
        ↓
fetch(url, { User-Agent, Accept: application/json,
             signal: AbortSignal.timeout(5000),
             next: { revalidate: 86400 } })
        ↓ (lỗi mạng / timeout / non-2xx / JSON sai → 503 GEOCODING_UNAVAILABLE)
map + cắt độ dài + bỏ tọa độ sai + dedupe → { results }
```

`GEOCODING_BASE_URL` đọc qua `getGeocodingEnvironment()` (`src/shared/env/server.ts`); `APP_URL` cho User-Agent đọc qua `getAuthEnvironment()`. Mapping chi tiết: `docs/03-api-routes.md` route `place-search`.

## Privacy

Service không log query. Mọi request đi ra từ IP server, nên Photon chỉ thấy query và IP server, không thấy danh tính user. Throttle của Photon public ảnh hưởng mọi user cùng lúc; xử lý theo `docs/10-deployment.md` mục Geocoding.

---
````
