# Runbook release (M9-D1)

Quy trình đưa một commit của `main` lên production `https://www.tripshare.tech`, kiểm tra, rollback và khôi phục. Bổ sung cho `docs/10-deployment.md` (stack, biến môi trường) và `docs/plans/25-m9-release-plan.md` §6 (checklist gốc). Không ghi secret vào file này hay bất kỳ file nào trong repo.

## 0. Địa chỉ và dịch vụ

| Thành phần | Production |
| --- | --- |
| App | `https://www.tripshare.tech` — địa chỉ chính thức. `tripshare.tech` chuyển hướng 308 sang `www` |
| Hosting | Vercel project `trip-share` (Hobby), **Fluid compute bật** |
| Database | Neon: URL pooled (`DATABASE_URL`, host có `-pooler`) cho app; URL direct (`DATABASE_URL_UNPOOLED`) cho `prisma migrate` |
| Email | Resend, domain gửi đã verify SPF/DKIM |
| Realtime | Liveblocks (project dùng chung dev/CI/production, plan 25 Q4) |
| Lỗi | Sentry (khi đặt DSN) + Vercel logs |

Mọi URL gọi ngược về app phải dùng `https://www.tripshare.tech`. Dịch vụ bên ngoài thường không đi theo chuyển hướng 308: webhook Liveblocks trỏ vào `tripshare.tech` (không `www`) bị tính là lỗi 100%.

## 1. Cấu hình một lần (user)

1. **Biến môi trường trên Vercel (Production):** `DATABASE_URL` (pooled), `AUTH_SECRET`, `TRIP_INVITE_SECRET` (khác `AUTH_SECRET`), `APP_URL=https://www.tripshare.tech`, `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET` (client OAuth riêng cho production), `RESEND_API_KEY`, `EMAIL_FROM` (thuộc domain đã verify), `LIVEBLOCKS_SECRET_KEY`, `LIVEBLOCKS_WEBHOOK_SECRET`, `NEXT_PUBLIC_CARTO_BASEMAPS_KEY`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`. **Không** đặt `AUTH_EMAIL_CAPTURE_FILE` hay `RATE_LIMIT_DISABLED`. Preview không được dùng biến database production. Đổi biến nào cũng phải **Redeploy**.
2. **Google OAuth:** Authorized redirect URI `https://www.tripshare.tech/api/auth/callback/google` (có thể thêm bản không `www`).
3. **Liveblocks webhook:** endpoint `https://www.tripshare.tech/api/v1/liveblocks/webhook`, sự kiện `ydocUpdated`. Signing secret của endpoint (bắt đầu `whsec_`) phải bằng `LIVEBLOCKS_WEBHOOK_SECRET` trên Vercel. Gửi thử sự kiện: **204** là đúng; **401** nghĩa là secret không khớp; **503** nghĩa là chưa đặt `LIVEBLOCKS_WEBHOOK_SECRET`.
4. **CARTO:** giới hạn key theo `www.tripshare.tech`, `tripshare.tech` và `localhost`.
5. **Vercel Deployment Checks (khuyến nghị):** mặc định Vercel deploy mỗi lần push `main`, kể cả khi CI đỏ. Trong project → Settings → Deployment Checks → Add Checks → GitHub → chọn các job CI. Khi bật, Vercel vẫn build nhưng chỉ gắn bản mới vào domain production sau khi các check qua. Nguồn: https://vercel.com/docs/deployment-checks
6. **Fluid compute:** Settings → Functions. Các route chờ Liveblocks khai `maxDuration = 300` (docs/10 §4); khi tắt Fluid, gói Hobby chỉ cho tối đa 60 s.

## 2. Mỗi lần release

1. **CI xanh** trên commit sẽ release (tab Actions, cả 5 job). Ghi link run vào plan 25.
2. **Sao lưu và migrate database** (từ máy user, chỉ khi commit có migration mới; kiểm `git diff --stat <bản đang chạy>..<commit> -- prisma/migrations`):

   ```powershell
   $env:DATABASE_URL_UNPOOLED = "<URL direct của Neon>"
   $env:DATABASE_URL = $env:DATABASE_URL_UNPOOLED
   pg_dump --format=custom --file "tripshare-<ngày>.dump" $env:DATABASE_URL_UNPOOLED
   corepack pnpm exec prisma migrate status
   corepack pnpm exec prisma migrate deploy
   corepack pnpm exec prisma migrate status   # phải là "Database schema is up to date!"
   Remove-Item Env:DATABASE_URL_UNPOOLED, Env:DATABASE_URL
   ```

   Migration chỉ được mở rộng tương thích ngược (thêm bảng/cột tùy chọn) để rollback app vẫn chạy với schema mới. Không sửa migration đã chạy: Prisma kiểm checksum. Ngoại lệ đã duyệt: dòng trống cuối `20261022000000_rate_limit/migration.sql` (plan 25).
3. **Deploy:** push `main` (Vercel tự build). Ghi **deployment ID** của bản mới và của bản trước (để rollback) vào plan 25.
4. **Kiểm tra nhanh:** `curl https://www.tripshare.tech/api/health` → `200 {"status":"ok"}`; trang chủ là landing.
5. **Plan mẫu cho Explore** (chỉ lần đầu hoặc khi dữ liệu mẫu đổi): `node scripts/seed-sample-plans.mjs --dry-run` rồi `--confirm=<tên DB Neon>`, với `DATABASE_URL` là URL direct (docs/10 §5).

## 3. Smoke test sau deploy

Làm trên `https://www.tripshare.tech` với tài khoản thật; ghi ngày, người làm, kết quả vào plan 25 (tiêu chí hoàn thành 3).

| # | Bước | Đạt khi |
| --- | --- | --- |
| 1 | `GET /api/health` | `200 {"status":"ok"}` |
| 2 | Đăng ký bằng email thật → nhận mail Resend → xác minh → đăng nhập | Mail đến hộp thư, link mở đúng `www`, vào được app |
| 3 | Đăng nhập Google (tài khoản thứ hai) | Vào được, không lỗi redirect URI |
| 4 | Tạo trip → tạo link mời → tài khoản kia tham gia | Hai người trong Members |
| 5 | Hai tab cùng sửa Plan; đổi plan mode sang View-only | Cả hai "Connected", thay đổi đồng bộ; member mất quyền sửa. Ghi thời gian đổi plan mode |
| 6 | Add place: tìm "Cầu Rồng" → chọn → lưu | Có kết quả, bản đồ hiện tile |
| 7 | Chi phí chia đều → người trả tick "đã trả" → Undo | Số dư cập nhật đúng |
| 8 | Publish → mở Explore ở cửa sổ ẩn danh → xem chi tiết → đăng nhập tài khoản khác → Clone | Trip mới độc lập với trip gốc |
| 9 | Gây một lỗi có chủ đích (theo hướng dẫn kiểm tra của Sentry) | Sự kiện lên Sentry; log 500 không chứa token, mật khẩu, cookie |
| 10 | Đăng nhập sai liên tục 11 lần cùng một email | Lần thứ 11 báo "Too many attempts. Try again later." (Auth.js trả mã `rate_limited`; các API email trả HTTP 429) |

Kiểm thêm webhook Liveblocks: sau bước 5, dashboard Liveblocks có lần gửi mới với mã 2xx.

**Đợt B (like, lượt xem, bình luận)** — migration `20261103000000_public_plan_engagement` phải được áp **trước** khi code deploy (bước 2 ở trên: `migrate status` phải liệt kê nó là pending, `migrate deploy` rồi `migrate status` phải "up to date"). Smoke thêm:

| # | Bước | Đạt khi |
| --- | --- | --- |
| B1 | Tài khoản A đã publish một plan; tài khoản B mở `/plans/<id>` | Thấy Like, "N views · N clones", mục Comments; mở lại cùng ngày không tăng lượt xem của B |
| B2 | B bấm Like rồi bình luận | Nút thành "Liked" (số tăng 1); bình luận hiện đầu danh sách; tải lại vẫn còn |
| B3 | A xóa bình luận của B | Bình luận biến mất; B không còn thấy; `/discover` đếm bình luận giảm |
| B4 | `/discover` ở cửa sổ ẩn danh, bấm biểu tượng bộ lọc → "Most liked" | Thẻ có số like/bình luận/xem/clone; plan có like xếp trước |

**Đợt C (trợ lý AI "Ask TripShare")** — không có migration; không thêm biến môi trường (dùng `AI_*` sẵn có). Smoke trên production:

| #   | Bước                                                                             | Đạt khi                                                                               |
| --- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| C1  | Ẩn danh mở `/discover`, bấm "Ask TripShare"                                      | Được đưa tới đăng nhập, quay lại `/discover` sau khi đăng nhập                        |
| C2  | Đăng nhập, hỏi "Ở Hội An nên ăn món gì?"                                         | Chữ hiện dần (không chờ cả câu), có thẻ địa điểm với "Open map"                       |
| C3  | Hỏi "How do I invite friends to a trip?" rồi "Write a Python function"           | Câu đầu đúng hướng dẫn (Members → Create invitation link); câu sau bị từ chối một câu |
| C4  | `/trips`: chọn một Trip của mình, hỏi "review my plan", bấm "Add to …" ở một thẻ | Hiện "Added"; mở tab Plan thấy địa điểm trong danh sách                               |
| C5  | Đóng khung, mở lại                                                               | Hội thoại trống                                                                       |

**Đợt D (ảnh Trip)** — có **migration** `20261105000000_trip_photo` và **một biến môi trường**. Làm theo thứ tự, trước khi deploy code:

1. Vercel → Storage → tạo **Blob store public, vùng Singapore (sin1)**, nối với project (Production, Preview, Development); kiểm `BLOB_READ_WRITE_TOKEN` trong Environment Variables.
2. Neon: tạo backup branch, rồi áp migration (`corepack pnpm prisma migrate deploy` với `DATABASE_URL`/`DATABASE_URL_UNPOOLED` của Neon trong shell). Kiểm `Database schema is up to date!`.
3. Deploy, rồi smoke trên production:

| # | Bước | Đạt khi |
| --- | --- | --- |
| D1 | Mở Overview của một Trip của mình, "Add photos", chọn 3 ảnh (một ảnh chụp từ điện thoại) | Mỗi ảnh "Added"; "3 / 10"; chồng ảnh hiện ở Overview |
| D2 | "Make first" ảnh thứ 3, đóng hộp thoại | Thẻ vé ở Overview và thẻ My Trips đổi sang ảnh đó |
| D3 | Manage & share → hiện "3 photos will be public on Explore." → Share plan | Publish thành công |
| D4 | Cửa sổ ẩn danh mở trang plan, bấm vào chồng ảnh | Ảnh lật lên, "Photo 2 of 3"; Explore hiện ảnh đầu trên thẻ |
| D5 | Xóa một ảnh trong hộp thoại, tải lại trang công khai | Chỉ còn 2 ảnh ngay |
| D6 | Mở URL của một ảnh đã tải, xem thuộc tính file | Là WebP, không có dữ liệu vị trí (EXIF) |
| D7 | Vercel → Usage → Blob | Số thao tác và dung lượng hợp lý (Hobby: 1 GB, 2.000 ghi/tháng; vượt thì khóa 30 ngày) |

**Gỡ ảnh vi phạm:** không có nút báo cáo. Xóa dòng trong `TripPhoto` (`DELETE FROM "TripPhoto" WHERE "id" = '<id>'`, rồi dồn `position`/`publishedPosition` nếu cần) và xóa file bằng `node scripts/photo-orphans.mjs --delete --confirm=<database>` (file không còn dòng sẽ bị xóa sau 15 phút) hoặc từ trang Blob của Vercel. Rollback code: quay code trên Vercel; bảng `TripPhoto` để nguyên.

**Đợt E (bản nháp AI nhanh hơn: LocationIQ + model Gemini dự phòng, plan 34)** — không có migration. Trước push, user thêm vào Vercel (Production): `LOCATIONIQ_API_KEY`, `AI_FALLBACK_MODELS=gemini-3.1-flash-lite`; giữ `AI_PROVIDER`/`AI_API_KEY`/`AI_MODEL` Gemini như cũ (code cũ bỏ qua hai biến mới, nên thêm sớm cũng an toàn). Smoke trên production:

1. Tạo bản nháp Hội An 2 ngày và Tokyo 3 ngày: mỗi bản xong trong khoảng 10–20 s; dòng "Places checked with LocationIQ and OpenStreetMap" hiện dưới bản nháp, link mở locationiq.com.
2. Vercel Logs: dòng `plan_draft` có `geocodeSources` (phần lớn `locationiq`) và `geocodeMs`; dòng `geocode` không chứa tên địa điểm; `ai_completion` có `servedModel`.
3. Hỏi trợ lý một câu có địa điểm (ví dụ "Ăn gì ở Hội An?"): thẻ địa điểm và dòng "Search by LocationIQ.com · © OpenStreetMap contributors" hiện ra.
4. Tìm địa điểm khi thêm Place và gợi ý điểm đến vẫn chạy (Photon, như trước).

Rollback không cần deploy lại: xóa `LOCATIONIQ_API_KEY` (về Photon) và/hoặc `AI_FALLBACK_MODELS` trên Vercel rồi Redeploy bản hiện tại; hoặc quay code như mục 4.


**Đợt F (tra địa điểm bản nháp bền hơn, plan 35)** — không có migration, không có biến môi trường mới. Đã deploy 2026-11-14 (`641d565`) và 2026-11-15 (`d31d5c7`). Smoke:

1. Tạo bản nháp bằng cách **gõ** điểm đến (ví dụ Hà Giang 3 ngày, không chọn gợi ý): phần lớn điểm được giữ; điểm thiếu hiện ở mục "Suggested, but not on the map" sau lịch trình.
2. Vercel Logs, dòng `plan_draft`: `nameLookups`/`nameFound` (điểm được hỏi lại bằng tên gốc / số tìm thấy), `photonFailed`/`photonSkipped` (Photon dự phòng lỗi / bị cầu dao bỏ qua), `droppedTooFar`.
3. Gợi ý điểm đến vẫn hiện khi gõ; nếu có dòng `destination_suggest` thì Photon đang lỗi và LocationIQ trả lời thay.

Rollback: revert hai merge commit trên rồi push.

**Số liệu mẫu ban đầu (tùy chọn, user chạy)** — để Explore không trống. Là dữ liệu thật: like và bình luận là hàng thật do các tài khoản mẫu (`seed-traveler-NN@tripshare.invalid`, không đăng nhập được) tạo; `viewCount` là bộ đếm; người thật thích hoặc bình luận thì cộng thêm vào đó. Chạy từ máy user với `DATABASE_URL` trỏ production:

```powershell
node scripts/seed-engagement.mjs --dry-run
node scripts/seed-engagement.mjs --confirm=<tên database>
# chỉ plan của một tác giả:
node scripts/seed-engagement.mjs --confirm=<tên database> --author-email=<email>
# gỡ like và bình luận mẫu (lượt xem mẫu vẫn còn):
node scripts/seed-engagement.mjs --confirm=<tên database> --remove
```

Plan đã có dữ liệu mẫu được bỏ qua, nên chạy lại không nhân đôi.

## 4. Rollback

- **App lỗi, schema không đổi:** Vercel → Deployments → bản trước → **Promote to Production** (hoặc Instant Rollback). Kiểm `/api/health`.
- **App lỗi sau migration mở rộng:** rollback app như trên; schema mới vẫn tương thích với bản cũ.
- **Mất hoặc hỏng dữ liệu:** dừng ghi (rollback app hoặc tạm tắt), khôi phục bằng Neon (branch/restore theo thời điểm) hoặc `pg_restore` từ file `pg_dump` vào database mới, đổi `DATABASE_URL`/`DATABASE_URL_UNPOOLED` trên Vercel, `prisma migrate status`, Redeploy, smoke bước 1–4.

## 5. Diễn tập khôi phục (ít nhất một lần, tiêu chí hoàn thành 4)

1. Tạo database tạm trên Neon (branch mới hoặc project thử), không đụng production.
2. `pg_restore --no-owner --dbname "<URL direct database tạm>" "tripshare-<ngày>.dump"`.
3. Chạy `prisma migrate status` với URL tạm: phải là up to date.
4. Đếm vài bảng (User, Trip, Expense) so với production.
5. Ghi thời gian từ bước 1 đến bước 4 vào plan 25, rồi xóa database tạm.

## 6. Theo dõi 48 giờ (tiêu chí hoàn thành 9)

- Vercel → Logs: lọc mã 5xx; mỗi lỗi phải giải thích được (tìm dòng JSON `"event":"unexpected_server_error"`, có `route` khi biết).
- Sentry: không có lỗi mới chưa giải thích.
- Liveblocks → Webhooks: tỉ lệ lỗi các lần gửi mới về 0.
- Neon: không chạm giới hạn compute/storage của gói đang dùng.
- Ghi kết quả và thời điểm kết thúc vào plan 25. Chỉ khi đủ 9 tiêu chí §7 của plan 25, Orchestrator mới đánh dấu M9 hoàn thành.
