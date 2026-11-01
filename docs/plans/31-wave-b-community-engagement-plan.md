# Đợt B — Like, lượt xem, bình luận và số đếm cho plan công khai

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Mục tiêu: plan công khai có like, lượt xem, bình luận; số clone và số bình luận hiển thị; sắp xếp theo like.
- Dữ liệu: bảng mới `PublicPlanLike`, `PublicPlanView`, `PublicPlanComment`, `PublicPlanCommentReport`; cột `PublicPlan.likeCount/viewCount`; migration `20261103000000_public_plan_engagement`; chỉ mục `(status, likeCount desc, id desc)`.
- API: `PUT/DELETE …/like`, `POST …/views`, bình luận GET/POST/DELETE/report; cursor v2 cho `sort=likes`; `COMMENT_MAX_LENGTH=1000`, `COMMENT_REPORT_HIDE_THRESHOLD=3`; rate limit bình luận 10/giờ, like 60/phút, báo cáo 20/ngày, view 120/giờ.
- Quyết định đã khóa: giữ like của tài khoản đã xóa; **chờ user chốt B-D3 (nút Báo cáo)**.
- Trạng thái: READY, chưa có Task Contract. Chạy sau khi Đợt A đóng. Thứ tự: O1 (schema, domain, rate limit, cursor) → B1 ∥ B2 → F1 ∥ F2 → V1 → O2.

- Task family: WB (Đợt B sau góp ý người dùng thử, 2026-10-28). Chạy sau khi Đợt A đóng (WA-F2 xong, F1/F2 lên production).
- Status: **READY 2026-11-01** — chờ user duyệt B-D3 (nút Báo cáo, §2). Các quyết định còn lại đã khóa hoặc là khuyến nghị user không phản đối. Chưa có Task Contract.
- Owner: Orchestrator; `backend` / `frontend` agent theo Task Contract; `verifier` cuối đợt.
- Nhãn: **[Đã xác minh trong repo]** (đọc từ `main` @ `78cf780`), **[Khuyến nghị]**, **cần xác minh** — như plan 29/30.
- Ước lượng: O1 1 ngày; B1 ∥ B2 (backend) 2–3 ngày; F1 ∥ F2 (frontend) 2–3 ngày; V1 + O2 1 ngày. Khoảng **1,5 tuần**.
- Đổi quyết định cũ: `docs/02-erd-final.md` quyết định 11 và `docs/01` ghi "likes, public comments … không thuộc v1". Đợt B mở lại phạm vi này theo yêu cầu user (2026-10-28); O2 sửa các docs đó.

## 1. Mục tiêu và phạm vi

**Mục tiêu:** plan công khai có tương tác: người dùng thích, thấy plan được xem và clone bao nhiêu lần, và bình luận. Đây là điểm khác biệt "cộng đồng" của Explore.

**Trong phạm vi:**

1. **Like:** người dùng ACTIVE đã đăng nhập like / bỏ like một plan công khai; mọi người thấy số like.
2. **Lượt xem:** đếm khi mở trang chi tiết plan công khai; mỗi người xem tối đa 1 lượt mỗi ngày (UTC) cho mỗi plan; không đếm tác giả; bỏ qua bot.
3. **Số lần clone:** lấy từ dữ liệu có sẵn (Trip có `sourcePublicPlanId`).
4. **Bình luận:** người dùng ACTIVE viết bình luận 1–1000 ký tự dưới plan; người viết xóa bình luận của mình; **tác giả plan** xóa được mọi bình luận trên plan của mình; người dùng **báo cáo** bình luận (xem B-D3); không sửa, không trả lời lồng nhau.
5. **Explore:** thẻ plan hiện số like, lượt xem, bình luận, clone; thêm sắp xếp "Most liked" (mặc định vẫn "Newest").

**Ngoài phạm vi:** sửa bình luận; reply lồng nhau; like bình luận; thông báo (notification); cập nhật số đếm theo thời gian thực (số đếm cập nhật khi tải lại hoặc sau thao tác của chính mình); lọc từ ngữ tự động; giao diện admin; phân tích lượt xem theo thời gian.

## 2. Quyết định

| # | Quyết định | Trạng thái |
|---|---|---|
| B-D1 | Chỉ người dùng `ACTIVE` đã đăng nhập like, bình luận, báo cáo; khách chỉ xem số đếm và đọc bình luận (giống luật clone) | Khuyến nghị — user không phản đối |
| B-D2 | Lượt xem: 1 lượt / người / plan / **ngày UTC**. Người đăng nhập tính theo `userId`; khách theo băm `sha256(IP + User-Agent)` (không lưu IP thô). Không đếm tác giả của plan. Bỏ qua User-Agent của bot/crawler | Khuyến nghị — user không phản đối |
| **B-D3** | **Nút "Báo cáo" (Report) trên mỗi bình luận** — *chức năng mới, hiện chưa có trong app*. Mục đích: người đọc đánh dấu một bình luận là spam hoặc xúc phạm. Hiệu lực: (a) mỗi người báo cáo mỗi bình luận 1 lần; (b) khi có **từ 3 người khác nhau** báo cáo, bình luận **tự ẩn** khỏi trang (không xóa khỏi DB); (c) các báo cáo lưu lại để owner xem trong DB (không có giao diện admin). Tác giả plan luôn xóa được bình luận trên plan của mình, không cần báo cáo. Phương án thay thế: **bỏ nút Báo cáo**, chỉ cho phép người viết và tác giả plan xóa bình luận (tiết kiệm ~1 ngày, bớt 1 bảng; nhược điểm: bình luận xấu trên plan của người dùng đã bỏ rơi chỉ xử lý được bằng tay trong DB). Ngưỡng 3 là hằng số `COMMENT_REPORT_HIDE_THRESHOLD` (với ~20–30 người dùng có thể đặt 2) | **Chờ user** — mặc định giữ nút Báo cáo, ngưỡng 3 |
| B-D4 | Plan bị gỡ công khai (`UNPUBLISHED`) rồi đăng lại: like, lượt xem, bình luận **giữ nguyên** (cùng bản ghi `PublicPlan`); khi gỡ thì ẩn cùng plan | Khuyến nghị |
| **B-D5** | **Tài khoản bị xóa (`DELETED`): giữ like trong số đếm** (user chọn giữ; cũng là phương án đơn giản hơn: hàng `User` không bị xóa thật, FK `Restrict`, nên không cần dọn gì). Bình luận của tài khoản đã xóa vẫn hiện, tên tác giả hiển thị **"Deleted user"**. Tài khoản bị cấm (`BANNED`): bình luận bị **ẩn** khi đọc (lọc theo trạng thái tác giả), like giữ nguyên. Cả xóa lẫn cấm đều đã tự gỡ các plan công khai **của chính họ** (`softDeleteUser`/`banUser`), nên like/lượt xem/bình luận trên plan của họ ẩn theo plan | **Đã chốt** (user, 2026-11-01) |
| B-D6 | Giới hạn: bình luận 10/giờ/người; like và bỏ like 60/phút/người; báo cáo 20/ngày/người; ghi lượt xem 120/giờ/người (khách: theo IP). Dùng bảng `RateLimitBucket` có sẵn, không cần migration riêng | Khuyến nghị |
| B-D7 | Explore thêm `sort=likes` ("Most liked"), mặc định `newest`. Sắp xếp theo like dùng cột đếm + index. Khi like đổi giữa hai trang, một plan có thể lặp hoặc lệch một chỗ (chấp nhận, ghi trong docs) | Khuyến nghị |
| B-D8 | **Chỉ lưu hai bộ đếm trên `PublicPlan`: `likeCount` và `viewCount`.** `commentCount` (chỉ tính bình luận hiện đang hiển thị) và `cloneCount` được **tính khi đọc** bằng một truy vấn gom nhóm cho cả trang (tối đa 20 plan). Lý do: bình luận có thể bị xóa, ẩn, hoặc tác giả bị cấm — tính khi đọc không bao giờ lệch; like cần cột đếm vì dùng để sắp xếp; lượt xem không thể tính lại | Khuyến nghị |
| B-D9 | Nội dung bình luận hiển thị dưới dạng **văn bản thuần** (giữ xuống dòng, không Markdown, không tự động biến link, React tự escape). Dưới ô nhập có dòng nhắc "Comments are public. Don't share personal information." | Khuyến nghị |

## 3. Hiện trạng liên quan

[Đã xác minh trong repo]:

- `PublicPlan` (`prisma/schema.prisma:235-257`): `status` PUBLISHED/UNPUBLISHED, quan hệ `derivedTrips` (Trip có `sourcePublicPlanId`), index `(status, publishedAt desc, id desc)`. **Chưa có** like, view, comment.
- **`Trip` không có index trên `sourcePublicPlanId`** → truy vấn `cloneCount` gom nhóm cần thêm index (trong migration của O1).
- `listPublicPlans` (`src/modules/community/server/public-plan-service.ts:322`): SQL thô, lọc `q`/`destination`/`durationDays`, cursor `(publishedAt, id)` mã hóa ở `domain/cursor.ts` (phiên bản `v: 1`). `getPublicPlan` cho trang chi tiết. Routes: `GET /api/v1/public-plans`, `GET /api/v1/public-plans/:id`, `POST …/clone`. Trang `/plans/[publicPlanId]` là server component có `loading`, `error`, `not-found`.
- Vòng đời tài khoản: `softDeleteUser` đổi email thành tombstone, đặt `status = DELETED`, **gỡ plan công khai của user**, **không xóa** hàng `User` (giữ `name`); `banUser` đặt `BANNED` và cũng gỡ plan công khai (`src/modules/identity/server/auth-service.ts:380-425`).
- Mẫu để bám theo: `Comment` của Place (`prisma/schema.prisma:143`, `planning/server/comment-service.ts`): `content`, `userId` với `onDelete: Restrict`, index `(placeId, createdAt, id)`.
- Hạ tầng sẵn có: `consumeRateLimit` / `enforceRateLimits` / `clientIp` (`src/shared/http/rate-limit.ts`), `assertSameOrigin`, `requireApiUser`, `errorResponse`, envelope lỗi `{ error: { code, message } }`.
- Ranh giới module: tất cả đặt trong `community` (hạng cao nhất, được phụ thuộc `identity`, `trips`); UI chỉ import theo đường dẫn, không barrel client.

## 4. Thiết kế

### 4.1 Schema và migration (O1, một migration cộng thêm)

Tên: `prisma/migrations/20261103000000_public_plan_engagement/migration.sql`.

```prisma
model PublicPlanLike {
  publicPlanId String
  userId       String
  createdAt    DateTime @default(now()) @db.Timestamptz(3)
  publicPlan   PublicPlan @relation(fields: [publicPlanId], references: [id], onDelete: Cascade)
  user         User       @relation(fields: [userId], references: [id], onDelete: Restrict)

  @@id([publicPlanId, userId])
  @@index([userId])
}

model PublicPlanView {              // chỉ để chống đếm trùng
  publicPlanId String
  viewerKey    String   @db.VarChar(64)   // sha256 hex rút gọn, không phải ID thô
  day          DateTime @db.Date          // ngày UTC
  publicPlan   PublicPlan @relation(fields: [publicPlanId], references: [id], onDelete: Cascade)

  @@id([publicPlanId, viewerKey, day])
  @@index([day])                          // dọn dữ liệu cũ
}

model PublicPlanComment {
  id           String    @id @default(cuid())
  publicPlanId String
  authorId     String
  content      String    @db.Text         // CHECK 1–1000 ký tự (viết tay trong migration)
  hiddenAt     DateTime? @db.Timestamptz(3)   // tự ẩn do báo cáo
  deletedAt    DateTime? @db.Timestamptz(3)   // xóa mềm
  createdAt    DateTime  @default(now()) @db.Timestamptz(3)
  publicPlan   PublicPlan @relation(fields: [publicPlanId], references: [id], onDelete: Cascade)
  author       User       @relation("PublicPlanCommentAuthor", fields: [authorId], references: [id], onDelete: Restrict)
  reports      PublicPlanCommentReport[]

  @@index([publicPlanId, createdAt(sort: Desc), id(sort: Desc)])
  @@index([authorId])
}

model PublicPlanCommentReport {       // chỉ tạo nếu B-D3 giữ nút Báo cáo
  commentId  String
  reporterId String
  createdAt  DateTime @default(now()) @db.Timestamptz(3)
  comment    PublicPlanComment @relation(fields: [commentId], references: [id], onDelete: Cascade)
  reporter   User              @relation("PublicPlanCommentReporter", fields: [reporterId], references: [id], onDelete: Restrict)

  @@id([commentId, reporterId])
}
```

- `PublicPlan` thêm `likeCount Int @default(0)`, `viewCount Int @default(0)` (CHECK `>= 0`), index `(status, likeCount desc, id desc)`; các quan hệ ngược `likes`, `comments`.
- `Trip` thêm `@@index([sourcePublicPlanId])`.
- `User` thêm các quan hệ ngược (`publicPlanLikes`, `publicPlanComments`, `publicPlanCommentReports`).
- Migration chỉ **thêm** bảng/cột/index: `ADD COLUMN … NOT NULL DEFAULT 0` là thay đổi chỉ-metadata trên PostgreSQL ≥ 11, không viết lại bảng. Bản cũ của code không đọc các cột mới nên **deploy migration trước, code sau** là an toàn, và rollback code không cần rollback migration.
- Kiểm bằng cách chạy `migrate deploy` trên DB trống và trên DB đang ở schema trước đó (như FEAT-01 B2), rồi `migrate diff` không lệch; cho phép dùng `clock_timestamp()`/CHECK viết tay như các migration trước.

### 4.2 Domain (O1, đóng băng; `src/modules/community/domain/engagement.ts`)

- Hằng số: `COMMENT_MAX_LENGTH = 1000`, `COMMENT_REPORT_HIDE_THRESHOLD = 3`, `COMMENT_PAGE_SIZE = 20` (tối đa 50), `BOT_USER_AGENT` regex.
- Schema: `createPublicPlanCommentSchema` (`content` trim, 1–1000, strict); `publicPlanCommentListQuerySchema` (`cursor?`, `limit`); `publicPlanListQuerySchema` thêm `sort: "newest" | "likes"` (mặc định `newest`) — đây là contract dùng chung, **O1 sửa**, B1/F2 chỉ dùng.
- Cursor: phiên bản `v: 2` cho `sort=likes` mang `{ sort, likeCount, id }`; `v: 1` giữ nguyên cho `newest`; cursor khác `sort` với truy vấn → `400 INVALID_CURSOR`. Cursor bình luận: `(createdAt, id)` giảm dần.
- DTO:

```ts
interface PublicPlanEngagementDto { likeCount: number; viewCount: number; commentCount: number; cloneCount: number }
// PublicPlanListItemDto và PublicPlanDetailDto thêm: engagement: PublicPlanEngagementDto
// PublicPlanDetailDto thêm: likedByMe: boolean | null   // null khi chưa đăng nhập
interface PublicCommentDto {
  id: string; content: string; createdAt: string;
  author: { name: string; deleted: boolean; avatarSeed: string };  // seed = băm một chiều của userId
  isMine: boolean; canDelete: boolean; reportedByMe: boolean;      // 3 cờ tính theo người xem
}
interface PublicCommentListDto { items: PublicCommentDto[]; nextCursor: string | null }
```

- Tên hiển thị: tác giả `DELETED` → `"Deleted user"`, `deleted: true`; `name` null → `"Traveler"`.

### 4.3 Server (B1, B2) — `src/modules/community/server/`

**B1 — like, lượt xem, số đếm, sắp xếp** (`public-plan-engagement-service.ts`, sửa `public-plan-service.ts`):

- **Like** — một câu SQL nguyên tử, không race: chèn `PublicPlanLike … ON CONFLICT DO NOTHING RETURNING 1` rồi `UPDATE "PublicPlan" SET "likeCount" = "likeCount" + (số hàng đã chèn) … RETURNING "likeCount"`; bỏ like tương tự với `DELETE … RETURNING`. Plan phải `PUBLISHED` (nếu không → `404 PUBLIC_PLAN_NOT_FOUND`). Idempotent: like lần hai trả cùng số đếm.
- **Lượt xem** — `POST /views`: bỏ qua nếu người xem là tác giả, hoặc User-Agent là bot; tính `viewerKey` (người đăng nhập: `u:`+userId; khách: `g:`+IP+User-Agent; băm sha256 hex 32 ký tự); chèn `PublicPlanView ON CONFLICT DO NOTHING RETURNING 1` rồi tăng `viewCount` một câu SQL; luôn trả `204` dù có tính hay không (không để dò). Dọn dữ liệu: với xác suất 1%, xóa hàng `day < hôm nay − 1`.
- **Số đếm khi đọc:** `commentCount` = bình luận `deletedAt IS NULL AND hiddenAt IS NULL` có tác giả `status <> 'BANNED'`, gom nhóm theo `publicPlanId = ANY(...)`; `cloneCount` = `count(Trip) WHERE sourcePublicPlanId = ANY(...)`; hai truy vấn chạy song song với truy vấn danh sách. `likedByMe` bằng `EXISTS` khi có người dùng.
- **Sắp xếp:** `ORDER BY likeCount DESC, id DESC` với cursor `v: 2`; `newest` giữ nguyên hành vi hiện tại.

**B2 — bình luận** (`public-plan-comment-service.ts`):

- `listComments` (công khai, khách được đọc): lọc `deletedAt IS NULL AND hiddenAt IS NULL AND author.status <> 'BANNED'`; phân trang theo cursor; gắn `isMine`, `canDelete` (là tác giả bình luận **hoặc** tác giả plan), `reportedByMe`.
- `createComment`: người dùng ACTIVE (`AUTH_REQUIRED` / `ACCOUNT_DISABLED` như clone); plan `PUBLISHED`; chèn và trả DTO.
- `deleteComment`: tác giả bình luận hoặc tác giả plan; xóa mềm `deletedAt = now()`; lặp lại → 204; người khác → `403 FORBIDDEN`; bình luận không thuộc plan → `404 COMMENT_NOT_FOUND`.
- `reportComment` (nếu giữ B-D3): người dùng ACTIVE, bình luận đang hiển thị; chèn báo cáo `ON CONFLICT DO NOTHING`; báo cáo bình luận của chính mình → 204 không làm gì; trong cùng transaction, nếu số người báo cáo khác nhau `>= COMMENT_REPORT_HIDE_THRESHOLD` thì đặt `hiddenAt = now()` (`WHERE hiddenAt IS NULL`). Khôi phục bình luận bị ẩn nhầm là việc thủ công trong DB (ghi vào runbook).

### 4.4 Routes (B1, B2)

| Route | Việc | Lỗi |
|---|---|---|
| `PUT` / `DELETE /api/v1/public-plans/:id/like` | like / bỏ like, trả `{ liked, likeCount }` | 401, 403 (`ACCOUNT_DISABLED`, `INVALID_ORIGIN`), 404, 429 |
| `POST /api/v1/public-plans/:id/views` | ghi lượt xem, `204` | 429 |
| `GET /api/v1/public-plans/:id/comments?cursor=&limit=` | danh sách bình luận | 400 (`INVALID_CURSOR`), 404 |
| `POST /api/v1/public-plans/:id/comments` | tạo bình luận, `201` | 400, 401, 403, 404, 429 |
| `DELETE /api/v1/public-plans/:id/comments/:commentId` | xóa, `204` | 401, 403 (`FORBIDDEN`), 404 (`COMMENT_NOT_FOUND`) |
| `POST /api/v1/public-plans/:id/comments/:commentId/report` | báo cáo, `204` | 401, 403, 404, 429 |
| `GET /api/v1/public-plans`, `GET …/:id` | thêm `engagement`, `likedByMe`, `sort` | như hiện tại |

Mọi thao tác ghi: `assertSameOrigin`, `requireApiUser`, `enforceRateLimits` (quy tắc mới trong `RATE_LIMITS`, do O1 thêm), `parseJsonBody` giới hạn mặc định 16 KiB.

### 4.5 UI (F1 trang chi tiết, F2 Explore)

- **F1 — `/plans/[publicPlanId]`:** nút Like (biểu tượng tim, `aria-pressed`, số đếm; cập nhật lạc quan và hoàn tác khi lỗi; chưa đăng nhập → đi tới đăng nhập với `callbackUrl` quay lại trang); dòng thống kê "N views · N clones · N comments"; component `ViewTracker` (client, gọi `POST /views` một lần mỗi lần mở trang, có chốt chống chạy hai lần của React Strict Mode, `keepalive`); khu **bình luận**: danh sách (nút "Load more"), ô nhập có đếm /1000 và dòng nhắc công khai (B-D9), nút Xóa (khi `canDelete`, có xác nhận), nút Báo cáo (khi đã đăng nhập, không phải của mình, chưa báo cáo; có xác nhận; sau khi báo cáo hiện "Reported"), trạng thái trống / đang tải / lỗi có thử lại / bị giới hạn tốc độ; khách thấy "Sign in to comment".
- **F2 — `/discover`:** hàng số đếm trên thẻ (like, view, comment, clone, có `aria-label` đầy đủ); điều khiển sắp xếp "Newest / Most liked" dạng liên kết giữ nguyên bộ lọc (`buildDiscoverHref` thêm `sort`).
- Giao diện theo theme UI-02; kiểm ảnh ở 1440 và 390, sáng và tối.

### 4.6 Quyền và riêng tư

- Bình luận và tên tác giả bình luận **công khai** cho mọi người. `avatarSeed` là băm một chiều của `userId`, không lộ ID thật.
- `likedByMe`, `reportedByMe` chỉ trả cho chính người xem; không bao giờ trả danh sách ai đã like hoặc báo cáo.
- Không trả IP, User-Agent hay `viewerKey`.

## 5. Rủi ro

| Rủi ro | Mức | Xử lý |
|---|---|---|
| Spam like/bình luận | Trung bình | Chỉ ACTIVE, rate limit, báo cáo + tự ẩn, tác giả plan xóa được |
| Thông tin cá nhân trong bình luận công khai | Trung bình | Dòng nhắc dưới ô nhập; xóa được; văn bản thuần |
| Migration trên Neon production | Trung bình | Chỉ thêm; chạy `migrate deploy` bằng `DATABASE_URL_UNPOOLED` theo runbook, **chỉ khi user đồng ý**; deploy migration trước code |
| Lượt xem bị bot hoặc người tự tải lại thổi phồng | Thấp | Dedupe theo ngày, bỏ qua bot và tác giả; chấp nhận ở quy mô hiện tại |
| Truy vấn đếm chậm khi nhiều plan | Thấp | Chỉ gom nhóm cho tối đa 20 plan/trang, có index mới; theo dõi |
| Lặp/lệch plan khi sắp xếp theo like và like đổi giữa hai trang | Thấp | Chấp nhận, ghi trong docs |
| Hai task backend cùng dùng database test | Trung bình | Chỉ một task chạy integration tại một thời điểm (như AI-01); Orchestrator chạy toàn bộ sau merge |
| Máy dev quá tải (đã crash một lần) | Trung bình | Chạy từng việc nặng một, giới hạn worker của Vitest |

## 6. Task DAG và sở hữu file

```text
O1 (Orchestrator: chốt §2, schema + migration + domain + DTO + rate limit + cursor v2 + contracts)
 ├─► B1 backend: like, lượt xem, số đếm khi đọc, sort — sở hữu public-plan-service.ts, public-plan-engagement-service.ts,
 │                routes like/views, public-plans list/detail routes
 ├─► B2 backend: bình luận, xóa, báo cáo — sở hữu public-plan-comment-service.ts, routes comments/*
 ├─► F1 frontend: trang chi tiết — sở hữu community/ui/detail/** (+ engagement/**), src/app/plans/[publicPlanId]/**
 └─► F2 frontend: Explore — sở hữu community/ui/explore/**, src/app/discover/**
B1, B2, F1, F2 ─► V1 verifier ─► O2 docs + migrate Neon (user đồng ý) + merge main
```

- `community/server.ts` (barrel): mỗi task backend thêm đúng một dòng export; Orchestrator xử lý xung đột một dòng.
- `prisma/**`, `src/generated/**`, `RATE_LIMITS`, schema domain dùng chung: **chỉ O1** sửa; task khác không đụng.
- Giao diện (F1, F2) code trên DTO đã đóng băng với dữ liệu mẫu; nối route thật sau khi backend merge.

## 7. Kế hoạch kiểm thử

- **Unit:** schema (độ dài, strict), cursor `v: 1`/`v: 2`/khác `sort`, tên "Deleted user", `avatarSeed` không đảo ngược, regex bot, các hằng số; component (nút Like lạc quan và hoàn tác, form bình luận, nút Xóa/Báo cáo hiện đúng lúc, `ViewTracker` chỉ gọi một lần).
- **Integration (PostgreSQL):** ma trận quyền cho từng route (khách, ACTIVE, DISABLED, tác giả plan, tác giả bình luận, người khác); like đồng thời 20 yêu cầu → `likeCount` bằng số hàng, idempotent; lượt xem trùng trong ngày chỉ tính một lần, tác giả/bot không tính; xóa bình luận bởi tác giả plan; báo cáo đủ ngưỡng thì ẩn, báo cáo lặp không tăng; bình luận của tài khoản `DELETED` hiện "Deleted user", của `BANNED` bị ẩn; like của tài khoản đã xóa vẫn tính; plan `UNPUBLISHED` → 404 cho mọi route mới; gỡ rồi đăng lại giữ nguyên số đếm; sắp xếp theo like ổn định; `cloneCount` đúng sau clone; `migrate deploy` trên DB trống và DB schema cũ.
- **E2E (`engagement-flow.spec.ts`):** A đăng plan; B like, bình luận; A xóa bình luận của B; số đếm đúng trên Explore sau tải lại; khách không thấy ô nhập.
- **Giao diện:** ảnh chụp trang chi tiết và Explore ở 1440 và 390, sáng và tối (Orchestrator, sau merge).

## 8. Triển khai production

1. User đồng ý, rồi Orchestrator hướng dẫn chạy `prisma migrate deploy` lên Neon bằng `DATABASE_URL_UNPOOLED` (migration chỉ cộng thêm).
2. Merge `main`, push, Vercel deploy.
3. Smoke: like, bình luận, xóa, báo cáo bằng tài khoản thử; kiểm số đếm trên Explore.
4. Rollback: quay code trên Vercel; không cần hoàn tác migration.

## 9. Kết quả thực hiện

Chưa bắt đầu.
