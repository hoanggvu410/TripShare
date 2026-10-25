# M9 — Hardening + Release plan

- Task family: M9 (sau FEAT-01; đóng băng tính năng)
- Status: **FROZEN 2026-10-22** — user chốt D1–D7 và Q1–Q4 (§3.0). Phần F2–F7 đã làm và merge trước đó (xem dưới; F5 ở plan 26, F6–F7 ở plan 27).
- **Tiến độ (cập nhật 2026-10-22, `main` = `origin/main` = `40c31bf`):**
  - Xong, đã merge: F2–F7 (xem plan 26, 27), O3 `.gitattributes`, C1 CI 5 job, B1 log 500 + `/api/health` + cảnh báo thiếu config, F1 trang lỗi + nhãn select, B6 phần build (`build` = `prisma generate && next build`, sửa lỗi Vercel không tìm thấy `@/generated/prisma/client`).
  - **Chưa merge:** B2 rate limit trên nhánh `agent/m9/b2-rate-limit` (`f290e80`, migration `20261022000000_rate_limit`). Unit 343/343; lần chạy integration/E2E cuối bị gián đoạn (một lần có tiến trình integration cũ chạy chồng lên DB test) → phải chạy lại sạch rồi mới merge. `tripshare_dev` chưa có bảng `RateLimitBucket` (cần user đồng ý migrate).
  - Webhook Liveblocks (xong 2026-10-23): trip không có trong DB (`TRIP_NOT_FOUND`) và room không phải `trip:<id>` (vd. quarantine) giờ trả 204 không sync, vì dev và production dùng chung project (Q4); lỗi khác vẫn trả non-2xx để Liveblocks thử lại. Test `liveblocks-webhook.test.ts` 4/4. User có thể bật webhook sau khi bản này lên production.
  - B7 xong 2026-10-23 (nhánh `agent/m9/b7-sample-plans`): `scripts/seed-sample-plans.mjs` + `scripts/sample-plans-data.mjs`, 10 plan tiếng Việt (Hà Nội, Đà Nẵng, Đà Lạt, Phú Quốc, Nha Trang, Sa Pa, Tokyo, Paris, Sydney, Bắc Kinh), tọa độ tra bằng Photon, tác giả "TripShare". Kiểm chứng: `sample-plans.integration.test.ts` 3/3; `test:integration` 8 file 110/110; `test:unit` 61 file 343/343; `typecheck`/`lint`/`format:check` exit 0. Chưa chạy trên Neon (user chạy, docs/10 §5).
  - B4 (2026-10-23, nhánh `agent/m9/b4-security-headers`): `next.config.js` thêm `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, CSP chỉ `frame-ancestors 'none'`, `Permissions-Policy`, tắt `X-Powered-By`. Không làm CSP script/style (chưa thử được với Leaflet/Liveblocks/Auth.js); HSTS để Vercel lo. `build` chưa chạy được trên máy (Windows chặn SWC) → kiểm qua CI.
  - 2026-10-24: B2 (PR #1) và B4 merge vào `main` sau khi CI xanh đủ 5 job; Neon đã có migration `20261022000000_rate_limit`. CI E2E được sửa: tắt dev server bằng SIGTERM (trước đó treo đến hết giờ), test timeout 120 s và expect 15 s trên CI, bỏ retry (các spec dùng tài khoản cố định nên retry không thể qua), integration job nhận `LIVEBLOCKS_SECRET_KEY`.
  - B3 (nhánh `agent/m9/b3-sentry`): `@sentry/nextjs` 11.6.0, chỉ bắt lỗi, lọc dữ liệu nhạy cảm trong `beforeSend`; xem docs/10 §11.
  - 2026-10-24/25: UI-02 (plan 28) merge vào `main` trước V1 theo quyết định user (`c6c00e0`); CI E2E ổn định lại: dev server được làm nóng mọi page/route trước suite (`src/test/e2e/warm-up.ts`), danh sách chi phí hiện ngay sau khi lưu, plan-flow chờ PATCH plan-mode tới 90 s (`3901bdc`). CI xanh.
  - B6 xong (2026-10-25): `prisma.config.ts` dùng `DATABASE_URL_UNPOOLED` (URL direct của Neon) cho Prisma CLI, rơi về `DATABASE_URL` khi không đặt; 10 route chờ Liveblocks khai `maxDuration = 300` (tối đa Hobby khi bật Fluid compute; đổi plan mode đo được 30–40 s). Docs/10 §4.
  - V1 lần 1 (2026-10-25, agent `verifier`, `docs/agents/tasks/m9-v1-verification.md`): FAIL vì 1 gate + 2 Major; không có lỗi auth/privacy/mất dữ liệu. Xử lý (user duyệt 2026-10-25):
    - **Ngoại lệ gate cố định (user duyệt):** `git diff --check` báo dòng trống cuối file `prisma/migrations/20261022000000_rate_limit/migration.sql`. Không sửa file vì migration đã chạy trên Neon (Prisma kiểm checksum). Khi kiểm cả dải commit, dùng `git diff --check <range> -- . ':!prisma/migrations/20261022000000_rate_limit/migration.sql'`.
    - M1 (popup đăng nhập không trả focus): popup ghi lại nút đã mở nó (`onOpenAutoFocus`) và trả focus sau khi đóng; mở thẳng `/login` thì focus về "Sign in" trên header. E2E `landing-flow` kiểm cả hai.
    - M2 (thiếu test 429 cho login và place-search): `authorize` của Credentials tách ra `src/modules/identity/server/credentials-authorize.ts` (không đổi hành vi); `src/test/integration/rate-limit-routes.integration.test.ts` kiểm giới hạn theo email (10), theo IP (30) và place-search (60/phút/người, có `Retry-After`). Bỏ lệnh giới hạn thì cả 3 test hỏng.
    - Minor 5: 4 form auth (verify, resend, forgot, reset) báo "Too many attempts" khi nhận 429.
    - Minor 1, 2 chuyển sang D1; Minor 3, 4, 6 để backlog sau M9.
  - **V1 PASS (2026-10-25, lần 2, `f058d4d`):** 0 Blocker, 0 Major. Gate: typecheck/lint/format 0; unit 65 file 414/414; client boundary 0 leak; exception 1/1; `git diff --check` dải `1a0d839..f058d4d` sạch trừ ngoại lệ đã duyệt; build OK; integration 10 file 118/118; E2E 12/12; kiểm focus bằng bàn phím ở 1440 và 390 px. CI xanh trên `f058d4d` (user xác nhận). Minor còn lại (không chặn): R1 chưa có unit test cho thông điệp `rate_limited` ở form đăng nhập; R2 `returnFocusTo` giữ phần tử đã gỡ tới lần mở sau (vô hại).
  - **D1 (2026-10-25):** README viết lại theo hiện trạng; `docs/release-runbook.md` mới (cấu hình một lần, migrate, deploy, smoke 10 bước, rollback, diễn tập khôi phục, theo dõi 48 h); docs/10 ghi địa chỉ chính thức `www`, Deployment Checks, mã trả của webhook; docs/13 và plan 28 sửa theo quyết định UI-02; `AGENTS.md` sửa số dòng ngoại lệ (`realtime-service.ts:191`).
  - Production đã chạy bản UI-02 tại `https://www.tripshare.tech` (`/api/health` 200, đủ security header; kiểm 2026-10-25). Webhook Liveblocks lỗi 100% do trỏ `tripshare.tech` (bị chuyển hướng 308); user sửa sang `www`. Chữ ký webhook sai trước đây trả 500, nay trả 401 (test `liveblocks-webhook.test.ts`).
  - Còn lại: R1 (user + Orchestrator, theo `docs/release-runbook.md`); (B5) tùy chọn. Phía user cho B6: đặt `DATABASE_URL_UNPOOLED` khi migrate Neon; xác nhận project Vercel bật Fluid compute.
  - Phía user: Vercel project `trip-share` (Hobby) đã tạo; build đầu lỗi Prisma client (đã sửa ở `40c31bf`). Còn: migrate Neon bằng URL direct, domain `tripshare.tech`, Resend, Google OAuth, Sentry, giới hạn CARTO key, GitHub secret `LIVEBLOCKS_SECRET_KEY`.
  - Rủi ro cần đo khi deploy: đổi plan-mode/thu ngắn ngày gọi ~8 API Liveblocks liên tiếp trong transaction 30 s; E2E `plan-flow.spec.ts:296` chập chờn đúng bước này (3 lần, pass khi chạy lại).
- Baseline: `main` @ `1a0d839` (đã push theo user).
- **Ngoại lệ bắt đầu sớm (user duyệt 2026-10-20):** M9-F2 (tile CARTO) và M9-F3 (avatar mức A) không phụ thuộc D1–D7 nên được làm trước khi plan freeze. Task Contracts: `docs/agents/tasks/m9-f2-f3-contracts.md`.
- **F2/F3/F4 DONE 2026-10-20** trên `agent/m9/f2-f3-tiles-avatars`, merge vào `main`. Contracts: `docs/agents/tasks/m9-f2-f3-contracts.md`, `docs/agents/tasks/m9-f2-f4-contracts.md`.
  - F2: tile CARTO raster `rastertiles/{light_all|dark_all}` với `NEXT_PUBLIC_CARTO_BASEMAPS_KEY` (rỗng → OSM như cũ); public plan dùng map Leaflet read-only thay iframe OSM; key chỉ nằm trong file env local của user, không có trong commit nào (kiểm bằng `git log -p main..HEAD | grep -c cb1_` = 0). User cần giới hạn key theo domain trong dashboard CARTO.
  - F3: 15 avatar Boring `beam` trong `public/avatars/`, chọn theo hash `userId` (tên ở trang public), cùng một người cùng avatar ở mọi chỗ.
  - F4: 15 cover Boring `marble` trong `public/trip-covers/`, `DestinationMark` chọn theo hash điểm đến, không còn chữ viết tắt.
  - Sai lệch phạm vi được Orchestrator duyệt: navbar và header nhận `id`/`seed` (amendment F3); sửa 1 test iframe ở `public-plan-detail.test.tsx`; hash chuyển sang `src/shared/ui/stable-hash.ts`.
  - Kiểm chứng: `typecheck`/`lint`/`format:check` exit 0; `test:unit` 53 file 285/285; client boundary 0 leak; exception 1 mỗi file; `build` OK; `git diff --check main..HEAD` sạch. `test:e2e` lần 1: 9/10, `plan-flow.spec.ts:213` timeout chờ PATCH plan-mode, test chạy 2,3 h (suite 21,1 h) do máy ngủ giữa chừng → môi trường; chạy lại: 10/10 (3,9 m).
  - Còn lại: aria-label của map Plan bị react-leaflet v5 bỏ qua (có sẵn từ trước, chưa sửa).
- Owner: Orchestrator. Thực hiện bởi `backend` / `frontend` agent theo Task Contract, `verifier` cuối đợt.
- Nhãn dùng trong tài liệu: **[Đã xác minh trong repo]** = đọc trực tiếp từ file ở baseline; **[Giả định]** = chưa kiểm chứng; **[Khuyến nghị]** = đề xuất của Orchestrator; **cần xác minh** = thông tin nhà cung cấp (giá, giới hạn free tier, tính năng) phải tra tài liệu chính thức trước khi chốt. Plan này không nêu con số giá hay giới hạn nào.

## 1. Mục tiêu và phạm vi

**Mục tiêu:** đưa TripShare v1 (Core + Community + FEAT-01) lên production cho 20–30 người dùng thật, với CI xanh trên GitHub, giám sát lỗi, cách rollback đã thử, và smoke test với dịch vụ thật (`docs/plans/12-implementation-plan.md` §14).

**Trong phạm vi:**

- hạ tầng production: hosting, PostgreSQL, domain, biến môi trường, secrets;
- CI chạy được trên GitHub (kể cả E2E realtime), artifact khi fail;
- giám sát lỗi và log; ghi log lỗi 500 bất ngờ;
- rate limit cho auth và place-search (G9 của plan 23);
- quy trình migrate, backup/khôi phục, rollback;
- smoke thật: Google OAuth, Resend, Liveblocks production, Photon, tile OSM;
- sửa lỗi và backlog hardening đã ghi (§2.8);
- cập nhật docs vận hành (README, docs/10, runbook).

**Ngoài phạm vi** (đóng băng tính năng, plan 23): tính năng mới; route optimization (M10); AI; Redis/queue/worker (`docs/10-deployment.md:415-428`); staging riêng (`docs/10-deployment.md:524-525`, trừ khi user đổi ở D4); admin UI; self-service xóa tài khoản; đổi ORM/framework.

## 2. Hiện trạng (khảo sát chỉ đọc, 2026-10-19)

### 2.1 Quyết định đã khóa từ trước

[Đã xác minh trong repo] `docs/10-deployment.md:492-535` đã khóa: hosting Vercel, DB Neon PostgreSQL, CI GitHub Actions (push + PR vào `main`), CD do Vercel tự deploy sau khi CI qua, môi trường development/test/production, **không staging**, giám sát Sentry + Vercel logs, email Resend với domain đã verify, không có background infrastructure. Rollback = Vercel rollback/promote (`:385-399`); backup = PITR của Neon theo plan đang dùng (`:403-411`). §3 trình bày lại phương án theo yêu cầu, nhưng khuyến nghị mặc định là giữ quyết định đã khóa trừ khi có lý do đổi.

### 2.2 Biến môi trường

[Đã xác minh trong repo]

| Biến | Bắt buộc? | Đọc ở | Ghi chú |
|---|---|---|---|
| `NODE_ENV` | mặc định `development` | `src/shared/env/schema.ts:6,16` | |
| `DATABASE_URL` | bắt buộc, `postgresql://` | `schema.ts:17`, `src/shared/db/index.ts:12`, `prisma.config.ts:12` | Một URL dùng cho cả app lẫn `prisma migrate`; chưa tách URL pooled/direct |
| `DATABASE_URL_TEST` | chỉ test | `src/shared/env/server.ts:24-25`, `prisma.config.ts:12` | |
| `AUTH_SECRET` | bắt buộc, ≥ 32 ký tự | `schema.ts:18` | |
| `TRIP_INVITE_SECRET` | bắt buộc, ≥ 32 ký tự | `schema.ts:19` | |
| `APP_URL` | bắt buộc, URL | `schema.ts:20` | Dùng trong link email và User-Agent Photon |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | tùy chọn, phải đi cặp | `schema.ts:21-22,28-34` | Không đặt thì không có nút Google |
| `RESEND_API_KEY` / `EMAIL_FROM` | tùy chọn theo schema, phải đi cặp | `schema.ts:23-24,36-42` | **Thực tế bắt buộc ở production:** thiếu thì `emailDelivery.send` ném "Email delivery is not configured." (`src/modules/identity/server/email-service.ts:52-58`), nghĩa là không đăng ký/khôi phục được |
| `AUTH_EMAIL_CAPTURE_FILE` | chỉ dev/test | `email-service.ts:52` (bỏ qua khi `production`) | `.env.example:19` |
| `LIVEBLOCKS_SECRET_KEY` | không có trong schema | `src/modules/collaboration/server/liveblocks.ts:10-17` | Thiếu → `503 REALTIME_UNAVAILABLE`, Plan không sửa được |
| `LIVEBLOCKS_WEBHOOK_SECRET` | không có trong schema | `src/app/api/v1/liveblocks/webhook/route.ts:10-16` | Thiếu → webhook `503`; mất cơ chế phục hồi trễ |
| `GEOCODING_BASE_URL` | tùy chọn | `schema.ts:45-59` | Rỗng = Photon public |

Nhận xét: hai biến Liveblocks không được validate khi khởi động nên cấu hình thiếu chỉ lộ ra khi người dùng mở Plan.

### 2.3 Scripts, test và config

[Đã xác minh trong repo]

- Node `24.20.0` (`.nvmrc`), engines `node 24.20.x`, `pnpm 12.6.0` (`package.json`, `README.md:7-18`). Next `16.3.6`, Prisma `7.10.0`, `next-auth 5.0.0-beta.32`, `argon2 0.45.1` (native), `resend 6.30.0`.
- `next.config.js:1-9`: chỉ `reactStrictMode` và `serverExternalPackages: ["yjs"]`; không có security headers.
- `playwright.config.ts:22,27`: `retries` 2 trên CI, `trace: "on-first-retry"`; `webServer` chạy `corepack pnpm dev` (dev server, không phải build), truyền DB/secret test qua env (`:29-42`) nhưng **không truyền `LIVEBLOCKS_SECRET_KEY`**. Local E2E kết nối realtime được vì `next dev` đọc `.env.local` (dùng Liveblocks project của development) [Giả định, suy ra từ việc E2E local thấy "Connected"].
- E2E phụ thuộc realtime: `plan-flow.spec.ts:175,178`, `community-flow.spec.ts:159,340,438` chờ "Connected".
- Unit 257, integration 99, E2E 10 (lần chạy cuối 2026-10-18, plan 24 "Đóng đợt O2").

### 2.4 CI

[Đã xác minh trong repo] `.github/workflows/ci.yml`: một job `quality`, Ubuntu, timeout 30 phút, service `postgres:17-alpine`, env test cố định trong file (`AUTH_SECRET`, `TRIP_INVITE_SECRET` giá trị CI). Các bước: checkout → setup Node theo `.nvmrc` → corepack pnpm 12.6.0 → `pnpm install --frozen-lockfile` → `db:generate` → format → lint → typecheck → unit → `prisma migrate deploy` → integration → build → cài Chromium → `pnpm test:e2e`.

Thiếu: secret Liveblocks cho E2E (nên `plan-flow` và `community-flow` gần như chắc chắn fail trên CI); upload trace/screenshot/report khi fail; `concurrency` hủy run cũ; cache pnpm store.

**Cần xác minh:** CI đã từng chạy trên GitHub chưa và kết quả. `https://api.github.com/repos/hoanggvu410/TripShare/actions/runs` trả `404` (repo private hoặc không truy cập công khai được); máy này không có `gh`. Handoff cũ ghi "remote CI has not run" (`docs/TRIPSHARE-CODEX-HANDOFF.md:1234`). Branch protection trên `main`: chưa rõ.

### 2.5 Dịch vụ ngoài

| Dịch vụ | Hiện trạng | Production đã có? |
|---|---|---|
| PostgreSQL | Local `localhost:5432`, DB `tripshare_dev` và `tripshare_test` [Đã xác minh: `prisma migrate status`, `scripts/check-test-db.mjs`] | Chưa thấy dấu vết [Giả định: chưa có] |
| Liveblocks | Có key dev trong `.env.local` [Giả định: E2E local "Connected"; file `.env*` không được đọc theo hook] | Chưa rõ; docs yêu cầu project riêng (`docs/10-deployment.md:269-279`) |
| Resend | Chưa dùng; dev/test dùng capture file (`README.md:86`) | Chưa; smoke thật đang pending (`README.md:104`) |
| Google OAuth | Code có (`src/auth.ts:49-55`), `trustHost: true` (`:62`) | Chưa; smoke callback thật pending (`README.md:104`) |
| Photon | Public `photon.komoot.io`, smoke 200 qua app trên dev (plan 24) | Dùng chung endpoint public; rủi ro throttle theo IP server (`docs/10-deployment.md:235-237`) |
| Tile OSM | `https://{s}.tile.openstreetmap.org` (`src/modules/planning/ui/place-map.tsx:160-161`) | Dùng chung server tile công cộng; cần đối chiếu Tile Usage Policy |
| Sentry | Không có package, không có code [Đã xác minh: không có `@sentry/*` trong `package.json`] | Chưa |
| Remote GitHub | `origin = git@github.com:hoanggvu410/TripShare.git`, `main` = `origin/main` = `1a0d839` | Có |
| Domain, hosting | Không có `vercel.json`, không có cấu hình host trong repo | Chưa |
| Backup | Không có script/job | Chưa |

### 2.6 Logging và lỗi

[Đã xác minh trong repo]

- `errorResponse` (`src/shared/http/route.ts:69-72`) trả `500 INTERNAL_ERROR` an toàn (`src/shared/http/errors.ts:60-68`) nhưng **không ghi log** lỗi gốc: lỗi bất ngờ ở route handler sẽ không xuất hiện trong log của host.
- Chỉ có một `console.error` trong code chạy thật (`src/modules/identity/server/auth-service.ts:86`, lỗi gửi email).
- Không có `src/app/error.tsx` / `global-error.tsx` cấp app (chỉ có cấp trip).
- Không có route health (`docs/10-deployment.md:325-343` để ở dạng "nếu cần").

### 2.7 Rate limit

[Đã xác minh trong repo] Chỉ có cooldown 60 s theo email khi phát hành token xác minh/reset (`src/modules/identity/domain/constants.ts:4`, `auth-service.ts:168-173`). Đăng nhập bằng mật khẩu (Argon2id, tốn CPU) và place-search không có giới hạn. `docs/TRIPSHARE-CODEX-HANDOFF.md:1189` ghi rate limit edge/provider là bắt buộc trước production và không thêm Redis chỉ để làm việc này.

### 2.8 Backlog đã ghi

[Đã xác minh trong repo]

1. Playwright CI `trace: "retain-on-failure"`, `screenshot: "only-on-failure"` (`docs/plans/21-ref-01-modular-monolith-plan.md:318-320`).
2. Khoảng hở ESLint: `import()` động, `src/auth.ts`, import tương đối (`docs/21:316`; `AGENTS.md` "Known exceptions"). Backlog "sau M9" theo `AGENTS.md`, không làm trong M9 trừ khi user muốn.
3. `.gitattributes`: repo không có file này, `core.autocrlf=input` trên máy này, blob CRLF gây `M` giả (`CLAUDE.md:7`).
4. Rate limit place-search (plan 23 G9) và auth (§2.7).
5. Smoke thật Google OAuth và Resend (`README.md:104`); benchmark Argon2id trên runtime production (`docs/plans/12-implementation-plan.md` §14).
6. Rủi ro Photon (`docs/10-deployment.md:235-237`).
7. A11y còn mở: label "Paid by" bọc `<select>` (`src/modules/expenses/ui/expense-dashboard.tsx:558-560`). Mục "đọc tên thành viên hai lần" có vẻ đã sửa (`src/app/trips/[tripId]/members/page.tsx:95` có `aria-hidden`), cần xác nhận lại.
8. README lỗi thời: còn ghi "M3 has not started" (`README.md:106`).
9. Runbook BANNED/DELETED yêu cầu chạy `banUser`/`softDeleteUser` "from a trusted one-off server-side operational context" (`docs/auth-account-lifecycle-runbook.md:10,15`) nhưng `scripts/` chưa có script nào cho việc này.
10. Dữ liệu smoke trên `tripshare_dev` (3 tài khoản `feat01-*@example.test`, plan 24) — việc của user.

## 3.0 Quyết định đã chốt (user 2026-10-22)

| # | Chốt | Ghi chú |
|---|---|---|
| D1 | **A. Vercel** | Deploy thử sớm để xác minh Node 24, pnpm 12, `argon2`, Prisma adapter |
| D2 | **A. Neon** + PITR + `pg_dump` thủ công trước mỗi migration; diễn tập khôi phục 1 lần | URL pooled cho app, URL direct cho migrate (B6) |
| D3 | **A. Domain riêng `tripshare.tech`** (user đã có, gói GitHub Student) | App ở `tripshare.tech` (hoặc `app.` — chốt khi cấu hình DNS); Resend gửi từ subdomain (ví dụ `mail.tripshare.tech`) đã verify SPF/DKIM; Google OAuth redirect `https://<domain>/api/auth/callback/google`; CARTO key giới hạn theo domain |
| D4 | **A. Chỉ production + local** | Preview không có biến production |
| D5 | **C. Migrate thủ công theo checklist §6** | expand → deploy → contract; rollback app bằng Vercel, DB sửa tiến |
| D6 | **A. Sentry** (`@sentry/nextjs`, dependency mới — user duyệt) | Cộng log 500 có cấu trúc + `/api/health` |
| D7 | **A. Bảng PostgreSQL** cho rate limit (migration mới); thêm firewall Vercel nếu gói có | |
| Q1 | **Seed khoảng 10 PublicPlan mẫu** lúc ra mắt | Qua projector an toàn; tác giả là tài khoản "TripShare"; có ảnh bìa từ catalog; chạy trên production chỉ khi user đồng ý |
| Q2 | **Làm `.gitattributes`** | Một commit riêng chỉ chuẩn hóa line ending, làm sớm khi không có nhánh dở |
| Q3 | **Không bật branch protection** | CI vẫn chạy trên push/PR; user tự chịu trách nhiệm không deploy khi CI đỏ (Vercel tự deploy mọi commit `main`) |
| Q4 | **Dùng chung một project Liveblocks** cho dev, CI và production | Rủi ro: dữ liệu room test và thật nằm chung project; room id theo trip id nên không đụng nhau. CI cần key này làm GitHub secret |

## 3. Phương án đã cân nhắc (giữ để tham khảo)

### D1 — Hosting app

| Phương án | Chi phí | Độ phức tạp | Rủi ro | Ghi chú |
|---|---|---|---|---|
| **A. Vercel** (đã khóa) | Free tier Hobby — giới hạn và điều khoản dùng (thương mại/phi thương mại) **cần xác minh**: https://vercel.com/docs/plans/hobby | Thấp: Next.js chạy native, route handler là serverless function | Function timeout/kích thước; native `argon2` trên runtime; hỗ trợ Node 24 và pnpm 12 qua `packageManager` **cần xác minh** (https://vercel.com/docs/functions/runtimes/node-js, https://vercel.com/docs/deployments/configure-a-build) | Instant rollback có sẵn (https://vercel.com/docs/instant-rollback — cần xác minh trên Hobby) |
| B. Netlify | Free tier **cần xác minh** | Trung bình: Next.js qua adapter của Netlify, cần kiểm tra Next 16.3.6 | Adapter có thể chậm theo phiên bản Next | Loại vì thêm một lớp adapter mà không có lợi ích rõ |
| C. Node server (Render / Fly.io / VPS) chạy `next start` | Free tier **cần xác minh**, nhiều nơi sleep khi rảnh | Trung bình–cao: tự quản lý process, HTTPS, deploy | Cold start/sleep; tự lo rollback | Loại cho v1 vì tốn công vận hành; giữ làm phương án dự phòng nếu Vercel không chạy được `argon2` |

**[Khuyến nghị] A. Vercel**, giữ quyết định đã khóa. Bước đầu tiên của M9 là một deploy thử để xác minh Node 24, pnpm 12, `argon2` và Prisma adapter chạy được.

### D2 — PostgreSQL production và backup

| Phương án | Chi phí | Độ phức tạp | Rủi ro |
|---|---|---|---|
| **A. Neon** (đã khóa) + PITR theo plan + `pg_dump` thủ công trước mỗi migration | Free tier, thời gian giữ lịch sử PITR, giới hạn compute/storage **cần xác minh**: https://neon.tech/pricing, https://neon.tech/docs/introduction/branch-restore | Thấp–trung bình | Free tier có thể ngủ (cold start); cần URL pooled cho app và URL direct cho migrate — cách cấu hình với Prisma 7 + `@prisma/adapter-pg` **cần xác minh** (https://neon.tech/docs/guides/prisma) |
| B. Supabase Postgres | Free tier **cần xác minh** | Trung bình | Dự án free có thể bị tạm dừng khi không hoạt động (cần xác minh); thêm nhiều tính năng không dùng |
| C. Tự host Postgres trên VPS | Phí VPS | Cao: tự backup, vá lỗi, bảo mật | Mất dữ liệu nếu backup sai |

Backup/khôi phục:

- (i) chỉ PITR của nhà cung cấp; (ii) PITR + `pg_dump` thủ công trước migration, lưu ở máy user (mã hóa ổ đĩa); (iii) GitHub Actions chạy `pg_dump` theo lịch và lưu artifact — loại vì dump chứa dữ liệu cá nhân nằm trong artifact GitHub.
- **[Khuyến nghị] A + (ii)**, và một lần **diễn tập khôi phục** (restore vào branch/DB tạm, chạy `migrate status` và đếm bảng) trước release.

### D3 — Domain, Google OAuth callback, domain gửi mail Resend

| Phương án | Chi phí | Rủi ro |
|---|---|---|
| **A. Mua domain riêng**, app ở apex hoặc `app.<domain>`, gửi mail từ subdomain (ví dụ `mail.<domain>`) | Phí domain **cần xác minh** theo registrar | Thấp; cần cấu hình DNS (SPF/DKIM theo Resend: https://resend.com/docs/dashboard/domains/introduction) |
| B. Chỉ dùng subdomain `*.vercel.app` | Không tốn phí domain | Google OAuth chấp nhận redirect URI HTTPS trên domain này [cần xác minh: https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation]; **Resend cần domain mình sở hữu để gửi tới người dùng thật** (sender thử nghiệm bị giới hạn — cần xác minh), nên không đủ cho đăng ký bằng email |
| C. Dùng domain đã có của user (nếu có) | 0 | Phụ thuộc DNS hiện có |

Google OAuth: redirect URI production `https://<domain>/api/auth/callback/google` (đường dẫn mặc định của Auth.js, cần xác minh với `next-auth 5.0.0-beta.32`); client OAuth production tách khỏi dev (`docs/10-deployment.md:259-265`); màn hình đồng ý ở chế độ "Testing" chỉ cho test users, publish app cho người ngoài với scope email/profile — yêu cầu verification **cần xác minh**: https://support.google.com/cloud/answer/13463073.

**[Khuyến nghị] A** (hoặc C nếu user đã có domain). Đây là điều kiện để đăng ký bằng email chạy được với người dùng thật.

### D4 — Môi trường

| Phương án | Rủi ro |
|---|---|
| **A. Chỉ production + local** (đã khóa) | Thay đổi được thử lần đầu ở production; giảm bằng CI đủ bước, deploy giờ ít người dùng, rollback nhanh |
| B. Thêm Vercel Preview cho PR, dùng Neon branch riêng | Tốn công cấu hình env theo môi trường; phải chắc Preview không có secret production (`docs/10-deployment.md:88-90`); lợi ích nhỏ với một người làm và đóng băng tính năng |
| C. Staging đầy đủ | Trái `docs/10-deployment.md:524-525`; gấp đôi cấu hình dịch vụ ngoài |

**[Khuyến nghị] A**; tắt Preview deployment hoặc để Preview không có biến môi trường production (cách cấu hình theo môi trường trên Vercel **cần xác minh**).

### D5 — Chạy migration khi deploy và rollback

| Phương án | Ưu | Nhược |
|---|---|---|
| A. `prisma migrate deploy` trong build command của Vercel | Tự động | Build Preview có thể migrate DB production nếu env dùng chung; build fail giữa chừng khó đoán; cần URL direct ở build |
| B. Job GitHub Actions chạy `migrate deploy` sau khi CI qua, rồi mới cho Vercel deploy | Tự động, có log | Cần secret DB production trong GitHub; phải chặn Vercel auto-deploy chạy trước migration (deploy hook / ignored build step — cần xác minh) |
| **C. Thủ công, theo checklist** | Đơn giản, user kiểm soát; hợp với tần suất migration rất thấp khi đóng băng tính năng | Có thể quên; giảm bằng checklist §6 và `migrate status` trong smoke |

Quy tắc chung cho mọi phương án: migration theo kiểu **expand → deploy code → contract**, không xóa/đổi cột trong cùng release với code mới; luôn `pg_dump` trước migration; rollback app = Vercel rollback/promote bản trước; rollback DB = **sửa tiến (forward fix)**, chỉ restore backup/PITR khi mất dữ liệu (`docs/10-deployment.md:385-399`).

**[Khuyến nghị] C** cho M9, kèm lệnh chạy từ máy user với `DATABASE_URL` production (URL direct), trước khi merge code dùng schema mới.

### D6 — Giám sát lỗi và log

| Phương án | Dependency mới? | Ghi chú |
|---|---|---|
| **A. Sentry** (`@sentry/nextjs`) + log của host | **Có** — thêm package, cấu hình `instrumentation.ts`, source maps | Đúng quyết định đã khóa (`docs/10-deployment.md:281-302`); free tier **cần xác minh**: https://sentry.io/pricing/; tương thích Next 16.3.6 **cần xác minh**: https://docs.sentry.io/platforms/javascript/guides/nextjs/ |
| B. Chỉ log của host + ghi log có cấu trúc cho lỗi 500 | Không | Không có cảnh báo chủ động; thời gian giữ log của Vercel Hobby **cần xác minh** |
| C. B + cảnh báo qua uptime check bên ngoài gọi `/api/health` | Không (dịch vụ ngoài) | Chỉ biết "app chết", không biết lỗi cụ thể |

Trong mọi phương án: bổ sung `console.error` có cấu trúc (không token/mật khẩu/email thô) cho nhánh 500 của `errorResponse`, `app/global-error.tsx`, và `GET /api/health`.

**[Khuyến nghị] A** (user phải duyệt thêm dependency theo `AGENTS.md`). Nếu không muốn thêm dependency: **B + C**.

### D7 — Rate limit khi không có Redis

| Phương án | Độ phức tạp | Rủi ro |
|---|---|---|
| **A. Bảng PostgreSQL** `RateLimitBucket(key, windowStart, count)`, upsert nguyên tử theo cửa sổ cố định, key = `route + userId` hoặc `route + IP` hoặc `route + email` | Trung bình: migration mới (lần đầu sau FEAT-01), service dùng chung, test | Thêm một lần ghi DB mỗi request được giới hạn; cần dọn dòng cũ (xóa theo `windowStart` trong chính request) |
| B. Bộ đếm trong bộ nhớ từng instance | Thấp | Gần như vô hiệu trên serverless (mỗi instance một bộ đếm) — loại |
| C. Rate limit/firewall ở edge của host (Vercel WAF) | Thấp nếu có sẵn | Có trên gói nào, quy tắc theo path/IP ra sao **cần xác minh**: https://vercel.com/docs/vercel-firewall; không giới hạn theo user đã đăng nhập |
| D. Redis có quản lý (Upstash…) | Thấp | Trái `docs/10-deployment.md:415-428` — loại |

Route cần giới hạn: `POST /api/auth/callback/credentials` (đăng nhập mật khẩu), `register`, `forgot-password`, `resend-verification`, `reset-password`, `verify-email`, `place-search`. Ngưỡng cụ thể (số request/phút) chốt ở Task Contract.

**[Khuyến nghị] A**, cộng C nếu xác minh là có trên gói đang dùng. Lấy IP client từ header của host cần xác minh cách đọc tin cậy trên Vercel.

### Câu hỏi phụ

- Q1. Explore lúc ra mắt: để trống, hay seed vài PublicPlan mẫu (phải qua projector an toàn — plan 12 §14)?
- Q2. Có làm `.gitattributes` (chuẩn hóa line ending) trong M9 không? Việc này đụng hàng loạt file (renormalize), nên làm thành một commit riêng hoặc bỏ.
- Q3. Có bật branch protection bắt buộc CI trên `main` không (việc user làm trên GitHub)?
- Q4. Liveblocks: tạo project production riêng và một project cho CI (khác dev)?

## 4. Danh sách việc, DAG, owner

Owner theo `AGENTS.md`. Mỗi task một Task Contract khi plan được freeze.

| ID | Việc | Role | File được sửa (dự kiến) | Không được sửa |
|---|---|---|---|---|
| M9-O1 | Plan này; sau khi user chốt §3 thì freeze + contracts | ORCH | `docs/plans/25-*`, `docs/agents/tasks/m9-*` | code |
| M9-O2 | User tạo tài khoản/dịch vụ theo D1–D7 (không do agent làm), ghi lại tên project/region (không ghi secret) | USER + ORCH | `docs/10-deployment.md` (sau khi có) | secret trong repo |
| M9-B1 | Log lỗi 500 có cấu trúc, `GET /api/health`, validate env Liveblocks lúc khởi động (cảnh báo rõ khi thiếu) | BACKEND | `src/shared/http/route.ts`, `src/app/api/health/route.ts`, `src/shared/env/**`, test | schema, auth logic |
| M9-B2 | Rate limit (D7): migration mới, service, gắn vào các route auth + place-search, test | BACKEND (schema owner) | `prisma/schema.prisma`, migration mới, `src/shared/**` hoặc module phù hợp, route handlers liên quan, test | migrations cũ, DTO khác |
| M9-B3 | Sentry (nếu D6 = A): dependency, instrumentation, lọc dữ liệu nhạy cảm | BACKEND (package/config owner) | `package.json`, lockfile, `instrumentation*.ts`, `next.config.js`, `.env.example` | business logic |
| M9-B4 | Security headers tối thiểu (`X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`/`X-Frame-Options`); CSP chỉ khi không vỡ Leaflet/Liveblocks | BACKEND (config owner) | `next.config.js` | |
| M9-B5 | Script vận hành cho runbook ban/delete (gọi `banUser`/`softDeleteUser`, yêu cầu xác nhận DB đích) — tùy chọn | BACKEND | `scripts/ops/*`, `docs/auth-account-lifecycle-runbook.md` | |
| M9-B6 | Kết nối DB production: URL pooled/direct theo D2 | BACKEND | `prisma.config.ts`, `src/shared/env/**`, `.env.example` | |
| M9-F1 | `app/global-error.tsx` / `error.tsx` cấp app; sửa label "Paid by" (`expense-dashboard.tsx:558`); xác nhận a11y "đọc tên hai lần" | FRONTEND | `src/app/error.tsx`, `src/app/global-error.tsx`, `src/modules/expenses/ui/expense-dashboard.tsx` + test | backend |
| M9-O3 | `.gitattributes` (Q2): `* text=auto eol=lf` + ngoại lệ binary, `git add --renormalize .` trong một commit riêng; cập nhật ghi chú autocrlf ở `CLAUDE.md` | ORCH (config owner) | `.gitattributes`, `CLAUDE.md`, file chỉ đổi line ending | nội dung code |
| M9-B7 | Seed ~10 PublicPlan mẫu (Q1): script idempotent `scripts/seed-sample-plans.mjs` tạo tài khoản tác giả "TripShare" (không đăng nhập được), Trip + Place + Yjs + publish qua đúng projector; điểm đến đa dạng, tọa độ thật, `coverKey` từ catalog; từ chối chạy nếu không có cờ xác nhận DB đích | BACKEND | `scripts/seed-sample-plans.mjs`, test của script, `docs/10-deployment.md` | schema, service public |
| M9-F2 | Đổi tile bản đồ OSM → CARTO raster (`light_all` / `dark_all` theo theme), attribution "© OpenStreetMap contributors © CARTO"; bỏ filter đảo màu dark | FRONTEND | `src/modules/planning/ui/place-map.tsx`, map ở public detail nếu có + test | backend |
| M9-F3 | **Ngoại lệ tính năng (user duyệt 2026-10-20), mức A:** 15 SVG Boring Avatars (style `beam`, palette TripShare) sinh sẵn trong `public/avatars/`; `Avatar` chọn ảnh cố định theo hash của `seed` (userId nếu nơi gọi có, nếu không thì tên); giữ chữ cái tắt khi ảnh lỗi. **Không** có bộ chọn, **không** đổi schema/API | FRONTEND | `public/avatars/**`, `src/shared/ui/avatar.tsx` + test, các nơi gọi `Avatar` để truyền `seed` | schema, API, DTO |
| M9-C1 | CI (§5): secret Liveblocks (dùng chung project, Q4), artifact khi fail, `trace: retain-on-failure`, `screenshot: only-on-failure`, concurrency, cache | ORCH (CI owner) | `.github/workflows/ci.yml`, `playwright.config.ts` | app code |
| M9-D1 | Docs vận hành: README (trạng thái), docs/10 (stack thực tế, biến env, Photon/OSM), runbook release | ORCH | `README.md`, `docs/10-deployment.md`, `docs/release-runbook.md` (mới) | |
| M9-V1 | Verifier độc lập trên diff tích hợp | VERIFIER | — | mọi file |
| M9-R1 | Release: secrets, migrate, deploy, smoke §6, theo dõi 48 h | USER + ORCH | `docs/plans/25-*` (kết quả) | |

DAG:

```text
M9-O1 (freeze) ──► M9-O2 (user tạo dịch vụ)
   │                     │
   ├─► M9-C1 (CI) ◄──────┤ (cần secret Liveblocks CI)
   ├─► M9-B1 ─┐          │
   ├─► M9-B2 ─┤ (schema owner, tuần tự với B6 nếu cả hai đụng env)
   ├─► M9-B6 ─┤ ◄────────┘ (cần URL Neon)
   ├─► M9-B3 ─┤ (nếu D6 = A; package owner)
   ├─► M9-B4 ─┤ (config owner; tuần tự với B3 vì cùng next.config.js)
   ├─► M9-F1 ─┤
   └─► M9-B5 ─┘ (tùy chọn)
               └─► M9-V1 ─► M9-D1 ─► M9-R1
```

Thứ tự làm (cập nhật 2026-10-22; F2/F3 xong): **O3 → C1 → B1 → F1 → B2 → B6 → B4 → B3 → B7 → (B5) → V1 → D1 → R1**. O3 trước vì đụng nhiều file, làm khi không có nhánh dở. C1 trước để mọi task sau đều có CI làm lưới an toàn. `src/shared/env/**` thuộc B1 rồi B6 (tuần tự); `next.config.js` thuộc B4 rồi B3 (tuần tự).

## 5. CI

[Khuyến nghị] Giữ một workflow, tách thành job để đọc lỗi nhanh và để branch protection chọn được:

| Job | Bước | Chặn merge? |
|---|---|---|
| `static` | checkout, setup Node `.nvmrc`, corepack pnpm 12.6.0, `pnpm install --frozen-lockfile` (cache store), `db:generate`, `format:check`, `lint`, `typecheck`, `node scripts/check-client-boundary.mjs`, đếm exception `import()` | Có |
| `unit` | install, `db:generate`, `test:unit` | Có |
| `integration` | service `postgres:17-alpine`, `migrate deploy` (NODE_ENV=test), `test:integration` | Có |
| `build` | `pnpm build` | Có |
| `e2e` | service Postgres, migrate, cài Chromium, `test:e2e` với secret `LIVEBLOCKS_SECRET_KEY` của project CI; upload `playwright-report/` và `test-results/` khi fail (`trace: retain-on-failure`, `screenshot: only-on-failure`) | Có |
| `provider-liveblocks` | `test:provider:liveblocks` | Không (chạy tay `workflow_dispatch`; gọi API thật) |

Thêm `concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }`. Không đưa secret production vào CI. Secret CI chỉ dùng cho project Liveblocks CI.

## 6. Checklist release

**Trước deploy**

1. Dịch vụ production đã tạo theo D1–D4; secret đặt trên host (không vào repo): `DATABASE_URL`, (URL direct nếu tách), `AUTH_SECRET` mới, `TRIP_INVITE_SECRET` mới, `APP_URL=https://<domain>`, `AUTH_GOOGLE_ID/SECRET` production, `RESEND_API_KEY`, `EMAIL_FROM` thuộc domain đã verify, `LIVEBLOCKS_SECRET_KEY` + `LIVEBLOCKS_WEBHOOK_SECRET` production, (Sentry DSN nếu D6 = A). Không đặt `AUTH_EMAIL_CAPTURE_FILE`.
2. Google OAuth: redirect URI production; Resend: domain verified; Liveblocks: webhook trỏ `https://<domain>/api/v1/liveblocks/webhook`.
3. CI xanh trên commit sẽ release.
4. `pg_dump` (khi DB đã có dữ liệu) → `prisma migrate status` → `prisma migrate deploy` với DB production → `migrate status` = "Database schema is up to date!".

**Deploy**: deploy commit đã qua CI; ghi lại deployment ID để rollback.

**Smoke sau deploy** (người dùng thật, ghi kết quả vào plan):

1. `GET /api/health` → `200 {"status":"ok"}`.
2. Đăng ký bằng email thật → nhận mail Resend → xác minh → đăng nhập.
3. Đăng nhập Google thật (tài khoản thứ hai) → vào được.
4. Tạo trip → mời tài khoản kia bằng link → tham gia.
5. Realtime: hai tab/hai tài khoản cùng sửa Plan, thấy nhau "Connected", thay đổi đồng bộ; đổi `planMode` sang VIEW → bên member mất quyền sửa.
6. Place search "Cầu Rồng" → chọn → lưu; bản đồ hiện tile.
7. Expense chia đều → tick bởi người trả → Paid → Undo.
8. Publish → mở Explore ở cửa sổ ẩn danh (chưa đăng nhập) → xem chi tiết → đăng nhập tài khoản khác → clone → trip mới độc lập.
9. Gây một lỗi có chủ đích ở môi trường an toàn (nếu D6 = A, theo hướng dẫn kiểm tra của Sentry) → thấy sự kiện; kiểm tra log 500 không chứa token/mật khẩu.
10. Thử rate limit: vượt ngưỡng đăng nhập sai → nhận `429`.

**Rollback**

- App lỗi, schema không đổi: rollback/promote deployment trước trên host.
- App lỗi sau migration expand: rollback app (schema mới vẫn tương thích ngược theo quy tắc D5).
- Mất/hỏng dữ liệu: dừng ghi (rollback hoặc tạm tắt), khôi phục từ PITR/branch hoặc `pg_dump` vào DB mới, đổi `DATABASE_URL`, kiểm tra `migrate status`, rồi mở lại.

## 7. Tiêu chí hoàn thành M9

1. CI trên GitHub xanh trên commit release, gồm cả job `e2e` (10/10 hoặc số test mới), có link run.
2. Production deploy chạy commit đó; `GET /api/health` = 200.
3. 10 bước smoke §6 đạt, mỗi bước có kết quả ghi trong plan (ngày, người làm, ghi chú).
4. `prisma migrate status` trên production = up to date; đã diễn tập khôi phục ít nhất một lần, ghi thời gian khôi phục.
5. Lỗi 500 xuất hiện được trong log (và Sentry nếu chọn) mà không chứa secret/token.
6. Rate limit trả `429` đúng ngưỡng cho đăng nhập và place-search (integration test + smoke).
7. Không còn lỗi đã biết về privacy/auth/mất dữ liệu (verifier M9-V1 PASS, 0 Critical/Major).
8. README, docs/10 và runbook release phản ánh hệ thống thật.
9. 48 giờ sau release không có lỗi 5xx không giải thích được.

## 8. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| `argon2` (native) hoặc Node 24/pnpm 12 không chạy trên host | Deploy thử đầu M9 (D1); dự phòng D1-C |
| CI E2E fail vì thiếu Liveblocks | Project Liveblocks riêng cho CI (Q4), secret CI |
| Free tier DB ngủ/giới hạn kết nối với serverless | URL pooled cho app (B6); xác minh giới hạn trước |
| Email đăng ký không tới (domain chưa verify, vào spam) | D3-A, SPF/DKIM, smoke bước 2 với vài nhà cung cấp mail |
| Google OAuth chỉ cho test users | Kiểm tra trạng thái publish của OAuth consent trước release |
| Photon public throttle IP server | Rate limit (B2), dự phòng `GEOCODING_BASE_URL` (`docs/10-deployment.md:237`) |
| Tile OSM vi phạm Tile Usage Policy | Đối chiếu https://operations.osmfoundation.org/policies/tiles/ (cần xác minh), thêm attribution đúng (đã có), **2026-10-20: máy dev và trình duyệt của user không kết nối được `tile.openstreetmap.org`**; CARTO `basemaps.cartocdn.com` trả 200 → M9-F2. Điều khoản free/thương mại của CARTO cần xác minh: https://carto.com/basemaps |
| Migration chạy nhầm DB | Checklist §6, `migrate status` in ra tên DB trước khi deploy |
| Log/Sentry rò dữ liệu cá nhân | Lọc trường nhạy cảm; test log; không log body request |
| Lỗi 500 âm thầm | B1 log có cấu trúc |
| Thêm dependency (Sentry) làm vỡ build | Task riêng B3, gates full + build trên CI |

## 9. Ước lượng (1–2 giờ/ngày)

| Việc | Giờ ước lượng |
|---|---|
| O2 user tạo dịch vụ, domain, DNS (phụ thuộc thời gian DNS/verify) | 3–5 |
| C1 CI | 2–3 |
| B1 log 500, health, env check | 2–3 |
| F1 error pages + a11y | 1–2 |
| F2 đổi tile CARTO | 1 |
| F3 avatar mức A (15 SVG, hash, không bộ chọn) | 1–1,5 |
| B2 rate limit (migration + service + test) | 4–6 |
| B6 DB URL pooled/direct + deploy thử | 2–3 |
| B4 security headers | 1–2 |
| B3 Sentry (nếu chọn) | 2–3 |
| B5 script runbook (tùy chọn) | 1–2 |
| V1 verifier + sửa | 2–4 |
| D1 docs | 1–2 |
| R1 release + smoke + diễn tập khôi phục | 3–4 |
| **Tổng** | **~24–39 giờ ≈ 2,5–5 tuần** ở nhịp 1–2 giờ/ngày |

Mốc giữa: sau C1 + B1 + F1 (~1 tuần) có thể làm deploy thử lên production không công khai để xác minh D1/D2 sớm.
