# M9-F5 — Trip cover photos (curated set, owner picks)

- Task family: M9-F5, **ngoại lệ đóng băng tính năng** do user duyệt 2026-10-20 (thêm schema + endpoint). Không phải upload.
- Status: **FROZEN 2026-10-20** (user duyệt; triển khai B1 → F1 trong lúc user tìm ảnh, A1 làm khi có ảnh). Task Contracts: `docs/agents/tasks/m9-f5-contracts.md`.
- **DONE 2026-10-21**: B1 merge `4ff8ad8`; F1 + A1 trên `agent/m9/f5-f1-cover-ui` (HEAD `4baf9d2`) merge vào `main`. Verifier PASS (0 Blocker/Major, 4 Minor).
  - Kiểm chứng (Orchestrator, `4baf9d2`): `test:e2e` 10/10 (4.1 m). Verifier: typecheck/lint/format exit 0; unit 322/322; integration 104/104; boundary 0 leak; exception 1 mỗi file; build OK; `migrate status`/drift trên `tripshare_test` sạch; 24 WebP đúng kích thước, không EXIF/XMP/ICC, lớn nhất 88,852 B (800) và 247,968 B (1600).
  - `tripshare_dev` đã migrate `20261020000000_trip_cover` (user đồng ý 2026-10-20). Dữ liệu smoke trên dev: trip "FEAT-01 Đà Nẵng smoke" có cover `hoian-lantern` và đã được publish lần đầu (PublicPlan `cmvgxm8ab0000oowx3mv9539x`).
  - Sai lệch được chấp nhận: không có `srcset` 800/1600 (mỗi chỗ dùng đúng một cỡ theo contract F1); 3 thẻ đầu Explore dùng `loading="eager"`.
  - Backlog (không chặn): E2E nên chỉ chấp nhận `data-cover-state="image"` khi đã có ảnh; thêm `srcset` để điện thoại tải bản 800; ảnh My Trips hàng đầu dùng eager.
- Baseline: `main` @ `dad747d` (M9-F2/F3/F4 đã merge).
- Liên quan: `docs/plans/25-m9-release-plan.md` (M9), marble cover của M9-F4 (`src/shared/ui/destination-mark.tsx`) giữ làm fallback.

## 1. Mục tiêu và phạm vi

OWNER chọn một **ảnh bìa** cho Trip từ **bộ ảnh tuyển sẵn** (khoảng 24 ảnh theo vibe: biển, núi, phố cổ, thành phố đêm…). Ảnh hiện ở My Trips, Explore và trang public plan. Không chọn → dùng marble như hiện tại.

Quyết định đã chốt (user, 2026-10-20):

| # | Quyết định |
|---|---|
| C1 | Ảnh bìa gắn với **Trip** (`Trip.coverKey`); khi publish/republish thì copy sang `PublicPlan.coverKey`. |
| C2 | **Clone giữ ảnh bìa** của plan gốc (copy `PublicPlan.coverKey` sang Trip mới). |
| C3 | **Chỉ OWNER** được chọn/bỏ ảnh bìa. |
| C4 | Có **endpoint riêng** để chọn ảnh bìa. |
| C5 | Không tự động match ảnh theo điểm đến. |
| C6 | Marble (M9-F4) là fallback khi chưa chọn hoặc ảnh lỗi. |
| C7 | Upload ảnh (avatar, ảnh bìa riêng) **chưa làm**, quyết định sau. |
| C8 | **Không tạo `credits.csv`/`CREDITS.md`** (user 2026-10-20). Ảnh vẫn lấy từ Unsplash/Pexels; user tự chịu trách nhiệm license khi tải. |
| C9 | **Danh sách key chốt trước** (§3.1) để B1/F1 làm song song với việc user tìm ảnh; key chưa có file ảnh → UI hiện marble. |
| C10 | **Thay danh sách key (user 2026-10-20):** user tự chọn 12 ảnh, không theo 26 key ở §3.1. Catalog chuyển sang đúng 12 key trong `docs/agents/tasks/m9-f5-contracts.md` mục "A1 amendment"; 4 nhóm. Không cần migration (DB chưa có cover nào được lưu; `tripshare_dev` migrate `20261020000000_trip_cover` ngày 2026-10-20 với sự đồng ý của user). Danh sách 26 key ở §3.1 không còn hiệu lực. |

Ngoài phạm vi: upload; tự động gán ảnh; ảnh bìa ở Overview hero (giữ bento hiện tại); nhiều ảnh mỗi trip; crop/vị trí focus do user chỉnh; CDN/storage ngoài.

## 2. Hiện trạng

[Đã xác minh trong repo, `main` @ `dad747d`]

- `Trip` và `PublicPlan` chưa có trường ảnh (`prisma/schema.prisma`, model `Trip`, `PublicPlan`). Migration mới nhất `20261019000000_settlement_payment`.
- Publish copy `title/description/destination/snapshot` sang `PublicPlan` trong `publishPlan` (`src/modules/community/server/public-plan-service.ts:220-266`); Explore list dùng `publicReadSelect` (`:44-49`) và SQL thô ở `listPublicPlans` (`:306-358`).
- Clone tạo Trip từ `PublicPlan` trong `clonePublicPlan` (`src/modules/community/server/clone-plan-service.ts:91`, gán `name`/`destination` ở `:172-174` và `:229-230`).
- Trip DTO lấy từ `tripProjection`/`tripDto` (`src/modules/trips/server/trip-service.ts:18-48`). Sửa trip yêu cầu OWNER (`requireMembership(..., true)`, `:170`).
- Hình ảnh hiện tại: `DestinationMark` (marble, hash theo điểm đến) ở `src/modules/trips/ui/directory/trip-directory.tsx:51` và `src/modules/community/ui/explore/discover.tsx:210`; trang chi tiết public plan chưa có ảnh (`src/modules/community/ui/detail/public-plan-detail.tsx:47`).
- Dialog "Manage & share": `src/app/trips/[tripId]/_components/management/trip-management-dialog.tsx`.
- `sharp@0.35.4` có trong `node_modules` qua Next (không có trong `package.json`), dùng được cho script xử lý ảnh một lần mà không thêm dependency.

## 3. Thiết kế

### 3.1 Bộ ảnh (catalog)

- File ảnh: `public/covers/<key>-800.webp` (thẻ, thumbnail) và `public/covers/<key>-1600.webp` (banner). Tỷ lệ 16:9 (crop giữa), WebP chất lượng ~75, mục tiêu ≤ 120 KB (800) và ≤ 250 KB (1600). Xóa toàn bộ metadata (EXIF/GPS).
- Catalog thuần: `src/shared/covers/catalog.ts` — mảng `{ key, label, group, alt }` (không có `credit`, C8), `key` dạng kebab-case (`tropical-beach`, `fuji-mountain`, `santorini`…). `group` để nhóm trong picker: Biển, Núi & thiên nhiên, Địa danh, Văn hóa (C10).
- Không có file credit (C8).
- Không hotlink, không gọi API ngoài, không cần key.
- Ảnh hiển thị bằng `<img>`/`next/image` với `unoptimized` và `srcset` 800/1600 (đã tối ưu sẵn, không phụ thuộc Image Optimization của host).

**Danh sách key chốt (C10, 12 key, thay danh sách 26 key của C9):**

| group | key | label | file gốc của user |
|---|---|---|---|
| `sea` | `coastal-beach` | Coastal beach | `coastal-beach.jpg` |
| `sea` | `tropical-beach` | Tropical beach | `simon-spring-3ZSpxUASAQ4-unsplash.jpg` |
| `sea` | `coral-sea` | Coral reef | `coral-sea.jpg` |
| `nature` | `mountain-lake` | Mountain lake | `mountain-sea.jpg` |
| `nature` | `fuji-mountain` | Mount Fuji | `fuji-mountain.jpg` |
| `nature` | `sunset-valley` | Sunset valley | `sunset-valley.jpg` |
| `landmarks` | `eiffel-tower` | Eiffel Tower | `effel-tower.jpg` |
| `landmarks` | `opera-sydney` | Sydney Opera House | `opera-sydney.jpg` |
| `landmarks` | `great-wall` | Great Wall | `great-wall.jpg` |
| `landmarks` | `santorini` | Santorini | `santorini.jpg` |
| `culture` | `hoian-lantern` | Hội An lanterns | `hoian-lantern.jpg` |
| `culture` | `mountain-temple` | Mountain temple | `mountain-temple.jpg` |

Group labels (thứ tự): `sea` Beaches & sea, `nature` Mountains & nature, `landmarks` Landmarks, `culture` Culture. Thêm/bớt key sau này chỉ sửa catalog, không cần migration.

### 3.2 Dữ liệu

- Migration `2026102xxxxxxx_trip_cover` (timestamp lúc tạo, sau `20261019000000`): thêm `Trip.coverKey VARCHAR(64) NULL` và `PublicPlan.coverKey VARCHAR(64) NULL`. Không CHECK theo catalog trong DB, để thêm/bớt ảnh không cần migration.
- Key không còn trong catalog (đã bỏ ảnh) → UI coi như `null` và hiện marble; server khi đọc vẫn trả key, UI tự fallback. Khi ghi, server chỉ chấp nhận key có trong catalog.

### 3.3 API

- **Mới:** `PUT /api/v1/trips/:tripId/cover`, body `{ "coverKey": "<key>" | null }`.
  - Quyền: User `ACTIVE`, **OWNER** của Trip; MEMBER → `403 FORBIDDEN`; không phải member → `403`; Trip không tồn tại → `404 TRIP_NOT_FOUND`. Không phụ thuộc `planMode`. `assertSameOrigin` như các mutation khác.
  - Validation: `coverKey` là một key trong catalog hoặc `null`; sai → `400 VALIDATION_ERROR`.
  - Response `200`: Trip DTO (có `coverKey`).
- **Mở rộng (thêm trường, không đổi trường cũ):** Trip DTO (`GET /trips`, `GET /trips/:tripId`, response của PATCH/PUT) có `coverKey: string | null`; `PublicPlanListItemDto` và `PublicPlanDetailDto` có `coverKey: string | null`; DTO quản lý publication có `coverKey`.
- **Publish/republish:** copy `Trip.coverKey` hiện tại sang `PublicPlan.coverKey` trong cùng transaction publish. Đổi ảnh bìa Trip **sau** khi publish **không** tự đổi ảnh của PublicPlan cho tới lần republish (giống snapshot: "private edits không tự mutate publication"). UI quản lý publication hiện gợi ý "Republish to update the public cover" khi hai giá trị khác nhau.
- **Clone:** Trip mới nhận `coverKey = PublicPlan.coverKey`.
- **Privacy:** `coverKey` là key catalog công khai, không phải dữ liệu riêng tư; vẫn đi qua allowlist hiện có (thêm đúng một trường).

### 3.4 UI

- **Picker** trong "Manage & share" (chỉ OWNER thấy phần chỉnh): mục "Cover photo" với ảnh hiện tại + nút "Change cover" → dialog lưới ảnh theo `group`, mỗi ảnh có label; "No cover" để quay về marble. Chọn bằng bàn phím (radio group), trạng thái pending/lỗi, lưu qua `PUT /cover`, cập nhật ngay không reload. MEMBER chỉ thấy ảnh, không có nút.
- **My Trips:** thumbnail dùng ảnh bìa 800 (`object-cover`), fallback `DestinationMark`.
- **Explore:** thẻ có ảnh bìa lớn phía trên (giống ảnh tham khảo user gửi), tỷ lệ 16:9, fallback marble cùng tỷ lệ; tiêu đề, mô tả, tác giả giữ như hiện tại. Không thêm likes/views/share (ngoài phạm vi v1).
- **Trang public plan:** banner ảnh 1600 trên header, có `alt` từ catalog; không có ảnh thì giữ header hiện tại.
- Ảnh có `alt` mô tả ở banner; ở thẻ/thumbnail thì trang trí (`alt=""`) vì tên đã có trong text. Không layout shift (khung tỷ lệ cố định). Ảnh dưới màn hình đầu dùng `loading="lazy"`.

## 4. Việc, DAG, owner

| ID | Việc | Role | File (dự kiến) | Không sửa |
|---|---|---|---|---|
| F5-O1 | **User** chọn và tải ảnh (Unsplash/Pexels, ảnh ngang) theo từng key ở §3.1, đặt tên file theo key (ví dụ `beach-tropical.jpg`), để ngoài repo `D:	ripshare-covers-raw` | USER | ngoài repo | repo |
| F5-A1 | Khi có ảnh: script một lần (scratchpad, ngoài repo) dùng `sharp` có sẵn: crop 16:9, resize 800/1600, WebP, xóa metadata → `public/covers/<key>-{800,1600}.webp`; test catalog kiểm tra file của các key đã có ảnh tồn tại và đúng dung lượng | FRONTEND | `public/covers/**`, test catalog | `package.json`, lockfile, danh sách key |
| F5-B1 | Migration + schema `coverKey`; validation; `PUT /cover` + service; DTO; publish copy; clone copy; test unit + integration (quyền OWNER/MEMBER/non-member/DELETED/VIEW, key sai, null, publish/republish copy, đổi cover sau publish không đổi PublicPlan, clone copy, privacy allowlist) | BACKEND (schema owner) | `prisma/schema.prisma`, migration mới, `src/modules/trips/{domain,server}/**`, `src/modules/community/{domain,server}/**`, route mới `src/app/api/v1/trips/[tripId]/cover/route.ts`, `src/test/integration/**` | migrations cũ |
| F5-F1 | Picker trong Manage & share; hiển thị ở My Trips, Explore, public detail; gợi ý republish; component test; E2E: owner chọn cover → publish → Explore thấy ảnh, member không có nút | FRONTEND | `src/app/trips/[tripId]/_components/management/**`, `src/modules/trips/ui/**`, `src/modules/community/ui/**`, `src/shared/ui/**` (component ảnh bìa dùng chung), `src/test/e2e/*.spec.ts` | backend |
| F5-V1 | Verifier | VERIFIER | — | mọi file |
| F5-O2 | Gates full + integration + E2E, docs, merge | ORCH | docs | |

```text
F5-O1 (user ảnh) ──► F5-A1 (catalog + ảnh) ──┐
F5-B1 (backend, cần danh sách key từ A1) ◄──┘
F5-A1 + F5-B1 ──► F5-F1 ──► F5-V1 ──► F5-O2
```

B1 cần danh sách key từ catalog để validate, nên làm sau A1 (hoặc song song nếu catalog được freeze trước bằng danh sách key). Thứ tự đề xuất: O1 → A1 → B1 → F1 → V1 → O2.

Docs cập nhật trong các task: `docs/02-erd-final.md` (2 cột), `docs/03-api-routes.md` (route mới + trường DTO), `docs/05-services.md`, `docs/11-community-decisions.md` (cover copy khi publish, giữ khi clone), `docs/13-ui-ux-spec.md` (picker, thẻ Explore), `docs/01-overview-final.md` (ảnh bìa tuyển sẵn, không upload).

## 5. Tiêu chí hoàn thành

1. OWNER chọn/bỏ ảnh bìa được; MEMBER không thấy nút và API trả 403 (integration + E2E).
2. Explore, My Trips, public detail hiện ảnh đã chọn; chưa chọn hoặc key không còn trong catalog → marble.
3. Publish/republish copy cover; đổi cover sau publish không đổi PublicPlan cho tới republish; clone giữ cover (integration).
4. Mọi ảnh trong `public/covers/` ≤ mục tiêu dung lượng, không còn EXIF.
5. Gates full, integration, E2E xanh; không thêm dependency; không key/secret.

## 6. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| License ảnh | User chọn từ Unsplash/Pexels, ghi nguồn từng ảnh, xác minh điều khoản khi chọn |
| Repo nặng thêm | ~24 × (≤120 + ≤250 KB) ≈ dưới 9 MB; chấp nhận được, không dùng Git LFS |
| Ảnh trùng lặp nhiều giữa các plan | 24 ảnh đủ đa dạng cho 20–30 user; thêm ảnh sau chỉ cần sửa catalog |
| Đổi cover không lên public ngay gây khó hiểu | Gợi ý "Republish to update the public cover" |
| Bỏ ảnh khỏi catalog làm dữ liệu cũ trỏ key không tồn tại | UI fallback marble; không cần migration |

## 7. Ước lượng (1–2 giờ/ngày)

| Việc | Giờ |
|---|---|
| O1 user chọn/tải ảnh | tùy user (~1–2) |
| A1 xử lý ảnh + catalog | 1 |
| B1 backend | 2–3 |
| F1 UI + E2E | 2–3 |
| V1 + O2 | 1 |
| **Tổng (không tính O1)** | **~6–8 giờ** |
