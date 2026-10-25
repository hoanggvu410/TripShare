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

RATE_LIMIT_DISABLED (chỉ local/test; bị bỏ qua ở production)

NEXT_PUBLIC_CARTO_BASEMAPS_KEY (tùy chọn, public)
```

`EMAIL_FROM` phải thuộc sender/domain đã verify trong Resend. Preview/test không dùng production recipient list hoặc production API key.

## Geocoding (tìm kiếm Place, FEAT-01)

`GEOCODING_BASE_URL` là biến server-only, tùy chọn: base URL của một geocoder tương thích Photon (`<base>/api/?q=&limit=5[&lat=&lon=]`). Để trống hoặc không đặt thì dùng Photon public `https://photon.komoot.io`. Giá trị phải là URL `http(s)`; nếu sai, route tìm kiếm trả `500 INTERNAL_ERROR` (lỗi cấu hình, không gọi ra ngoài) còn các route khác không bị ảnh hưởng.

Trình duyệt không gọi Photon; route `GET /api/v1/trips/:tripId/place-search` là nơi duy nhất gọi upstream (timeout 5 s, Next Data Cache `revalidate: 86400` cho response `200`, header `User-Agent: TripShare/0.1 (+APP_URL)`).

Vì mọi request tìm kiếm đi ra từ IP của server (Vercel), nếu Photon public throttle hoặc chặn IP đó thì **toàn bộ người dùng cùng mất tìm kiếm** cùng lúc: route trả `503 GEOCODING_UNAVAILABLE`, UI hiện thông báo dự phòng, và click bản đồ hoặc nhập tọa độ tay vẫn dùng được. Rate limit theo user cho route này thuộc M9 (G9); FEAT-01 chỉ dựa vào auth và debounce.

Hướng xử lý khi bị throttle kéo dài: đặt `GEOCODING_BASE_URL` sang Photon tự host, hoặc sang một proxy của provider có API key với cùng request/response Photon, rồi redeploy. Không cần sửa code.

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
AI model provider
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
