# TripShare — Deployment

Tài liệu này định nghĩa deployment, CI/CD, environment và monitoring cho TripShare v1.

Nguồn tham chiếu:
- `docs/09-testing-strategy.md`

---

# 1. Production stack

```text
Application:
Vercel

Database:
Neon PostgreSQL

CI:
GitHub Actions

CD:
Vercel automatic deployment

Monitoring:
Sentry + Vercel logs
```

---

# 2. Environments

TripShare v1 dùng:

```text
development
test
production
```

Không có staging environment riêng trong v1.

## development

Dùng cho local development.

Ví dụ:

```text
Next.js local server
development database
development OAuth credentials
development Liveblocks project/environment
```

## test

Dùng cho automated tests.

Yêu cầu:
- PostgreSQL test database riêng;
- test credentials riêng;
- không dùng production data;
- deterministic setup/reset.

## production

Dùng cho người dùng thật.

Production secrets chỉ cấu hình trong production environment.

---

# 3. Vercel deployment

Next.js application deploy trên Vercel.

Workflow mặc định cho dự án cá nhân:

```text
push main hoặc Pull Request vào main
    ↓
CI required checks
    ↓
Vercel production deploy
```

Feature branch/PR không bắt buộc cho công việc thường ngày. PR là tùy chọn cho thay đổi lớn hoặc rủi ro và có thể dùng Vercel Preview Deployment.

Preview environment không được dùng production database credentials.

**Thực tế (M9-D1, 2026-10-25):**

- Địa chỉ chính thức: `https://www.tripshare.tech`; `tripshare.tech` chuyển hướng 308 sang `www`. `APP_URL`, redirect URI Google OAuth và webhook Liveblocks đều dùng bản `www` (dịch vụ ngoài không đi theo chuyển hướng).
- Vercel tự deploy mỗi lần push `main`, không chờ GitHub Actions trừ khi bật **Deployment Checks** (https://vercel.com/docs/deployment-checks). Sơ đồ "CI → deploy" ở trên chỉ đúng khi đã bật.
- Webhook Liveblocks: chữ ký sai hoặc thiếu trả `401 INVALID_WEBHOOK_SIGNATURE`; thiếu `LIVEBLOCKS_WEBHOOK_SECRET` trả `503`; room không thuộc database này trả `204`.
- Quy trình release, smoke test, rollback, diễn tập khôi phục: `docs/release-runbook.md`.

---

# 4. Database

Production database:

```text
Neon PostgreSQL
```

Dùng Prisma làm ORM.

Environment variable:

```text
DATABASE_URL
```

Test environment dùng:

```text
DATABASE_URL_TEST
```

Production và test database phải tách biệt hoàn toàn.

### Neon: URL pooled và direct (M9-B6)

- `DATABASE_URL`: URL **pooled** của Neon (host có `-pooler`). App dùng qua `@prisma/adapter-pg`; đặt trên Vercel.
- `DATABASE_URL_UNPOOLED`: URL **direct** (host không có `-pooler`). Chỉ Prisma CLI dùng (`prisma migrate deploy`), vì Schema Engine không chạy qua pooler. `prisma.config.ts` đọc biến này trước, không có thì dùng `DATABASE_URL`, nên máy local và CI không cần đặt.
- Migrate production từ máy user: đặt `DATABASE_URL_UNPOOLED` (và `DATABASE_URL`) trong phiên terminal, chạy `corepack pnpm exec prisma migrate deploy`, rồi xóa biến. Không đặt URL production vào file env của repo.
- Tên biến theo hướng dẫn của Neon cho Prisma 7: https://neon.com/docs/guides/prisma

### Thời gian chạy hàm trên Vercel (M9-B6)

Các route chờ Liveblocks trong một transaction (đổi plan mode, đổi ngày, xóa trip, xóa/rời thành viên, sync lịch trình, realtime auth, publication, place, webhook Liveblocks) khai `export const maxDuration = 300`. Một lần đổi plan mode đã đo được 30–40 giây. 300 giây là mức tối đa của gói Hobby khi bật **Fluid compute** (cũng là mặc định); project phải bật Fluid compute, nếu không gói Hobby chỉ cho tối đa 60 giây. Nguồn: https://vercel.com/docs/functions/limitations

---

# 5. Database migrations

Schema changes dùng Prisma migration.

Đợt B thêm migration `20261103000000_public_plan_engagement` (chỉ thêm bảng/cột/index/CHECK; `ADD COLUMN … DEFAULT 0` không viết lại bảng). Áp lên production **trước** khi deploy code mới; rollback code không cần rollback migration. Chạy bằng `DATABASE_URL_UNPOOLED` theo `docs/release-runbook.md`, chỉ khi user đồng ý.

Flow:

```text
schema.prisma change
    ↓
generate migration
    ↓
review migration
    ↓
test migration
    ↓
merge
    ↓
apply production migration
```

Không dùng:

```text
prisma db push
```

để thay thế migration trong production.

Migration phải được commit vào repository.

## Plan mẫu cho Explore (M9-B7)

`scripts/seed-sample-plans.mjs` đăng 10 PublicPlan mẫu (tiếng Việt, dữ liệu ở `scripts/sample-plans-data.mjs`). Tác giả là tài khoản "TripShare" (`samples@tripshare.invalid`, không mật khẩu, không OAuth nên không đăng nhập được). Mỗi plan có Trip riêng tư, Place, lịch trình, Yjs document và snapshot dựng giống hệt projector; test `src/test/integration/sample-plans.integration.test.ts` kiểm chứng điều này.

Chạy sau khi migrate, với URL direct (không qua pooler):

```powershell
$env:DATABASE_URL = "<URL direct của Neon>"
node scripts/seed-sample-plans.mjs --dry-run              # chỉ kiểm dữ liệu, in host/tên DB
node scripts/seed-sample-plans.mjs --confirm=<tên DB>     # ghi; tên phải khớp DB trong URL
Remove-Item Env:DATABASE_URL
```

- Chạy lại an toàn: cập nhật đúng các hàng đó, giữ nguyên id và `publishedAt`, nên Trip người dùng đã clone từ plan mẫu vẫn giữ liên kết nguồn.
- Script dừng và không ghi gì nếu id của nó đã thuộc người khác.
- Gỡ một plan mẫu: đặt `status = 'UNPUBLISHED'` cho PublicPlan đó (id `sample-<slug>-public`); không xóa hàng vì Trip đã clone có thể trỏ tới. Lần chạy seed sau sẽ đăng lại nó.

---

# 6. CI pipeline

GitHub Actions chạy trên cả `push` tới `main` và `pull_request` tới `main`.

Pipeline:

```text
checkout
  ↓
install dependencies
  ↓
lint
  ↓
typecheck
  ↓
unit tests
  ↓
start PostgreSQL test service
  ↓
apply migrations
  ↓
integration tests
  ↓
build application
  ↓
start app
  ↓
Playwright E2E
```

PR không được merge nếu required checks fail; direct push tới `main` vẫn phải chạy cùng suite và production deploy chỉ tiếp tục khi checks pass.

---

# 7. CD pipeline

CD do Vercel quản lý.

```text
merge main
    ↓
Vercel build
    ↓
production deployment
```

GitHub Actions không trực tiếp deploy production trong v1.

Vercel production deployment chỉ chạy sau khi commit trên `main` đã qua required CI checks, bất kể commit đến từ PR hay direct push.

---

# 8. Environment variables

Các nhóm environment variable dự kiến:

```text
DATABASE_URL

AUTH_SECRET

APP_URL

Google OAuth credentials

RESEND_API_KEY
EMAIL_FROM

Liveblocks credentials

Sentry credentials

GEOCODING_BASE_URL (tùy chọn)

AI_API_KEY, AI_PROVIDER, AI_BASE_URL, AI_MODEL, AI_FALLBACK_MODELS (tùy chọn; không có AI_API_KEY thì tắt bản nháp AI)
LOCATIONIQ_API_KEY, LOCATIONIQ_BASE_URL (tùy chọn, Wave E; không có key thì bản nháp và thẻ trợ lý chỉ dùng Photon)

RATE_LIMIT_DISABLED (chỉ local/test; bị bỏ qua ở production)

NEXT_PUBLIC_CARTO_BASEMAPS_KEY (tùy chọn, public)
```

`EMAIL_FROM` phải thuộc sender/domain đã verify trong Resend. Preview/test không dùng production recipient list hoặc production API key.

## Trang tĩnh và cache CDN (Wave G, plan 36)

`/`, `/login`, `/register` (○ trong bảng route của `next build`) và `/plans/[publicPlanId]` (●, ISR: render ở lượt xem đầu, giữ tối đa 1 giờ, làm mới ngay khi publish, unpublish, xóa Trip hoặc đổi ảnh công khai qua `revalidatePath`) được Vercel phục vụ từ CDN, không khởi động function. Kiểm sau deploy: lần thứ hai mở trang có `X-Vercel-Cache: HIT`. Rollback từng trang: đặt lại `export const dynamic = "force-dynamic"`. Không có biến môi trường mới. Trang sau đăng nhập vẫn động (cold start ≈ 2 s khi function nguội, đo 2026-11-22: `/api/health` 1,9 s lần đầu, 0,27 s lần sau).

## Geocoding (tìm kiếm Place, FEAT-01)

`GEOCODING_BASE_URL` là biến server-only, tùy chọn: base URL của một geocoder tương thích Photon (`<base>/api/?q=&limit=5[&lat=&lon=]`). Để trống hoặc không đặt thì dùng Photon public `https://photon.komoot.io`. Giá trị phải là URL `http(s)`; nếu sai, route tìm kiếm trả `500 INTERNAL_ERROR` (lỗi cấu hình, không gọi ra ngoài) còn các route khác không bị ảnh hưởng.

Trình duyệt không gọi Photon; route `GET /api/v1/trips/:tripId/place-search` là nơi duy nhất gọi upstream (timeout 5 s, Next Data Cache `revalidate: 86400` cho response `200`, header `User-Agent: TripShare/0.1 (+APP_URL)`).

Vì mọi request tìm kiếm đi ra từ IP của server (Vercel), nếu Photon public throttle hoặc chặn IP đó thì **toàn bộ người dùng cùng mất tìm kiếm** cùng lúc: route trả `503 GEOCODING_UNAVAILABLE`, UI hiện thông báo dự phòng, và click bản đồ hoặc nhập tọa độ tay vẫn dùng được. Rate limit theo user cho route này thuộc M9 (G9); FEAT-01 chỉ dựa vào auth và debounce.

Hướng xử lý khi bị throttle kéo dài: đặt `GEOCODING_BASE_URL` sang Photon tự host, hoặc sang một proxy của provider có API key với cùng request/response Photon, rồi redeploy. Không cần sửa code.

**LocationIQ (Wave E, plan 34):** `LOCATIONIQ_API_KEY` (server-only) bật LocationIQ cho các lần tra của bản nháp AI và thẻ địa điểm của trợ lý, và làm nguồn dự phòng cho gợi ý điểm đến và ô tìm địa điểm khi Photon hỏng; `LOCATIONIQ_BASE_URL` mặc định `https://eu1.locationiq.com` (gần Singapore hơn `us1`; không có vùng châu Á). Gói free: 5.000 request/ngày, 2/giây, 60/phút; app tự giới hạn 4.500/ngày (`geocode-locationiq-global-day`, không bị `RATE_LIMIT_DISABLED` tắt), giãn cách 550 ms trong một bản nháp, 429 theo giây thử lại 1 lần. Bắt buộc ghi nguồn có link LocationIQ (dòng "Search by LocationIQ.com · © OpenStreetMap contributors" dưới thẻ trợ lý và "Places checked with LocationIQ and OpenStreetMap" dưới bản nháp). Từ Wave E, Photon không còn là điểm lỗi duy nhất của bản nháp AI (LocationIQ trước, Photon dự phòng), nhưng vẫn là nguồn duy nhất của place search. Wave F (plan 35): gợi ý điểm đến chuyển sang LocationIQ autocomplete khi Photon lỗi; một điểm dừng có thể tốn tới 3 request LocationIQ (chỉ khi các truy vấn trước trượt), vẫn dưới trần 4.500/ngày; không có biến môi trường mới.

Trước Wave E, Photon là **điểm lỗi duy nhất** của cả place search (FEAT-01) lẫn bản nháp AI (AI-01): khi Photon sập hoặc từ chối, cả hai trả `503 GEOCODING_UNAVAILABLE`. Trong E1 của AI-01 (~250 request Photon trong ~1 giờ), Photon public từ chối/hết giờ ở 2 đợt, kể cả từ mạng khác. Mỗi bản nháp gửi ~10–25 request Photon (tuần tự, cách nhau ≥ 500 ms), nhiều hơn hẳn place search. Backlog sau release (user, 2026-10-26): thêm geocoder dự phòng, hoặc chuyển sang Photon tự host qua `GEOCODING_BASE_URL`.

## Bản nháp AI (AI-01)

Bốn biến server-only, đều tùy chọn (`src/shared/env/schema.ts`, `aiEnvironmentSchema`):

| Biến | Ý nghĩa |
|---|---|
| `AI_API_KEY` | Key của nhà cung cấp AI. Không đặt (hoặc rỗng) thì tính năng **ẩn hoàn toàn**: không có lối vào "Plan with AI", `/trips/new/draft` trả 404, `POST /api/v1/plan-drafts` trả `503 AI_UNAVAILABLE` |
| `AI_FALLBACK_MODELS` | Wave E: danh sách model dự phòng, cách nhau bởi dấu phẩy, tối đa 3 (production: `gemini-3.1-flash-lite`, cùng key Gemini). Provider trực tiếp gọi model kế tiếp khi model trước lỗi nhanh (429/5xx); `openrouter` gửi thành `models`. Nên giữ 1–2 model (3 model vẫn dưới `maxDuration` nhưng sát) |
| `AI_PROVIDER` | `gemini` (mặc định) \| `openai` \| `deepseek` \| `groq` \| `openrouter` (Wave E, cần credit trả trước, tối thiểu $5) \| `custom`. Chọn chế độ JSON, tên tham số và URL/model mặc định (bảng `PROVIDER_OPTIONS`, `docs/05-services.md` §20.2) |
| `AI_BASE_URL` | URL `http(s)` của endpoint OpenAI-compatible; mặc định theo `AI_PROVIDER`. Bắt buộc khi `custom` |
| `AI_MODEL` | Tên model; mặc định theo `AI_PROVIDER` (`gemini` → `gemini-3.5-flash-lite`, mặc định của app sau E1). Bắt buộc khi `custom` |

Giá trị sai (provider lạ, URL không phải `http(s)`, `custom` thiếu URL/model) là lỗi cấu hình và cũng **ẩn tính năng**: `isPlanDraftEnabled()` trả false và ghi log `env:ai`, nên không có lối vào và `/trips/new/draft` trả 404; `/trips/new` và My Trips vẫn chạy bình thường. Nếu vẫn có request tới `POST /api/v1/plan-drafts`, route lỗi rõ ràng (`500 INTERNAL_ERROR`, có log), không âm thầm chạy với cấu hình sai. Đổi nhà cung cấp hay model chỉ là đổi biến rồi redeploy, không sửa code. Khi đổi `AI_PROVIDER` thì sửa tên nhà cung cấp trong câu thông báo D9 trên form: "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note."

**Free tier (D12):** hiện chỉ dùng free tier, không bật thanh toán. Hạn mức của Gemini tính theo **project** (không theo key) và chỉ xem được trong AI Studio (`aistudio.google.com/rate-limit`); project hiện tại với `gemini-3.5-flash-lite`: RPD 500, khoảng RPM 15 / TPM 250K (đọc 2026-10-25), RPD reset lúc nửa đêm giờ Thái Bình Dương. Giới hạn của app (5/giờ, 15/ngày mỗi user, 100/ngày toàn hệ thống, rule toàn hệ thống chỉ đếm khi rule user qua) giữ dưới RPD: mỗi bản nháp tối đa 2 lần gọi AI (lần gọi lại khi JSON/zod lỗi), mỗi lần gọi thêm tối đa 1 request khi nhà cung cấp trả 5xx nhanh (≤ 10 s, thử lại sau 2 s), SDK không tự thử lại (`AI_SDK_MAX_RETRIES = 0`), và không thử lại khi 429, timeout hay lỗi kết nối; tức tối đa 4 request HTTP mỗi bản nháp, ≤ 400 request/ngày với 100 bản nháp/ngày, trong RPD 500. Vượt hạn mức → nhà cung cấp trả 429 → `503 AI_UNAVAILABLE`. Ở free tier, Google dùng dữ liệu gửi lên để cải thiện sản phẩm; điều khoản Gemini chỉ cho Paid Services khi phục vụ người dùng EEA/Thụy Sĩ/Anh.

**Ảnh Trip (Đợt D, plan 33).** Tạo **Blob store public ở Singapore (sin1)** (Vercel → Storage; vùng không đổi được sau khi tạo), nối với project cho Production, Preview, Development; Vercel thêm `BLOB_READ_WRITE_TOKEN`. Không có token thì mọi lối vào tải ảnh ẩn, ảnh đã có vẫn hiện. Gói Hobby: 1 GB lưu trữ, 2.000 thao tác ghi (advanced), 10.000 thao tác đọc/liệt kê (simple) và 10 GB truyền dữ liệu mỗi tháng; **vượt thì Blob bị khóa 30 ngày** (không tính tiền). App tự đặt trần dưới các mức đó: 60 ảnh/ngày toàn hệ thống, tổng 900 MB, mỗi ảnh một bản ≤ 1,5 MB (1600 px, WebP), xóa miễn phí. Theo dõi Vercel → Usage → Blob. Local: `PHOTO_STORAGE_DRIVER=local` ghi vào `.tripshare/photos` (bị bỏ qua ở production). Migration `20261105000000_trip_photo` phải áp lên Neon **trước** khi deploy code (backup branch trước). `node scripts/photo-orphans.mjs` báo file không còn dòng nào trỏ tới (thêm `--delete --confirm=<db>` để xóa).


**Trợ lý AI (Wave C)** dùng chung `AI_*` và chung quota project với Plan with AI: trần riêng 150 yêu cầu/ngày cho trợ lý (`POST /api/v1/assistant/chat`, 15/giờ và 50/ngày mỗi user), Plan with AI giữ 100/ngày. Route khai `maxDuration = 120`; trả lời là stream NDJSON, Vercel/proxy không được đệm (`cache-control: no-store`). Hết quota thì người dùng thấy thông báo tạm thời không dùng được. Không có fallback trả phí.

**Bật paid tier sau (tùy chọn, chỉ là cấu hình phía nhà cung cấp):** AI Studio → API keys/Projects → "Set up billing" cho project, liên kết Cloud Billing account và nạp trước tối thiểu 5 USD (Prepay). Key hiện có thừa hưởng tier và billing của project. Khi bật thì sửa câu D9 (bỏ "which may use it to improve its models") và có thể nâng giới hạn D2 trong `src/shared/http/rate-limit.ts`.

**Vercel:** thêm `AI_API_KEY` (và các biến khác nếu khác mặc định) vào Production; `.env.local` cho local. Route `POST /api/v1/plan-drafts` khai `maxDuration = 300` (cần Fluid compute như mục "Thời gian chạy hàm trên Vercel"): phần AI tối đa 2 lần gọi × 90 s (cộng lần thử lại 5xx nhanh); Photon tuần tự, cách nhau ≥ 500 ms, và không request Photon nào bắt đầu sau hạn chót `DRAFT_DEADLINE.ms = 270_000` của cả bản nháp (quá hạn → `503 GEOCODING_UNAVAILABLE`).

## Tile bản đồ (CARTO Basemaps, M9-F2)

`NEXT_PUBLIC_CARTO_BASEMAPS_KEY` là key **public** của CARTO Basemaps cho tile raster của bản đồ Plan và bản đồ public plan (`src/shared/ui/map-tiles.ts`, đọc qua `src/shared/env/public.ts`). Next inline biến `NEXT_PUBLIC_*` vào bundle lúc `next build`, nên đổi key phải build/deploy lại; ở local phải khởi động lại `next dev`.

- Có key: tile `https://basemaps.cartocdn.com/rastertiles/light_all|dark_all/{z}/{x}/{y}{r}.png?key=…` theo theme của app. Không có key, CARTO trả mọi tile là ảnh "API KEY REQUIRED" (HTTP 200), nên code không gọi CARTO khi biến trống.
- Không có key (để trống): dùng tile OpenStreetMap như trước M9, để dev/test chạy được không cần key. Production nên đặt key: tile OpenStreetMap có Tile Usage Policy riêng (https://operations.osmfoundation.org/policies/tiles/) và có mạng không truy cập được `tile.openstreetmap.org` (quan sát 2026-10-20).
- Xin key miễn phí qua e-mail tại https://carto.com/basemaps/apikey. Giới hạn fair-use, các gói trả phí và định nghĩa "commercial use" nằm trong điều khoản https://carto.com/legal/basemap-terms/ và trang https://carto.com/basemaps; đọc lại trước khi release, không coi con số nào ở đây là cam kết.
- Key nằm trong URL tile mà trình duyệt thấy. Bảo vệ bằng cách giới hạn website/referrer trong dashboard CARTO: chỉ domain production và `localhost`. Dùng key riêng cho preview nếu preview có domain khác.
- Trình duyệt tải tile trực tiếp từ CARTO. Không proxy hoặc cache tile qua server TripShare (điều khoản CARTO cấm, mục 9.c).
- Attribution bắt buộc và phải dễ thấy: "© OpenStreetMap contributors © CARTO", link tới https://www.openstreetmap.org/copyright và https://carto.com/attribution/ (đã có trong control attribution của Leaflet).

Không commit secrets vào repository.

Dùng:

```text
.env.local
```

cho local development.

Commit:

```text
.env.example
```

chỉ chứa variable names/example placeholders.

---

# 9. Authentication environment

Production OAuth callback URL phải trỏ đúng production domain.

Development và production dùng credentials/callback config tách biệt khi provider yêu cầu.

Auth secrets phải khác giữa development và production.

---

# 10. Liveblocks environment

Không dùng production Liveblocks secret trong local/test nếu có thể tách environment/project.

Server-side secret chỉ tồn tại ở server environment.

Không expose Liveblocks secret key xuống browser.

Client chỉ nhận token/authorization thông qua backend realtime-auth flow.

---

# 11. Sentry

Sentry dùng để capture:

```text
server errors
client errors
realtime sync failures
unexpected API failures
```

Các lỗi expected như:

```text
validation 400/422
permission 403
not found 404
```

không cần report như unexpected production errors trừ khi có lý do cụ thể.

Không gửi secrets/password/token vào Sentry metadata.

## Cấu hình (M9-B3)

- Gói `@sentry/nextjs` 11.6.0. Chỉ bắt lỗi: không tracing, không session replay.
- Biến Vercel (Production): `NEXT_PUBLIC_SENTRY_DSN` (không bí mật) và `SENTRY_AUTH_TOKEN` (bí mật, chỉ dùng khi build để upload source map). Org `neu-vg`, project `tripshare` ghi trong `next.config.js`.
- Chỉ gửi khi `NODE_ENV=production` và có DSN; local, test và CI không gửi gì. Thiếu token thì build vẫn chạy, chỉ bỏ qua upload source map.
- Điểm bắt lỗi: `src/instrumentation.ts` (`Sentry.init` cho Node/Edge, `onRequestError`), `src/instrumentation-client.ts` (trình duyệt), `src/app/error.tsx` và `global-error.tsx`, và `logUnexpectedError` (lỗi 500 của route handler, vốn đã được bắt và trả JSON nên Sentry không tự thấy).
- Lỗi expected (`AppError`, validation, 4xx) không gửi lên Sentry.
- `beforeSend` (`src/shared/observability/sentry-options.ts`) xóa body, header, cookie và query string của request, và query trong URL của breadcrumb, vì link xác minh email và đặt lại mật khẩu mang token trong query. `sendDefaultPii: false`.

---

# 12. Vercel logs

Vercel logs dùng cho:
- request/runtime debugging;
- deployment errors;
- server-side logs.

Không coi Vercel logs là permanent audit storage.

Không log:
- password;
- JWT/session token;
- OAuth token;
- reset token;
- verification token;
- secret credentials.

---

# 13. Health checks

Nếu cần health endpoint:

```text
GET /api/health
```

Response tối thiểu:

```json
{
  "status": "ok"
}
```

Không expose secret/config/database details.

Database deep health check không bắt buộc trong v1.

---

# 14. Production safety

Production phải đảm bảo:

```text
NODE_ENV=production
```

Và:
- production database riêng;
- production secrets riêng;
- HTTPS;
- secure auth cookies/settings;
- error responses không leak stack trace;
- migrations reviewed;
- Sentry enabled.

---

# 15. Branch protection

`main` nên bật required CI checks. Pull Request requirement là tùy chọn; nếu dùng PR thì chỉ merge khi tests pass. Direct push được phép cho workflow cá nhân nhưng phải kích hoạt cùng CI suite trước production deploy.

Required checks tối thiểu:

```text
lint
typecheck
unit
integration
E2E
build
```

Có thể gom nhiều bước trong ít GitHub Actions jobs nếu cần.

---

# 16. Rollback

Nếu deployment lỗi:

```text
Vercel deployment rollback
```

hoặc promote deployment ổn định trước đó.

Database rollback phải thận trọng.

Không assume application rollback có thể tự động reverse destructive database migration.

Schema migration nên ưu tiên backward-compatible khi có thể.

---

# 17. Backups

Dùng backup/PITR capability của Neon theo plan đang sử dụng.

Application không tự xây backup system trong v1.

Trước migration có rủi ro destructive:
- kiểm tra migration;
- xác nhận backup/recovery khả dụng.

---

# 18. No background infrastructure

Production v1 không deploy thêm:

```text
Redis
Celery
BullMQ
dedicated worker
message queue
custom WebSocket server
```

Nếu workload tương lai cần durable background jobs mới bổ sung.

---

# 19. Deployment checklist

Trước production release:

```text
CI green
Prisma migration reviewed
production env vars configured
OAuth callback configured
Liveblocks production credentials configured
Sentry configured
Neon database reachable
Vercel build passes
E2E critical flows pass
```

Sau deploy:

```text
open production app
login
create/read Trip
verify database access
verify Sentry
verify realtime connection
verify public-plan read does not require Trip membership
verify clone creates an independent private Trip
```

---

# 20. Future AI infrastructure

AI-01 (bản nháp lịch trình) chỉ gọi một nhà cung cấp OpenAI-compatible qua `AI_*` (mục "Bản nháp AI" ở §8), không có embedding, vector store hay pipeline đọc dữ liệu Trip; phần dưới vẫn là phạm vi tương lai.

Community v1 chỉ cần public-safe `PublicPlan` data trong PostgreSQL. Future semantic search/chat/recommendation có thể bổ sung embedding provider, vector store, model provider và indexing/sync strategy sau khi Community ổn định.

Không deploy các thành phần AI/vector này trong v1 và không cho future AI pipeline quyền đọc tùy ý private Trip data.

---

# 21. Out of scope v1

Không làm:

```text
Kubernetes
Docker production orchestration
multi-region deployment
blue-green deployment infrastructure
custom CDN architecture
Redis cluster
worker cluster
staging environment
advanced observability stack
vector database
embedding/indexing pipeline
AI model provider ngoài một endpoint OpenAI-compatible cho bản nháp AI (AI-01, §8)
```

---

# 22. Decisions locked for v1

```text
Hosting:
Vercel

Database:
Neon PostgreSQL

CI:
GitHub Actions

CI trigger:
push to main
pull_request to main

Required CI:
lint
typecheck
unit
integration
E2E
build

CD:
Vercel auto deploy after required CI passes on main

Environments:
development
test
production

Staging:
none

Monitoring:
Sentry + Vercel logs

Transactional email:
Resend with verified sender/domain

Background infrastructure:
none
```
