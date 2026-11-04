# Đợt D — Ảnh chuyến đi (chồng ảnh lật, ảnh đầu làm ảnh bìa)

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Mục tiêu: OWNER tải lên tối đa **10 ảnh** cho một Trip ("minh chứng đã đi, lưu kỷ niệm"). Ảnh hiện dạng **chồng polaroid**; bấm (hoặc phím mũi tên) thì ảnh trên cùng **lật lên** và ảnh kế tiếp hiện ra. **Ảnh đứng đầu là ảnh bìa** ở mọi nơi (thẻ Explore, trang plan công khai, My Trips, thẻ vé ở Overview). Không có ảnh thì giữ ảnh bìa tuyển sẵn hoặc marble như hiện tại.
- Nơi hiện: trang plan công khai (thay khung polaroid ở đầu trang) và Overview của Trip (một ô "Photos" đầu cột phải, kèm nút quản lý cho OWNER).
- Publish: **mọi ảnh của Trip được công khai** khi publish/republish (toggle từng ảnh để sau, D-D6). Ảnh thêm sau khi publish chỉ công khai ở lần republish kế tiếp; **xóa ảnh có hiệu lực ngay** ở cả Trip lẫn plan công khai. Clone **không** mang ảnh.
- Avatar: **không làm** (giữ ảnh Google hoặc avatar mặc định).
- Lưu trữ: file ảnh ở **Vercel Blob** (store public, đường dẫn ngẫu nhiên khó đoán), thông tin ảnh ở Neon (bảng mới `TripPhoto`). Ảnh được **thu nhỏ ở trình duyệt** (cạnh dài ≤ 1600 px, WebP, xóa EXIF/GPS) rồi gửi qua route của app; server kiểm tra byte trước khi lưu.
- Hạn mức tự đặt để không chạm trần Hobby (vượt trần thì Blob bị khóa 30 ngày): 10 ảnh/Trip, ≤ 1,5 MB/ảnh, 20 ảnh/giờ và 40/ngày mỗi người, **60 ảnh/ngày toàn hệ thống**, tổng dung lượng ≤ 900 MB.
- Thay đổi hạ tầng: **1 dependency mới** (`@vercel/blob`, user đã chọn), **1 migration** (user áp lên Neon), 1 biến môi trường (`BLOB_READ_WRITE_TOKEN`, Vercel tự thêm khi nối store). Không gọi AI.
- Thứ tự (tuần tự, nhánh `wave-d/wd`): **O1 → B1 → B2 → F1 → F2 → E1 → V1 → O2**. Hợp đồng: `docs/agents/tasks/wd-contracts.md`.
- Trạng thái: **FROZEN 2026-11-04; đã thực hiện xong 2026-11-05** (xem §8): user đồng ý D-D8 và D-D13, và chọn cách đơn giản nhất cho D-D9 (store public, không thêm bảo mật). Hợp đồng đóng băng: §2, §4.1–§4.4; chỉ Orchestrator đổi.

- Task family: WD / PHOTO-01. Sau Đợt C (đóng 2026-11-04).
- Owner: Orchestrator. Người thực hiện dự kiến: Sonnet 5 (high), tuần tự theo `docs/agents/tasks/wd-contracts.md`.
- Nhãn: **[Đã xác minh trong repo]** (đọc từ `main` @ `722f007`), **[Đã xác minh trong docs Vercel]** (đọc 2026-11-04), **[Khuyến nghị]**, **[Quyết định user]**, **[User đã duyệt 2026-11-04]**.
- Ước lượng: O1 0,5 ngày; B1 1,5; B2 1; F1 1,5; F2 1,5; E1 0,5; V1 + O2 0,5–1. Khoảng **7 ngày** (ước tính theo cỡ plan trước, chưa đo).
- Đổi quyết định cũ: `docs/01-overview-final.md` (bảng "Ngoài phạm vi v1": "Upload ảnh (avatar, ảnh bìa riêng)") và `docs/11-community-decisions.md` (dòng 147, 435: "không upload ảnh") — Đợt D mở upload **ảnh Trip** (không avatar). O2 sửa.

**Cách đọc cho người thực hiện:** TL;DR, §2, mục §4 của task mình, mục §6 kiểm thử của task, và khối task trong `docs/agents/tasks/wd-contracts.md`. Mã trong §4.1–§4.4 là **hợp đồng đóng băng** do O1 viết: chép đúng tên, kiểu, mã lỗi.

## 1. Mục tiêu và phạm vi

Trong phạm vi:

- Upload, xem, đổi thứ tự ("Make first"), sửa chú thích, xóa ảnh của một Trip (OWNER). Thành viên khác chỉ xem.
- Component chồng ảnh dùng chung (`PhotoStack`) với hiệu ứng lật, ở trang plan công khai và Overview.
- Ảnh đầu tiên làm ảnh bìa trên mọi thẻ đang dùng `TripCover`.
- Publish/republish công khai toàn bộ ảnh; hộp thoại publish nói rõ số ảnh sẽ công khai và báo khi ảnh đã đổi kể từ lần publish trước.
- Xóa file trên Blob khi xóa ảnh hoặc xóa Trip; script dọn file mồ côi.

Ngoài phạm vi (ghi vào backlog): toggle công khai từng ảnh; ảnh gắn với địa điểm; gallery toàn màn hình hoặc phóng to; thành viên (MEMBER) tải ảnh; avatar upload; nút "Báo cáo" ảnh; kiểm duyệt tự động; ảnh khi Clone; video.

## 2. Quyết định

| #     | Quyết định                                                                                                                                                                                                                                                                                                                                              | Nguồn                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| D-D1  | Chỉ **OWNER** tải lên, sắp xếp, sửa chú thích, xóa. MEMBER và người xem công khai chỉ xem.                                                                                                                                                                                                                                                              | [Quyết định user] 2026-11-04                                                  |
| D-D2  | Tối đa **10 ảnh mỗi Trip**.                                                                                                                                                                                                                                                                                                                             | [Quyết định user]                                                             |
| D-D3  | **Clone không mang ảnh** (ảnh là kỷ niệm của người đăng). Clone vẫn giữ `coverKey` như M9-F5.                                                                                                                                                                                                                                                           | [Quyết định user]                                                             |
| D-D4  | **Avatar không upload**: giữ ảnh Google hoặc avatar mặc định.                                                                                                                                                                                                                                                                                           | [Quyết định user]                                                             |
| D-D5  | Lưu file ở **Vercel Blob**; Neon chỉ giữ thông tin ảnh.                                                                                                                                                                                                                                                                                                 | [Quyết định user]                                                             |
| D-D6  | Publish/republish công khai **mọi** ảnh của Trip theo thứ tự lúc đó. Toggle từng ảnh để sau.                                                                                                                                                                                                                                                            | [Quyết định user]                                                             |
| D-D7  | Ảnh đầu (vị trí 0) là ảnh bìa; thứ tự đổi bằng nút "Make first" (không kéo thả). Không có ảnh → `coverKey` → marble như hiện tại.                                                                                                                                                                                                                       | [Quyết định user] + [Khuyến nghị] cách đổi thứ tự                             |
| D-D8  | Ảnh thêm hoặc đổi thứ tự sau khi publish chỉ lên trang công khai ở **lần republish kế tiếp** (giống ảnh bìa M9-F5). **Xóa ảnh có hiệu lực ngay** ở cả hai nơi (file bị xóa).                                                                                                                                                                            | [User duyệt 2026-11-04] — lý do: người dùng xóa ảnh thì mong nó biến mất ngay |
| D-D9  | Store Blob **public**, đường dẫn có hậu tố ngẫu nhiên (`addRandomSuffix: true`) nên không đoán được; ảnh của Trip riêng tư chỉ ai có đường dẫn mới mở được. Không dùng store private vì mỗi lần đọc phải đi qua function hoặc URL ký và tính vào hạn mức thao tác (10.000 thao tác đơn/tháng ở Hobby), dễ khóa Blob.                                    | [User duyệt 2026-11-04, chọn cách đơn giản nhất]                              |
| D-D10 | Trình duyệt thu nhỏ ảnh: cạnh dài ≤ **1600 px**, mã hóa lại **WebP** chất lượng 0,82 (JPEG 0,85 nếu trình duyệt không mã hóa được WebP). Mã hóa lại qua canvas làm mất EXIF (kể cả GPS). Server từ chối file còn khối EXIF/XMP. Một bản duy nhất mỗi ảnh (không tạo thumbnail riêng: mỗi lần `put` là một thao tác advanced, Hobby chỉ có 2.000/tháng). | [Khuyến nghị]                                                                 |
| D-D11 | Gửi ảnh qua route của app (`put()` phía server, body ≤ 1,5 MB, dưới giới hạn 4,5 MB của Vercel Function), **không** dùng client upload trực tiếp: server kiểm tra byte trước khi lưu, không có file mồ côi do upload bỏ dở, chạy được ở localhost và test được bằng kho giả.                                                                            | [Khuyến nghị]                                                                 |
| D-D12 | Hạn mức: 20 ảnh/giờ và 40 ảnh/ngày mỗi user; **60 ảnh/ngày toàn hệ thống** (≈ 1.800 `put`/tháng, dưới 2.000); tổng `sizeBytes` của mọi `TripPhoto` ≤ **900 MB** (Hobby 1 GB). Xóa không tính phí.                                                                                                                                                       | [Khuyến nghị]                                                                 |
| D-D13 | Chú thích ảnh tùy chọn, ≤ **80 ký tự**, hiện ở dòng dưới polaroid.                                                                                                                                                                                                                                                                                      | [User duyệt 2026-11-04] (khung polaroid hiện đã có dòng chú thích)            |
| D-D14 | Tính năng chỉ bật khi có kho lưu: `BLOB_READ_WRITE_TOKEN` (production/preview) hoặc `PHOTO_STORAGE_DRIVER=local` (chỉ ngoài production, cho dev và E2E). Không có thì ẩn mọi lối vào upload; ảnh đã có vẫn hiện.                                                                                                                                        | [Khuyến nghị]                                                                 |
| D-D15 | Hộp thoại publish ghi "N photos will be public on Explore." và báo "Photos changed since you last shared. Update to show them." khi danh sách ảnh khác lần publish trước. Ghi chú quyền riêng tư trong khung quản lý ảnh.                                                                                                                               | [Khuyến nghị]                                                                 |

## 3. Hiện trạng liên quan [Đã xác minh trong repo]

- `Trip.coverKey` (M9-F5, plan 26) được copy sang `PublicPlan.coverKey` khi publish/republish (`community/server/public-plan-service.ts:245` `publishPlan`, đọc `coverKey` sau `lockTrip`); `updateTripCover` (`trips/server/trip-service.ts:213`) không chạm `PublicPlan`.
- `deleteTrip` (`trip-service.ts:246`) chạy trong `withTripDeletionCutover`: unpublish publication, null `sourceTripId`, xóa itinerary rồi `trip.delete`.
- Hiển thị ảnh bìa qua `src/shared/ui/trip-cover.tsx` (`TripCover`, `next/image` `unoptimized`, fallback `DestinationMark`). Nơi dùng: `trips/ui/directory/trip-directory.tsx` (thẻ My Trips), `app/trips/[tripId]/_components/overview/trip-overview-bento.tsx:134` (ô 84–112 px trong thẻ vé), `community/ui/explore/discover.tsx:291` (thẻ Explore), `community/ui/detail/public-plan-detail.tsx:107–122` (khung polaroid `figure`, `lg:rotate-2`, `figcaption` là nhãn catalog).
- Hộp thoại publish: `community/ui/publication/publication-management.tsx:249` tính `coverOutdated` từ `tripCoverKey` và `publication.coverKey`.
- DTO: `PublicPlanManagementDto`, `PublicPlanListItemDto`, `PublicPlanDetailDto` ở `community/domain/dto.ts:31–111`; Trip DTO là `tripDto` trong `trip-service.ts:42`.
- Đọc body: `readLimitedBody` (nội bộ) và `parseJsonBody` ở `src/shared/http/route.ts`; lỗi quá cỡ là `413 REQUEST_TOO_LARGE`.
- Hạn mức: `RATE_LIMITS` trong `src/shared/http/rate-limit.ts` (DB-backed, `enforceRateLimits`, `RATE_LIMIT_DISABLED=1` ngoài production cho test).
- Header bảo mật: `next.config.js` chỉ có CSP `frame-ancestors 'none'`, không giới hạn `img-src`, nên ảnh từ host Blob không cần đổi header.
- Vòng đời tài khoản (`docs/auth-account-lifecycle-runbook.md`): `BANNED`/`DELETED` unpublish mọi plan của user, Trip vẫn còn. Ảnh vì thế tự ẩn khỏi trang công khai, không cần thêm bước.

**Vercel Blob [Đã xác minh trong docs Vercel, 2026-11-04]:** Hobby gồm 1 GB lưu trữ, 10.000 thao tác đơn, 2.000 thao tác advanced, 10 GB truyền dữ liệu mỗi tháng; vượt thì **không tính tiền nhưng khóa Blob 30 ngày**. `put(pathname, body, { access, contentType, addRandomSuffix, cacheControlMaxAge })` trả `{ url, pathname, contentType, … }`; `addRandomSuffix` mặc định `false`; body qua Function tối đa 4,5 MB. `del(url | url[])` miễn phí, không lỗi khi không có. `list({ prefix, cursor, limit })` phân trang bằng `cursor`/`hasMore`. Host public `https://<store-id>.public.blob.vercel-storage.com/…`; CDN giữ tối đa 1 tháng, xóa có thể mất tới 60 s mới hết cache. SDK đọc token theo thứ tự: `token` truyền vào, OIDC, rồi `BLOB_READ_WRITE_TOKEN`.

## 4. Thiết kế (hợp đồng chi tiết)

### 4.1 Domain và dữ liệu (O1)

**Prisma** (migration `20261105000000_trip_photo`, O1 viết; user áp lên Neon):

```prisma
model TripPhoto {
  id                String   @id @default(cuid())
  tripId            String
  uploadedBy        String
  /** Blob pathname, e.g. "trips/<photoId>-<suffix>.webp"; the key for del(). */
  storageKey        String   @db.Text
  url               String   @db.Text
  contentType       String   @db.VarChar(32)
  sizeBytes         Int
  width             Int
  height            Int
  caption           String?  @db.VarChar(80)
  /** 0-based order in the Trip; 0 is the cover (D-D7). */
  position          Int
  /** Order on the public plan, set for every photo at publish/republish (D-D6, D-D8); null = not public yet. */
  publishedPosition Int?
  createdAt         DateTime @default(now()) @db.Timestamptz(3)
  updatedAt         DateTime @updatedAt @db.Timestamptz(3)
  trip              Trip     @relation(fields: [tripId], references: [id], onDelete: Cascade)
  uploader          User     @relation("TripPhotoUploader", fields: [uploadedBy], references: [id], onDelete: Restrict)

  @@index([tripId, position])
  @@index([tripId, publishedPosition])
}
```

`Trip` thêm `photos TripPhoto[]`; `User` thêm `tripPhotos TripPhoto[] @relation("TripPhotoUploader")`. SQL thêm `CHECK` (`position >= 0`, `"publishedPosition" IS NULL OR "publishedPosition" >= 0`, `"sizeBytes" > 0`, `width BETWEEN 1 AND 4096`, `height BETWEEN 1 AND 4096`, `"contentType" IN ('image/webp','image/jpeg')`). Không có unique `(tripId, position)` (đổi thứ tự cập nhật nhiều dòng trong một transaction).

**Domain** `src/modules/trips/domain/photos.ts` (thuần, có test):

```ts
export const TRIP_PHOTO_MAX_COUNT = 10;
export const TRIP_PHOTO_MAX_BYTES = 1_500_000;
export const TRIP_PHOTO_MAX_EDGE = 1600; // client resize target (D-D10)
export const TRIP_PHOTO_MAX_DIMENSION = 4096; // server accepts up to this
export const TRIP_PHOTO_CAPTION_MAX = 80;
export const TRIP_PHOTO_STORAGE_CAP_BYTES = 900_000_000;
export const TRIP_PHOTO_CONTENT_TYPES = ["image/webp", "image/jpeg"] as const;
export type TripPhotoContentType = (typeof TRIP_PHOTO_CONTENT_TYPES)[number];

export interface TripPhotoDto {
  id: string;
  url: string;
  width: number;
  height: number;
  caption: string | null;
  position: number;
  createdAt: string;
}
/** What public pages and cover slots need: no ids of users, no storage key. */
export interface PhotoViewDto {
  url: string;
  width: number;
  height: number;
  caption: string | null;
}

export const updateTripPhotoSchema; // z.object({ caption: z.string().trim().max(80).nullable() }).strict(); "" → null
export const reorderTripPhotosSchema; // z.object({ photoIds: z.array(z.string().min(1).max(64)).min(1).max(10) }).strict(); no duplicates
export const photoDimensionsSchema; // query { width, height }: integers 1..4096 (z.coerce)

/** Resize target keeping the aspect ratio: the long edge becomes min(longEdge, maxEdge). */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number };

/** "image/webp" | "image/jpeg" from the first bytes, or null. WebP: "RIFF"????"WEBP"; JPEG: FF D8 FF. */
export function sniffImageType(bytes: Uint8Array): TripPhotoContentType | null;

/** True when the file carries EXIF/XMP: JPEG APP1 segment starting "Exif\0\0" or "http://ns.adobe.com/xap/";
 *  WebP RIFF chunk "EXIF" or "XMP ". Walks JPEG markers up to SOS and WebP chunks; malformed → true. */
export function hasImageMetadata(bytes: Uint8Array, type: TripPhotoContentType): boolean;
```

**Rate limits** (`src/shared/http/rate-limit.ts`, thêm 3 dòng):

```ts
// Wave D (plan 33 D-D12). Day windows start at 00:00 UTC.
photoUploadHour: { name: "photo-upload-user-hour", limit: 20, windowSeconds: 60 * 60 },
photoUploadDay: { name: "photo-upload-user-day", limit: 40, windowSeconds: 24 * 60 * 60 },
/** Subject "global": keeps uploads under the Blob Hobby advanced-operation quota. */
photoUploadGlobalDay: { name: "photo-upload-global-day", limit: 60, windowSeconds: 24 * 60 * 60 },
```

**Môi trường** (`src/shared/env/schema.ts`): `BLOB_READ_WRITE_TOKEN` (tùy chọn, rỗng = không có) và `PHOTO_STORAGE_DRIVER` (`"blob" | "local"`, tùy chọn; `local` bị bỏ qua và ghi log `env:photo_storage_local_ignored` khi `NODE_ENV=production`). `.env.example` thêm hai dòng có chú thích.

**Lỗi** (mã mới, `AppError`):

| Mã                          | HTTP | Thông điệp                                                                                                     |
| --------------------------- | ---- | -------------------------------------------------------------------------------------------------------------- |
| `PHOTO_LIMIT_REACHED`       | 409  | "This trip already has 10 photos."                                                                             |
| `PHOTO_UNSUPPORTED_TYPE`    | 415  | "Use a JPEG, PNG, WebP or HEIC photo." (client đổi sang WebP/JPEG trước khi gửi; server chỉ nhận WebP/JPEG)    |
| `PHOTO_INVALID`             | 400  | "This photo could not be read. Try another one." (byte không khớp loại, có EXIF/XMP, kích thước ngoài 1..4096) |
| `PHOTO_STORAGE_FULL`        | 503  | "Photo storage is full for now. Try again later."                                                              |
| `PHOTO_STORAGE_UNAVAILABLE` | 503  | "Photos are not available right now. Try again later."                                                         |
| `PHOTO_NOT_FOUND`           | 404  | "Photo not found."                                                                                             |
| `PHOTO_ORDER_MISMATCH`      | 409  | "The photo list changed. Reload and try again."                                                                |

Quá cỡ dùng `413 REQUEST_TOO_LARGE` có sẵn; quá hạn mức dùng `429` có sẵn.

### 4.2 Kho lưu (O1 khai báo, B1 cài)

`src/shared/storage/photo-storage.ts` (server-only, không import module):

```ts
export interface StoredPhoto {
  url: string;
  storageKey: string;
}
export interface PhotoStorage {
  put(
    pathnameWithoutSuffix: string,
    bytes: Uint8Array,
    contentType: TripPhotoContentType,
  ): Promise<StoredPhoto>;
  delete(storageKeys: string[]): Promise<void>; // no-op for []
  list(prefix: string, cursor?: string): Promise<{ storageKeys: string[]; cursor?: string }>; // orphan script only
}
export function getPhotoStorage(): PhotoStorage | null; // null = feature off (D-D14)
export function isPhotoStorageEnabled(): boolean;
```

- **blob**: `@vercel/blob` (`put` với `access: "public"`, `addRandomSuffix: true`, `contentType`, `cacheControlMaxAge: 31_536_000`; `del`; `list`). Pathname `trips/<photoId>.<webp|jpg>` (không chứa tripId: URL công khai không lộ mã Trip riêng tư; sửa sau V1) (+ hậu tố ngẫu nhiên do SDK thêm). Lỗi SDK → `PHOTO_STORAGE_UNAVAILABLE`. `@vercel/blob` **chỉ được import trong file này**.
- **local** (dev/E2E): ghi vào `.tripshare/photos/<pathname>-<random>.<ext>`, URL `/api/v1/dev-photos/<pathname…>`. Route `GET /api/v1/dev-photos/[...key]` trả file với `content-type` đúng và `cache-control: no-store`; **404 khi `NODE_ENV=production` hoặc driver không phải `local`**; chặn `..` và ký tự lạ (chỉ `[A-Za-z0-9/_.-]`).
- Test dùng `createMemoryPhotoStorage()` (xuất từ cùng file, chỉ dùng trong test) hoặc mock `getPhotoStorage`.

### 4.3 Service và route (B1)

`src/modules/trips/server/trip-photo-service.ts` (xuất qua `trips/server.ts`):

```ts
listTripPhotos(userId, tripId): Promise<TripPhotoDto[]>                       // any member; order by position
uploadTripPhoto(userId, tripId, input: { bytes: Uint8Array; contentType: string; width: number; height: number },
                deps?: { storage?: PhotoStorage }): Promise<TripPhotoDto>    // OWNER
updateTripPhoto(userId, tripId, photoId, input: { caption: string | null }): Promise<TripPhotoDto> // OWNER
reorderTripPhotos(userId, tripId, photoIds: string[]): Promise<TripPhotoDto[]> // OWNER; must be exactly the current set
deleteTripPhoto(userId, tripId, photoId, deps?): Promise<void>                // OWNER
```

`uploadTripPhoto`, theo thứ tự:

1. Quyền: thành viên ACTIVE, OWNER (`requireMembership(…, true)`): người không phải thành viên và MEMBER đều `403 FORBIDDEN`, Trip không tồn tại `404 TRIP_NOT_FOUND` (cùng quy ước `requireMembership` của các route Trip khác; sửa 2026-11-05: bản đầu của plan ghi nhầm người ngoài là 404).
2. Kho có (`getPhotoStorage()`), không thì `503 PHOTO_STORAGE_UNAVAILABLE`.
3. `contentType` ∈ `TRIP_PHOTO_CONTENT_TYPES` (không thì 415); `sniffImageType(bytes) === contentType` và `!hasImageMetadata(...)` và kích thước hợp lệ (không thì `400 PHOTO_INVALID`).
4. Số ảnh hiện có < 10 (`409 PHOTO_LIMIT_REACHED`); tổng `sizeBytes` toàn bảng + file mới ≤ 900 MB (`503 PHOTO_STORAGE_FULL`).
5. Tạo `id` (cuid) trước, `storage.put(...)`, rồi insert dòng với `position = count` trong transaction có khóa Trip (`SELECT … FOR UPDATE` như `lockTrip`). Nếu insert lỗi (ví dụ đã đủ 10 do request song song) thì `storage.delete([storageKey])` rồi ném lỗi.
6. Log metadata `{ event: "trip_photo_uploaded", tripId, sizeBytes, contentType, durationMs }` (không URL, không chú thích).

`deleteTripPhoto`: xóa dòng và dồn `position` các ảnh sau (transaction, khóa Trip); **sau commit** `storage.delete([storageKey])`; lỗi xóa file chỉ log `trip_photo_blob_delete_failed` (script §4.6 dọn sau). Vì dòng đã mất, ảnh biến mất khỏi mọi trang ngay (D-D8; CDN có thể giữ file ≤ 60 s).

`reorderTripPhotos`: `photoIds` phải đúng tập id hiện có (khác thì `409 PHOTO_ORDER_MISMATCH`); gán `position` theo chỉ số. Không chạm `publishedPosition`.

`deleteTrip` (sửa `trip-service.ts`): trong callback xóa, đọc `storageKey` của mọi ảnh trước `trip.delete` (cascade xóa dòng); sau khi cutover trả về, `storage.delete(keys)` (lỗi chỉ log).

Route (Next 16 route handlers, mẫu như `trips/[tripId]/cover/route.ts`):

| Method | Path                                          | Quyền              | Body / kết quả                                                                                           |
| ------ | --------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/trips/:tripId/photos`                | thành viên         | `200 TripPhotoDto[]`                                                                                     |
| POST   | `/api/v1/trips/:tripId/photos?width=&height=` | OWNER, same-origin | body là **byte ảnh**, `Content-Type: image/webp` hoặc `image/jpeg`, ≤ 1,5 MB (`413`); `201 TripPhotoDto` |
| PATCH  | `/api/v1/trips/:tripId/photos/:photoId`       | OWNER, same-origin | `updateTripPhotoSchema`; `200 TripPhotoDto`                                                              |
| PUT    | `/api/v1/trips/:tripId/photos/order`          | OWNER, same-origin | `reorderTripPhotosSchema`; `200 TripPhotoDto[]`                                                          |
| DELETE | `/api/v1/trips/:tripId/photos/:photoId`       | OWNER, same-origin | `204`                                                                                                    |

POST theo thứ tự: `assertSameOrigin` → `requireApiUser` → kho có (503, **không đếm hạn mức**) → hạn mức user (giờ, ngày) → hạn mức global (chỉ đếm khi hạn mức user qua) → đọc body có giới hạn → `uploadTripPhoto`. Thêm `readLimitedBytes(request, maxBytes)` xuất từ `src/shared/http/route.ts` (dùng chung `readLimitedBody`). Route khai `maxDuration = 30`.

### 4.4 Publish, đọc công khai, DTO (B2)

- `publishPlan`: trong cùng transaction (sau `lockTrip`), `UPDATE "TripPhoto" SET "publishedPosition" = "position" WHERE "tripId" = $1`. Kết quả `PublicPlanManagementDto` thêm `publishedPhotoIds: string[]` (theo `publishedPosition`). `unpublishPlan` không đổi ảnh (plan ẩn thì ảnh ẩn theo). `getTripPublication` trả cùng trường.
- Đọc công khai chỉ khi `PublicPlan.status = PUBLISHED` và có `sourceTripId`: ảnh là `TripPhoto` của `sourceTripId` với `publishedPosition IS NOT NULL`, sắp theo `publishedPosition`.
  - `PublicPlanListItemDto` thêm `coverPhoto: PhotoViewDto | null` (ảnh `publishedPosition` nhỏ nhất). Một truy vấn cho cả trang (không N+1).
  - `PublicPlanDetailDto` thêm `photos: PhotoViewDto[]`.
- Trip DTO (`tripDto`, `listTripsForUser`, `getTripForUser`) thêm `coverPhoto: PhotoViewDto | null` (ảnh `position = 0`).
- Clone (`clone-plan-service.ts`, `snapshot-trip.ts`): **không** copy ảnh (D-D3); test khẳng định Trip mới có 0 ảnh.
- `TripCover` (`src/shared/ui/trip-cover.tsx`) thêm prop `photo?: PhotoViewDto | null`: có `photo` thì hiện ảnh đó (`unoptimized`, `object-cover`, `alt` = chú thích hoặc rỗng khi trang trí); lỗi tải → `coverKey` → marble. Các nơi gọi truyền `photo={trip.coverPhoto}` / `plan.coverPhoto` (F1 sửa nơi gọi).

### 4.5 Giao diện (F1, F2)

**F1 — `PhotoStack`** (`src/shared/ui/photo-stack.tsx`, client, không import module):

```ts
interface PhotoStackProps {
  photos: PhotoViewDto[]; // ≥ 1; the caller shows the old cover when empty
  label: string; // e.g. "Photos of Đà Nẵng – Hội An 4 ngày"
  size: "hero" | "compact"; // hero: public plan header; compact: Overview panel
  className?: string;
  loading?: "eager" | "lazy";
}
```

- Hình: ảnh đang xem là polaroid trên cùng (khung trắng `bg-surface p-3.5 pb-4 shadow-card`, ảnh `aspect-[4/3] object-cover`, dòng chú thích dưới). Tối đa 2 polaroid phía sau lộ mép, xoay −3° và +4°, lệch vài px. `hero` giữ `lg:rotate-2` như hiện tại.
- Tương tác: cả chồng là một `button` (`aria-label` "Photo 2 of 5. Show next photo", `aria-roledescription="photo stack"`). Bấm, Enter, Space hoặc → sang ảnh kế; ← về ảnh trước; ảnh cuối quay về ảnh đầu. Bộ đếm "2 / 5" ở góc dưới phải khung (chữ `text-xs`, `aria-hidden`; số đọc qua `aria-label`). Có `aria-live="polite"` báo chú thích ảnh mới.
- **Hiệu ứng lật lên:** polaroid trên cùng nhấc lên và xoay (`translateY(-14%) rotate(-6deg)` rồi mờ dần) trong khoảng 380 ms, đồng thời ảnh sau trượt lên vị trí trên cùng; ảnh vừa lật về cuối chồng. Dùng CSS transition và `transform`/`opacity` (không layout). `prefers-reduced-motion: reduce` → mờ dần 150 ms, không dịch chuyển. Bấm liên tục khi đang lật thì bỏ qua.
- 1 ảnh: chỉ polaroid, không phải nút, không bộ đếm. Ảnh lỗi: khung giữ kích thước, hiện marble của điểm đến.
- Tải trước ảnh kế tiếp (`new Image().src`) khi đổi ảnh.

**F1 — nơi dùng:**

- `public-plan-detail.tsx`: có `plan.photos.length > 0` → `PhotoStack size="hero"` thay `figure` ảnh bìa; không có → giữ nguyên code hiện tại.
- Thẻ Explore (`discover.tsx`), thẻ My Trips (`trip-directory.tsx`), ô thẻ vé Overview: truyền `photo` cho `TripCover`.

**F2 — quản lý ảnh ở Overview:**

- Ô "Photos" là `article` đầu tiên của cột phải (`aside` trong `trip-overview-bento.tsx`), component client mới `src/app/trips/[tripId]/_components/overview/trip-photos-panel.tsx` (ghép trips UI + shared UI). Nhận `initialPhotos: TripPhotoDto[]`, `canManage` (OWNER), `enabled` (D-D14).
  - Có ảnh: `PhotoStack size="compact"`, tiêu đề "Photos" kèm số "4 / 10", nút "Manage photos" (OWNER).
  - Trống, OWNER: thẻ nét đứt "Add photos from this trip" + nút "Add photos" (mở chọn file luôn).
  - Trống, không phải OWNER: không hiện ô (tránh ô rỗng).
  - Tính năng tắt và chưa có ảnh: không hiện ô.
- Hộp thoại "Trip photos" (`src/modules/trips/ui/photos/trip-photos-dialog.tsx`, dùng `Dialog` có sẵn):
  - Lưới 3 cột (2 cột ở 390 px) ảnh vuông `object-cover`, số thứ tự; ảnh 1 có nhãn "Cover".
  - Mỗi ảnh có menu: "Make first", "Edit caption", "Delete" (xác nhận "Delete this photo? It is removed from the trip and from Explore."). "Make first" gọi `PUT …/order`.
  - "Add photos": `<input type="file" accept="image/*" multiple>`; chỉ nhận đến khi đủ 10; xử lý **tuần tự**, mỗi ảnh có trạng thái "Preparing…", "Uploading…", "Added", hoặc lỗi theo mã (§4.1). Lỗi 429 ghi "You've added a lot of photos. Try again in N minutes."
  - Ghi chú dưới nút: "Photos are resized and location data is removed. When you share this trip to Explore, its photos are public."
- Xử lý ảnh ở trình duyệt (`src/modules/trips/ui/photos/prepare-photo.ts`): `createImageBitmap(file, { imageOrientation: "from-image" })` → canvas theo `fitWithin(…, 1600)` → `canvas.toBlob("image/webp", 0.82)`; nếu kết quả không phải `image/webp` thì `image/jpeg` 0,85. Kết quả > 1,5 MB → thử lại chất lượng 0,7 một lần, vẫn quá thì báo lỗi. File gốc > 25 MB hoặc không decode được (ví dụ HEIC ngoài Safari) → "This photo format isn't supported here. Try a JPEG or PNG." Không giữ file gốc, không dùng browser storage.
- Hộp thoại publish (`publication-management.tsx`): dòng "N photos will be public on Explore." (N = số ảnh hiện có, lấy từ `GET …/photos` hoặc prop); `photosOutdated` khi `publishedPhotoIds` khác danh sách id hiện tại theo thứ tự → "Photos changed since you last shared. Update to show them."

### 4.6 Dọn file mồ côi (B1)

`scripts/photo-orphans.mjs`: liệt kê pathname dưới `trips/` trên Blob (`list`, phân trang), so với `TripPhoto.storageKey` trong DB. Mặc định chỉ in số lượng và tối đa 20 pathname; `--confirm=<host>/<db>` (như `seed-engagement.mjs`) mới xóa. Không đọc file env: dùng `DATABASE_URL` và `BLOB_READ_WRITE_TOKEN` của shell. Có test cho phần so khớp thuần (`.d.mts` + unit).

## 5. Rủi ro

| Rủi ro                                                     | Mức             | Xử lý                                                                                                                    |
| ---------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Vượt hạn mức Hobby → Blob khóa 30 ngày, mọi ảnh hỏng       | Cao nếu xảy ra  | Trần 60 upload/ngày, 900 MB; một bản mỗi ảnh; xóa miễn phí; theo dõi Usage trên Vercel (user)                            |
| 10 GB truyền dữ liệu/tháng: ảnh ~300 KB × lượt xem Explore | Trung bình      | Ảnh thẻ `loading="lazy"`; cache 1 năm (ảnh không bao giờ ghi đè); theo dõi Usage. Nếu gần trần: thêm thumbnail (backlog) |
| Ảnh của Trip riêng tư mở được nếu lộ URL (D-D9)            | Thấp–Trung bình | Hậu tố ngẫu nhiên; URL chỉ trả cho thành viên; ghi rõ trong docs quyền riêng tư                                          |
| EXIF/GPS lộ vị trí                                         | Trung bình      | Mã hóa lại ở trình duyệt; server từ chối file còn EXIF/XMP; unit test                                                    |
| Nội dung vi phạm trên trang công khai                      | Trung bình      | Chỉ OWNER ACTIVE, có hạn mức; xóa thủ công qua SQL + script (runbook); nút báo cáo là backlog                            |
| File mồ côi khi xóa file lỗi                               | Thấp            | Xóa dòng trước, file sau; log; `photo-orphans.mjs`                                                                       |
| Upload song song vượt 10 ảnh                               | Thấp            | Khóa Trip khi insert; xóa file nếu insert lỗi                                                                            |
| HEIC/ảnh lớn không decode được ở một số trình duyệt        | Thấp            | Báo lỗi rõ; Safari decode được HEIC                                                                                      |
| Hiệu ứng lật gây khó chịu                                  | Thấp            | `prefers-reduced-motion` → mờ dần                                                                                        |
| Máy dev quá tải                                            | Trung bình      | Một việc nặng một lúc, `--maxWorkers=1`–2, E2E từng spec                                                                 |

## 6. Task DAG, sở hữu file và kiểm thử

```text
O1 (dependency, migration, domain, limits, env, storage interface, error codes)
  → B1 (storage drivers, photo service + routes, delete with trip, orphan script)
  → B2 (publish copy, public reads, DTOs, clone check, TripCover photo prop)
  → F1 (PhotoStack + every cover slot) → F2 (Overview panel, photos dialog, client resize, publish dialog)
  → E1 (E2E full flow) → V1 (verifier) → O2 (docs, closeout)
```

Một nhánh `wave-d/wd`, worktree `D:/tripshare-worktrees/wave-d` (user chép cả `.env.local` và `.env.test.local`). Migration áp vào `tripshare_test` và `tripshare_dev` bởi task; Neon production do **user** áp (sau khi tạo backup branch).

**O1:** `package.json` + lockfile (`@vercel/blob`, phiên bản chính xác, không `^`); `prisma/schema.prisma` + migration (+ CHECK); `src/modules/trips/domain/photos.ts` + test (§4.1, gồm `sniffImageType`, `hasImageMetadata`, `fitWithin`, schema); `rate-limit.ts` (3 dòng); env schema + `.env.example`; `src/shared/storage/photo-storage.ts` với interface, `isPhotoStorageEnabled`, `createMemoryPhotoStorage` và driver tạm ném `new Error("photo storage: implemented in WD-B1")` (comment `// WD-B1 replaces this placeholder.`); mã lỗi trong file lỗi dùng chung nếu có danh mục. Kiểm: `prisma migrate deploy` trên `tripshare_test`, `db:generate`, unit domain, toàn bộ unit, typecheck, lint.

**B1 — test:**

- Unit `photo-storage.test.ts`: driver local ghi/đọc/xóa trong thư mục tạm, chặn `..`; driver blob gọi `put` với `access: "public"`, `addRandomSuffix: true`, `contentType` (mock `@vercel/blob`), lỗi SDK → `PHOTO_STORAGE_UNAVAILABLE`.
- Unit `route.test.ts` cho `readLimitedBytes` (đúng cỡ, 413).
- Integration `src/test/integration/trip-photo.integration.test.ts` (DB thật, kho memory): OWNER upload 201 (dòng đúng `position`, `sizeBytes`); MEMBER và người không phải thành viên 403, Trip không tồn tại 404, khách 401, sai origin 403; 415 loại lạ; 400 byte giả/EXIF/kích thước 0 hoặc 5000; 413 > 1,5 MB; 409 ảnh thứ 11; 503 khi không có kho (không đếm hạn mức); 503 `PHOTO_STORAGE_FULL` khi vượt trần (dùng sizeBytes giả); hạn mức 20/giờ (bật `RATE_LIMIT_DISABLED=""`), global chỉ đếm khi user qua; reorder đúng và 409 khi tập id sai; PATCH caption (trim, `""` → null, 81 ký tự → 400); DELETE dồn `position` và gọi `storage.delete`; xóa Trip gọi `storage.delete` với mọi key; lỗi `storage.delete` không làm hỏng request.
- Unit script: so khớp mồ côi (thuần).

**B2 — test:**

- Integration `trip-photo-publication.integration.test.ts`: publish gán `publishedPosition`; detail công khai có `photos` đúng thứ tự, list có `coverPhoto` = ảnh đầu; ảnh thêm sau publish không có trên trang công khai tới khi republish; reorder sau publish không đổi thứ tự công khai tới khi republish; xóa ảnh sau publish biến mất ngay khỏi detail và list; unpublish → API công khai 404 như cũ; Trip DTO có `coverPhoto`; clone tạo Trip có 0 ảnh; `PhotoViewDto` không có id user, `storageKey`, `uploadedBy`; list Explore không N+1 (đếm query hoặc kiểm truy vấn gộp).
- Unit `trip-cover.test.tsx`: `photo` ưu tiên hơn `coverKey`; lỗi tải → `coverKey` → marble.

**F1 — test:** `photo-stack.test.tsx`: một ảnh không phải nút; nhiều ảnh: click/Enter/Space/→ sang ảnh kế, ← về trước, cuối quay về đầu, `aria-label` đúng số, bỏ qua click khi đang lật, reduced motion (mock `matchMedia`) không có lớp dịch chuyển; ảnh lỗi hiện fallback. Test các nơi dùng: detail có ảnh hiện stack, không ảnh giữ figure cũ.

**F2 — test:** `prepare-photo.test.ts` (mock `createImageBitmap`/canvas: đúng kích thước, chọn WebP, fallback JPEG, quá cỡ thử 0,7, lỗi decode); `trip-photos-dialog.test.tsx` (upload tuần tự, trạng thái từng ảnh, đủ 10 thì tắt nút, Make first gọi PUT với thứ tự đúng, Delete có xác nhận, thông điệp 429/409/415/503); `trip-photos-panel.test.tsx` (OWNER/MEMBER/trống/tắt); publish dialog (số ảnh, `photosOutdated`).

**E1 — E2E** `src/test/e2e/trip-photos-flow.spec.ts` (driver `local`: O1 thêm `PHOTO_STORAGE_DRIVER: "local"` vào `webServer.env` của `playwright.config.ts`, cạnh `RATE_LIMIT_DISABLED` và các biến `AI_*` giả đang có): OWNER tạo Trip, mở Overview, thêm 3 ảnh (file WebP từ `public/covers/`) → thấy "3 / 10" và stack; "Make first" ảnh 3 → ô thẻ vé và thẻ My Trips dùng ảnh đó; publish (hộp thoại ghi "3 photos will be public on Explore."); cửa sổ khách mở plan: stack hiện, bấm → "Photo 2 of 3", phím → tới ảnh 3 rồi quay về 1; thẻ Explore dùng ảnh đầu; OWNER xóa một ảnh → tải lại trang công khai còn 2; MEMBER thấy stack, không có "Manage photos"; ảnh tải lên không chứa chuỗi `Exif` (đọc file từ route dev-photos); kiểm 390 px không tràn ngang.

**V1:** gates đầy đủ + integration + toàn bộ E2E (từng spec một); `rg "WD-B1 replaces" src` = 0; `@vercel/blob` chỉ import trong `photo-storage.ts`; route dev-photos 404 khi `NODE_ENV=production` (test); log không chứa URL hay chú thích; không có `localStorage`/`sessionStorage` trong `trips/ui/photos`; `PhotoViewDto` công khai không lộ id user hay `storageKey`; quyền OWNER ở mọi route ghi; người ngoài không đọc được `GET …/photos`; bàn phím đi được qua stack và hộp thoại; ảnh chụp 1440 và 390, sáng và tối (stack ở trang công khai, ô Photos, hộp thoại).

## 7. Triển khai

1. **User** (trước khi gộp): Vercel → Storage → tạo **Blob store** (public) **ở vùng Singapore (sin1)** (vùng chọn lúc tạo và **không đổi được sau đó**; cùng vùng với Neon và Functions để upload nhanh), nối với project cho Production, Preview, Development; kiểm `BLOB_READ_WRITE_TOKEN` có trong Environment Variables. Local: thêm `PHOTO_STORAGE_DRIVER=local` vào `.env.local` (hoặc `vercel env pull` để dùng Blob thật).
2. **User:** tạo backup branch trên Neon, áp migration (`corepack pnpm prisma migrate deploy` với `DATABASE_URL` của Neon).
3. Gộp `wave-d/wd` → `main` → push → Vercel deploy.
4. Smoke trên `https://www.tripshare.tech`: OWNER thêm 3 ảnh (một ảnh chụp từ điện thoại), "Make first", thẻ My Trips đổi ảnh bìa; publish; cửa sổ ẩn danh mở plan, bấm lật qua 3 ảnh; thẻ Explore hiện ảnh đầu; xóa một ảnh, tải lại trang công khai còn 2; MEMBER không thấy nút quản lý; tải một ảnh JPEG từ điện thoại có GPS về rồi kiểm không còn EXIF (mở URL, xem thuộc tính file); Vercel Usage → Blob hiện số thao tác hợp lý.
5. Rollback: quay code trên Vercel; bảng `TripPhoto` để nguyên (không đọc tới); file trên Blob dọn bằng `photo-orphans.mjs` nếu cần.

## 8. O2 — docs cần sửa và kết quả

- `docs/01-overview-final.md` (tính năng + bảng ngoài phạm vi), `docs/02-erd-final.md` (`TripPhoto`), `docs/03-api-routes.md` (5 route + dev-photos), `docs/04-auth-permissions.md` (quyền, hạn mức, D-D9), `docs/05-services.md`, `docs/09-testing-strategy.md`, `docs/10-deployment.md` (Blob store, env, hạn mức Hobby), `docs/11-community-decisions.md` (ảnh trên plan công khai, D-D6/D-D8, clone không mang ảnh), `docs/13-ui-ux-spec.md` (PhotoStack, ô Photos, hộp thoại), `docs/release-runbook.md` (bước user, smoke, script mồ côi, xóa ảnh vi phạm), `docs/auth-account-lifecycle-runbook.md` (ảnh khi BANNED/DELETED).
- Kết quả thực hiện (2026-11-05, nhánh `wave-d/wd`): O1 `b4a58d7`, B1 `1b97cab`, B2 `e0fa78a`, F1 `4712696`, F2 `94a9015`, E1 `70854b5`, docs `b13509d`, sửa sau V1 `91bccdc`.
- Kiểm chứng: unit 938/938; integration đầy đủ 20 file 247/247 (chạy sau bản sửa V1); typecheck, lint, format sạch; ranh giới client 0 rò (59 mục); import động lên trên 1/1 mỗi file; `rg "WD-B1 replaces" src` = 0; `@vercel/blob` chỉ trong `photo-storage.ts` (script `photo-orphans.mjs` cũng dùng, vì không thuộc `src`). E2E: `trip-photos-flow` qua hai lần riêng sau bản sửa (cùng các lần trước đó), `assistant-flow`, `auth-flow`, `community-flow`, `engagement-flow`, `expense-flow`, `landing-flow`, `plan-draft`, `plan-flow`, `publication-flow`, `trip-flow` qua (verifier chạy từng spec; vài spec lỗi lần đầu do dev server lạnh rồi qua khi chạy riêng). Ảnh chụp 1440 và 390, sáng và tối, đã xem.
- V1 (`docs/plans/wd-drafts/v1-docs.md`): verifier khuyến nghị FAIL vì một lỗi chặn do Orchestrator (3 test `public-plan.integration` chưa biết `coverPhoto`/`photos`); đã sửa. Verifier **không** được chạy lần hai; Orchestrator tự chạy lại integration đầy đủ và E2E ảnh. Phát hiện nhỏ đã sửa: URL ảnh lộ tripId, E2E lấy mẫu một lần, ngữ nghĩa danh sách, chồng ảnh rỗng. Chấp nhận: hạn mức đếm trước khi kiểm quyền (thứ tự plan đã chốt); kiểm tra metadata chỉ EXIF/XMP (đúng hợp đồng).
- Sai lệch so với plan, đã chấp nhận: người không phải thành viên của Trip có thật nhận 403 (không phải 404; sửa plan); ô Photos nằm dưới thẻ vé ở cột trái (gần đầu trang trên điện thoại); `PhotoStack` có thêm prop `destination`; `415` thêm vào `HttpErrorStatus`; `requireMembership` chuyển sang `trips/server/trip-access.ts`; trang gọi `router.refresh()` khi đóng hộp thoại sau thay đổi; E1 tìm ra thẻ vé không đổi ảnh bìa (đã sửa bằng `router.refresh()`).
- Chưa kiểm: hành vi của Vercel Blob thật (hạn mức, cache 60 s sau khi xóa) và migration trên Neon (user đã áp, user báo cáo); smoke D1–D7 trên production do user làm.
- Còn mở / backlog: toggle công khai từng ảnh; thành viên cùng tải ảnh; nút báo cáo; kiểm tra IPTC/COM; thumbnail nếu băng thông Blob gần trần; dọn `.next` của worktree cũ (ổ D: gần đầy).
