# Đợt B — Like, lượt xem, bình luận và số đếm cho plan công khai

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Mục tiêu: plan công khai có like, lượt xem, bình luận; hiện số like / xem / bình luận / clone trên Explore và trang chi tiết; Explore thêm sắp xếp "Most liked".
- Dữ liệu (O1): bảng mới `PublicPlanLike`, `PublicPlanView`, `PublicPlanComment`; cột `PublicPlan.likeCount`, `PublicPlan.viewCount`; migration `20261103000000_public_plan_engagement` **chỉ thêm**. **Không có nút Báo cáo** (user bỏ, 2026-11-01).
- Xóa: tài khoản đã xóa mềm sẵn (`softDeleteUser`); bình luận xóa mềm (`deletedAt`); bỏ like xóa hàng; bình luận của người bị cấm ẩn khi đọc. Bảng đầy đủ ở B-D10.
- API mới: `PUT/DELETE …/like`, `POST …/views`, `GET/POST …/comments`, `DELETE …/comments/:commentId`; list/detail thêm `engagement`, `likedByMe`, `sort`.
- Thứ tự (tuần tự, một nhánh `wave-b/wb`): **O1 → B1 → B2 → F1 → F2 → V1 → O2**. Hợp đồng từng task: `docs/agents/tasks/wb-contracts.md`.
- Trạng thái: **đã đóng 2026-11-02.** Code xong, V1 PASS, migration đã áp lên Neon (user báo), đã push và smoke test trên production (user báo ổn). Việc sau đó: menu lọc sắp xếp, form Create account một cột, bỏ lưu bản nháp Plan with AI, script seed số liệu mẫu (`scripts/seed-engagement.mjs`, chưa chạy trên production). Xem §10.

- Task family: WB (Đợt B sau góp ý người dùng thử, 2026-10-28).
- Status: **FROZEN 2026-11-01** — user chốt plan (B-D3 bỏ nút Báo cáo; B-D5, B-D10 user chốt). Hợp đồng đóng băng: §4.1–§4.9; chỉ Orchestrator đổi.
- Owner: Orchestrator. Người thực hiện dự kiến: Sonnet 5 (high) theo từng Task Contract, tuần tự.
- Nhãn: **[Đã xác minh trong repo]** (đọc từ `wa-f/integration` @ `e1c3fe6`, code giống `main` @ `78cf780` + F1/F2), **[Khuyến nghị]**, **[Quyết định user]**.
- Ước lượng: O1 1 ngày; B1 1,5 ngày; B2 1 ngày; F1 2 ngày; F2 1 ngày; V1 + O2 1 ngày. Khoảng **1,5 tuần**.
- Đổi quyết định cũ: `docs/02-erd-final.md` (đoạn cuối mục Community, "Likes, public comments … không thuộc v1") và `docs/01-overview-final.md` dòng 7, 114. O2 sửa các chỗ đó.

**Cách đọc cho người thực hiện:** mỗi task chỉ cần TL;DR này, mục §2 (quyết định), mục thiết kế của task mình trong §4, mục kiểm thử của task trong §7, và khối task trong `docs/agents/tasks/wb-contracts.md`. Mã trong §4.1–§4.6 là **hợp đồng đóng băng** do O1 viết: chép đúng tên, kiểu, mã lỗi.

## 1. Mục tiêu và phạm vi

**Mục tiêu:** plan công khai có tương tác: người dùng thích, thấy plan được xem và clone bao nhiêu lần, và bình luận. Đây là điểm khác biệt "cộng đồng" của Explore.

**Trong phạm vi:**

1. **Like:** người dùng `ACTIVE` đã đăng nhập like / bỏ like một plan `PUBLISHED`; mọi người thấy số like. Tác giả được like plan của chính mình.
2. **Lượt xem:** đếm khi mở trang chi tiết; mỗi người xem tối đa 1 lượt / plan / ngày UTC; không đếm tác giả; bỏ qua bot.
3. **Số lần clone:** đếm Trip hiện còn có `sourcePublicPlanId` trỏ tới plan (Trip clone đã bị xóa thì không tính).
4. **Bình luận:** người dùng `ACTIVE` viết bình luận 1–1000 ký tự; người viết xóa bình luận của mình; **tác giả plan** xóa được mọi bình luận trên plan của mình. Không sửa, không trả lời lồng nhau, **không báo cáo**.
5. **Explore:** thẻ plan hiện số like, bình luận, lượt xem, clone; thêm sắp xếp "Most liked" (mặc định vẫn "Newest").

**Ngoài phạm vi:** nút Báo cáo và tự ẩn; sửa bình luận; reply lồng nhau; like bình luận; thông báo; số đếm cập nhật thời gian thực (chỉ cập nhật khi tải lại hoặc sau thao tác của chính mình); lọc từ ngữ; giao diện admin; thống kê lượt xem theo thời gian; UI/route xóa tài khoản (hiện chỉ có runbook, xem B-D10).

## 2. Quyết định

| # | Quyết định | Trạng thái |
|---|---|---|
| B-D1 | Chỉ người dùng `ACTIVE` đã đăng nhập mới like, bỏ like, bình luận, xóa bình luận. Khách xem số đếm và đọc bình luận (giống luật clone) | Khuyến nghị, user không phản đối |
| B-D2 | Lượt xem: 1 lượt / người / plan / **ngày UTC**. Người đăng nhập tính theo `userId`; khách theo băm `sha256("g:" + IP + "\|" + User-Agent)`, không lưu IP thô. Không đếm tác giả. Bỏ qua User-Agent rỗng hoặc của bot | Khuyến nghị, user không phản đối |
| B-D3 | **Không có nút Báo cáo.** Bình luận xấu do người viết hoặc tác giả plan xóa; trường hợp khác xử lý tay trong DB theo runbook | **Quyết định user, 2026-11-01** |
| B-D4 | Plan bị gỡ công khai (`UNPUBLISHED`) rồi đăng lại: like, lượt xem, bình luận **giữ nguyên** (cùng hàng `PublicPlan`). Khi gỡ thì mọi route mới trả `404 PUBLIC_PLAN_NOT_FOUND` như trang chi tiết | Khuyến nghị |
| B-D5 | Tài khoản `DELETED`: **like vẫn tính**; bình luận vẫn hiện với tên **"Deleted user"**. Tài khoản `BANNED`: like vẫn tính; bình luận **ẩn khi đọc** (lọc theo trạng thái tác giả, không sửa dữ liệu, gỡ cấm thì hiện lại). Xóa và cấm đều đã tự gỡ plan công khai của chính họ | **Quyết định user, 2026-11-01** |
| B-D6 | Giới hạn tốc độ: like + bỏ like 60/phút/người; bình luận 10/giờ/người; lượt xem 120/giờ cho mỗi người (khách: theo IP). Dùng bảng `RateLimitBucket` sẵn có. Vượt giới hạn lượt xem thì **không đếm và vẫn trả 204** | Khuyến nghị |
| B-D7 | Explore thêm `sort=likes` ("Most liked"), mặc định `newest`. Sắp theo `likeCount DESC, id DESC`. Khi like đổi giữa hai trang, một plan có thể lặp hoặc lệch một chỗ: chấp nhận, ghi trong docs | Khuyến nghị |
| B-D8 | Chỉ lưu 2 bộ đếm trên `PublicPlan`: `likeCount`, `viewCount`. `commentCount` và `cloneCount` **tính khi đọc** bằng một truy vấn gom nhóm cho cả trang (≤ 50 plan). Lý do: bình luận có thể bị xóa hoặc tác giả bị cấm, tính khi đọc không bao giờ lệch; like cần cột để sắp xếp; lượt xem không tính lại được | Khuyến nghị |
| B-D9 | Bình luận là **văn bản thuần**: giữ xuống dòng (`white-space: pre-wrap`), không Markdown, không tự tạo link, React tự escape. Dưới ô nhập: "Comments are public. Don't share personal information." | Khuyến nghị |
| B-D10 | **Chính sách xóa** (bảng dưới). Mới trong Đợt B: bình luận **xóa mềm** (`deletedAt`, giữ nội dung để tra soát, không bao giờ trả qua API); bỏ like **xóa hàng**; hàng chống đếm trùng lượt xem **xóa cứng sau 2 ngày**; `viewCount` giữ mãi. Không đổi vòng đời tài khoản trong Đợt B | **Quyết định user** (xóa mềm), chi tiết là khuyến nghị |
| B-D11 | Bình luận sắp **mới nhất trước**, mỗi trang 20 (tối đa 50), nút "Load more" lấy cũ hơn. Bình luận mới đăng hiện ở đầu danh sách | Khuyến nghị |
| B-D12 | Tên tác giả bình luận lấy **tên hiện tại** của `User` (không chụp lại như `authorNameSnapshot`): `DELETED` → "Deleted user"; `name` rỗng → "Traveler". Ảnh đại diện là avatar sinh từ `avatarSeed` (băm một chiều của `userId`), **không** trả `User.image` | Khuyến nghị |

### B-D10. Hiện trạng xóa trong repo và việc của Đợt B

[Đã xác minh trong repo] — câu hỏi của user "user đang xóa cứng hay xóa mềm":

| Đối tượng | Hiện tại | Đợt B |
|---|---|---|
| `User` | **Xóa mềm** (`softDeleteUser`, `src/modules/identity/server/auth-service.ts:380`): `status = DELETED`, email đổi thành tombstone `deleted+<id>+<uuid>@deleted.invalid`, `passwordHash = null`, xóa `Account` (OAuth), vô hiệu token, gỡ plan công khai của user. **Giữ** hàng `User`, `name`, `image`, membership của Trip, chi phí. Chỉ chạy từ runbook (`docs/auth-account-lifecycle-runbook.md`); **app chưa có nút/route xóa tài khoản** | Giữ nguyên. Bình luận của họ hiện "Deleted user"; like vẫn tính |
| `User` bị cấm | `banUser`: `status = BANNED`, vô hiệu token, gỡ plan công khai | Bình luận ẩn khi đọc; like vẫn tính |
| `PublicPlan` | **Xóa mềm** (`UNPUBLISHED`); không có đường xóa cứng (FK `Restrict` từ `Trip`) | Like, xem, bình luận giữ nguyên, ẩn theo plan |
| `Trip` | Xóa cứng (`deleteTrip`), publication bị tách và gỡ trước | Không đổi; clone bị xóa thì `cloneCount` giảm |
| `Place` | Xóa mềm (`archivedAt`) | — |
| `Comment` của Place (trong Trip) | Xóa cứng | Không đổi |
| `PublicPlanComment` (mới) | — | **Xóa mềm** `deletedAt` |
| `PublicPlanLike` (mới) | — | Bỏ like = xóa hàng (công tắc bật/tắt) |
| `PublicPlanView` (mới) | — | Hàng chống trùng xóa sau 2 ngày; `viewCount` giữ |

Backlog (không làm trong Đợt B, cần quyết định riêng vì thuộc vòng đời tài khoản): xóa `name`/`image` khi xóa tài khoản; route "Delete my account" cho người dùng.

## 3. Hiện trạng liên quan

[Đã xác minh trong repo]:

- `PublicPlan` (`prisma/schema.prisma:235-257`): `status` PUBLISHED/UNPUBLISHED; `authorId` FK `Restrict`; quan hệ `derivedTrips` (Trip có `sourcePublicPlanId`, FK `Restrict`); index `(status, publishedAt desc, id desc)`. Chưa có like, view, comment. `updatedAt` là `@updatedAt` (Prisma tự gán khi dùng `prisma.publicPlan.update`; SQL thô không đổi nó).
- `Trip` **không có index** trên `sourcePublicPlanId`.
- `src/modules/community/server/public-plan-service.ts`: `listPublicPlans(input)` (dòng ~322) là SQL thô, lọc `q`/`destination`/`durationDays`, cursor `(publishedAt, id)`; `getPublicPlan(publicPlanId)` (dòng ~393) dùng `findFirst` với `status PUBLISHED`; `toPublicListItem`, `toPublicDetail` dựng DTO; lỗi `publicPlanNotFound()` → `404 PUBLIC_PLAN_NOT_FOUND`.
- `src/modules/community/domain/cursor.ts`: `encodePublicPlanCursor` / `decodePublicPlanCursor`, JSON `{ v: 1, publishedAt, id }` base64url, sai → `400 INVALID_CURSOR`. Test: `src/modules/community/domain/public-plan-domain.test.ts:232-259`.
- `src/modules/community/domain/validation.ts`: `publicPlanListQuerySchema` (strict; `limit` 1–50 mặc định 20), helper nội bộ `positiveIntegerQuery`.
- `src/modules/community/domain/dto.ts`: `PublicPlanListItemDto`, `PublicPlanListDto`, `PublicPlanDetailDto extends PublicPlanListItemDto { snapshot }`. Dùng ở `public-plan-service.ts`, `ui/explore/discover.tsx`, `ui/explore/discover.test.tsx`, `ui/detail/public-plan-detail.tsx`, `ui/detail/public-plan-detail.test.tsx`.
- Routes: `src/app/api/v1/public-plans/route.ts` (GET list, đọc từng `searchParams`), `[publicPlanId]/route.ts` (GET detail), `[publicPlanId]/clone/route.ts` (mẫu cho route ghi: `assertSameOrigin` → `requireApiUser` → `parseJsonBody` → service → `errorResponse`).
- Trang: `src/app/plans/[publicPlanId]/page.tsx` (server component; gọi `getPublicPlan` trực tiếp, `auth()` cho `isAuthenticated`, `resolveCurrentUser()` trong try/catch cho navbar). `src/app/discover/page.tsx` parse `searchParams` bằng `publicPlanListQuerySchema`, gọi `listPublicPlans`, dựng `nextHref` bằng `buildDiscoverHref`.
- UI: `community/ui/detail/public-plan-detail.tsx` (header: tiêu đề, facts, mô tả, hàng nút với `ClonePlanDialog`, `PublishedBy`; rồi `PlanSnapshotView`); `community/ui/explore/discover.tsx` (`buildDiscoverHref`, `PublicPlanCard`, `LatestPlansSection` với heading "Community itineraries").
- Hạ tầng: `requireApiUser()` (đã kiểm `ACTIVE`, trả `User`), `resolveCurrentUser()` (null khi chưa đăng nhập, **ném** `ACCOUNT_DISABLED` khi không ACTIVE), `assertSameOrigin(request)` — cả ba từ `@/modules/identity/session`. `enforceRateLimits([{ rule, subject }])`, `RATE_LIMITS`, `clientIp(headers)` từ `@/shared/http/rate-limit`; `errorResponse`, `parseJsonBody` từ `@/shared/http/route`; `AppError` từ `@/shared/http/errors`. `plural(count, noun)` ở `@/shared/format/plural`; `LocalTime` ở `@/shared/format/local-time`; `Avatar` (prop `seed`) ở `@/shared/ui/avatar`; `toast` từ `sonner` (đã có `<Toaster />` trong `src/app/layout.tsx`); `Dialog` ở `@/shared/ui/dialog`.
- Khóa hàng: `withAccountPermissionCutover` (ban/xóa tài khoản) khóa `User FOR UPDATE` **trước**, rồi mới cập nhật `PublicPlan`. Mọi transaction mới của Đợt B phải khóa theo cùng thứ tự: **`User` trước, `PublicPlan` sau** (tránh deadlock).
- Test route có xác thực: mock `@/auth` bằng `vi.hoisted` + `vi.mock("@/auth", () => ({ auth: authMock }))`, header `origin: new URL(getAuthEnvironment().APP_URL).origin` (mẫu: `src/test/integration/clone-plan.integration.test.ts:1-30, 161-166`). Dọn bảng: xóa `publicPlan` trước `user` (mẫu `clearM6Tables` trong `public-plan.integration.test.ts`); các bảng mới `Cascade` theo `PublicPlan` nên tự sạch.
- E2E: `global-setup.ts` chạy `TRUNCATE TABLE "User" CASCADE`; seed plan công khai bằng `pg` Client như `src/test/e2e/community-flow.spec.ts`. User-Agent của Playwright chứa `HeadlessChrome`.
- Ranh giới module: mọi thứ của Đợt B nằm trong `community` (hạng cao nhất). UI import domain/ui theo đường dẫn, không barrel client.

## 4. Thiết kế (hợp đồng chi tiết)

### 4.1 Prisma schema (O1)

Thêm vào `prisma/schema.prisma`:

```prisma
model PublicPlanLike {
  publicPlanId String
  userId       String
  createdAt    DateTime   @default(now()) @db.Timestamptz(3)
  publicPlan   PublicPlan @relation(fields: [publicPlanId], references: [id], onDelete: Cascade)
  user         User       @relation(fields: [userId], references: [id], onDelete: Restrict)

  @@id([publicPlanId, userId])
  @@index([userId])
}

/// Dedupe rows for PublicPlan.viewCount (plan 31 B-D2). Rows older than 2 days are pruned.
model PublicPlanView {
  publicPlanId String
  /// First 32 hex chars of sha256("u:" + userId) or sha256("g:" + ip + "|" + userAgent).
  viewerKey    String     @db.Char(32)
  /// UTC calendar day of the view.
  day          DateTime   @db.Date
  publicPlan   PublicPlan @relation(fields: [publicPlanId], references: [id], onDelete: Cascade)

  @@id([publicPlanId, viewerKey, day])
  @@index([day])
}

model PublicPlanComment {
  id           String     @id @default(cuid())
  publicPlanId String
  authorId     String
  content      String     @db.Text
  /// Soft delete (plan 31 B-D10): never returned by the API once set.
  deletedAt    DateTime?  @db.Timestamptz(3)
  createdAt    DateTime   @default(now()) @db.Timestamptz(3)
  publicPlan   PublicPlan @relation(fields: [publicPlanId], references: [id], onDelete: Cascade)
  author       User       @relation("PublicPlanCommentAuthor", fields: [authorId], references: [id], onDelete: Restrict)

  @@index([publicPlanId, createdAt(sort: Desc), id(sort: Desc)])
  @@index([authorId])
}
```

Sửa model có sẵn:

- `PublicPlan`: thêm `likeCount Int @default(0)`, `viewCount Int @default(0)`, quan hệ ngược `likes PublicPlanLike[]`, `views PublicPlanView[]`, `comments PublicPlanComment[]`, và `@@index([status, likeCount(sort: Desc), id(sort: Desc)])`.
- `Trip`: thêm `@@index([sourcePublicPlanId])`.
- `User`: thêm `publicPlanLikes PublicPlanLike[]` và `publicPlanComments PublicPlanComment[] @relation("PublicPlanCommentAuthor")`.

Sau khi sửa: `corepack pnpm db:generate` (sinh lại `src/generated/prisma`, không sửa tay).

### 4.2 Migration (O1)

Thư mục `prisma/migrations/20261103000000_public_plan_engagement/migration.sql`.

Quy trình (như FEAT-01, plan 24 §1.2):

1. Sinh phần tự động bằng `corepack pnpm exec prisma migrate diff` từ migrations hiện có sang `prisma/schema.prisma`, xuất SQL (`--script`). Prisma 7: xem `corepack pnpm exec prisma migrate diff --help` để chọn đúng cờ (`--from-migrations`/`--to-schema`, cần shadow DB thì dùng database test). **Không** `db push`, **không** `migrate dev`, **không** `migrate reset` (hook chặn).
2. **Nếu SQL sinh ra có bất kỳ `DROP INDEX`/`DROP CONSTRAINT`/`ALTER … DROP` nào** (ví dụ index biểu thức `lower("destination")` hoặc GIN tìm kiếm có sẵn mà schema không mô tả được), **xóa những dòng đó**: migration này chỉ được thêm.
3. Thêm tay các CHECK ở cuối file.

SQL kỳ vọng (phần sinh tự động phải tương đương; giữ nguyên văn bản Prisma sinh):

```sql
-- AlterTable
ALTER TABLE "PublicPlan" ADD COLUMN     "likeCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "viewCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PublicPlanLike" (
    "publicPlanId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicPlanLike_pkey" PRIMARY KEY ("publicPlanId","userId")
);

-- CreateTable
CREATE TABLE "PublicPlanView" (
    "publicPlanId" TEXT NOT NULL,
    "viewerKey" CHAR(32) NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "PublicPlanView_pkey" PRIMARY KEY ("publicPlanId","viewerKey","day")
);

-- CreateTable
CREATE TABLE "PublicPlanComment" (
    "id" TEXT NOT NULL,
    "publicPlanId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicPlanComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PublicPlanLike_userId_idx" ON "PublicPlanLike"("userId");
CREATE INDEX "PublicPlanView_day_idx" ON "PublicPlanView"("day");
CREATE INDEX "PublicPlanComment_publicPlanId_createdAt_id_idx" ON "PublicPlanComment"("publicPlanId", "createdAt" DESC, "id" DESC);
CREATE INDEX "PublicPlanComment_authorId_idx" ON "PublicPlanComment"("authorId");
CREATE INDEX "PublicPlan_status_likeCount_id_idx" ON "PublicPlan"("status", "likeCount" DESC, "id" DESC);
CREATE INDEX "Trip_sourcePublicPlanId_idx" ON "Trip"("sourcePublicPlanId");

-- AddForeignKey
ALTER TABLE "PublicPlanLike" ADD CONSTRAINT "PublicPlanLike_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicPlanLike" ADD CONSTRAINT "PublicPlanLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PublicPlanView" ADD CONSTRAINT "PublicPlanView_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicPlanComment" ADD CONSTRAINT "PublicPlanComment_publicPlanId_fkey" FOREIGN KEY ("publicPlanId") REFERENCES "PublicPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PublicPlanComment" ADD CONSTRAINT "PublicPlanComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written (plan 31 §4.2): Prisma does not model CHECK constraints.
ALTER TABLE "PublicPlan"
  ADD CONSTRAINT "PublicPlan_likeCount_check" CHECK ("likeCount" >= 0),
  ADD CONSTRAINT "PublicPlan_viewCount_check" CHECK ("viewCount" >= 0);
ALTER TABLE "PublicPlanComment"
  ADD CONSTRAINT "PublicPlanComment_content_check"
  CHECK (char_length("content") BETWEEN 1 AND 1000 AND btrim("content") <> '');
```

Ghi chú: `ADD COLUMN … NOT NULL DEFAULT 0` trên PostgreSQL ≥ 11 chỉ đổi metadata, không viết lại bảng. Code cũ không đọc cột mới nên **deploy migration trước, code sau** an toàn; rollback code không cần rollback migration. Giới hạn 1000 của zod đếm theo UTF-16, `char_length` đếm code point (≤ số UTF-16) nên mọi chuỗi qua zod đều qua CHECK.

Kiểm migration (O1, chỉ trên database test; xác nhận đích bằng `node scripts/check-test-db.mjs` trước):

- (a) `migrate deploy` trên một schema PostgreSQL tạm **trống** → 10/10 migration áp dụng;
- (b) `migrate deploy` trên schema tạm đã có 9 migration cũ và có dữ liệu `PublicPlan` → chỉ áp migration mới, dữ liệu cũ còn, `likeCount = viewCount = 0`;
- (c) `migrate diff` từ DB sau (a) sang `schema.prisma` → không lệch (ngoài các index/CHECK viết tay đã biết);
- xóa schema tạm; áp migration lên `tripshare_test` (`public`) để các task sau chạy integration.

### 4.3 Domain: hằng số và hàm thuần (O1, file mới `src/modules/community/domain/engagement.ts`)

```ts
/** Mirrors the Prisma `UserStatus` enum; domain files stay importable from client components. */
export type AccountStatus = "ACTIVE" | "DELETED" | "BANNED";

/** Plan 31 B-D9: plain-text comments, counted after trim in UTF-16 units (like `maxLength`). */
export const PUBLIC_COMMENT_MAX_LENGTH = 1000;
export const PUBLIC_COMMENT_PAGE_SIZE = 20;
export const PUBLIC_COMMENT_PAGE_MAX = 50;

/** Plan 31 B-D12. */
export const DELETED_USER_NAME = "Deleted user";
export const FALLBACK_USER_NAME = "Traveler";

/** Plan 31 B-D7. `newest` is the default and is omitted from URLs. */
export const PUBLIC_PLAN_SORTS = ["newest", "likes"] as const;
export type PublicPlanSort = (typeof PUBLIC_PLAN_SORTS)[number];

/**
 * Crawlers, link previews and scripted HTTP clients (plan 31 B-D2). Playwright's
 * "HeadlessChrome" is deliberately not matched so E2E can count a view.
 */
export const BOT_USER_AGENT =
  /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|curl|wget|python-requests|httpclient|axios|node-fetch|go-http-client|okhttp|java\//i;

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  return !userAgent?.trim() || BOT_USER_AGENT.test(userAgent);
}

/** Display name of a comment author (plan 31 B-D5, B-D12). */
export function publicCommentAuthorName(
  status: AccountStatus,
  name: string | null,
): { name: string; deleted: boolean } {
  if (status === "DELETED") return { name: DELETED_USER_NAME, deleted: true };
  return { name: name?.trim() || FALLBACK_USER_NAME, deleted: false };
}

const compactCount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** 999 → "999", 1200 → "1.2K", 15300 → "15.3K". Screen-reader labels use the exact number. */
export function formatEngagementCount(count: number): string {
  return compactCount.format(count);
}
```

File này phải import được từ client component: không `server-only`, không `node:crypto`, không import `@/generated/**` (vì vậy dùng `AccountStatus` thay cho enum của Prisma; giá trị `UserStatus` của Prisma gán được cho nó).

Unit test `engagement.test.ts` (cùng thư mục): các hằng số; `isBotUserAgent` (null, "", "   " → true; "Googlebot/2.1", "curl/8.4", "facebookexternalhit/1.1", "python-requests/2.31" → true; UA Chrome desktop, Safari iOS và "Mozilla/5.0 … HeadlessChrome/131" → false); `publicCommentAuthorName` (DELETED có tên → "Deleted user"/true; ACTIVE "  " → "Traveler"; BANNED "Lan" → "Lan"/false); `formatEngagementCount` (0, 999, 1000 → "1K", 1250 → "1.3K", 15300 → "15.3K").

### 4.4 Validation (O1, sửa `src/modules/community/domain/validation.ts`)

```ts
import {
  PUBLIC_COMMENT_MAX_LENGTH,
  PUBLIC_COMMENT_PAGE_MAX,
  PUBLIC_COMMENT_PAGE_SIZE,
  PUBLIC_PLAN_SORTS,
} from "@/modules/community/domain/engagement";

// publicPlanListQuerySchema: thêm đúng một trường, giữ nguyên các trường cũ.
//   sort: z.enum(PUBLIC_PLAN_SORTS).default("newest"),

export const createPublicCommentSchema = z
  .object({ content: z.string().trim().min(1).max(PUBLIC_COMMENT_MAX_LENGTH) })
  .strict();
export type CreatePublicCommentInput = z.output<typeof createPublicCommentSchema>;

export const publicCommentListQuerySchema = z
  .object({
    cursor: z.string().min(1).optional(),
    limit: positiveIntegerQuery
      .refine((value) => value <= PUBLIC_COMMENT_PAGE_MAX)
      .default(PUBLIC_COMMENT_PAGE_SIZE),
  })
  .strict();
export type PublicCommentListQueryInput = z.output<typeof publicCommentListQuerySchema>;
```

`.default(20)` của `limit` có sẵn dùng chuỗi hay số: làm theo đúng cách `publicPlanListQuerySchema` đang làm (kiểm test hiện có vẫn qua). Unit test (thêm vào test validation có sẵn của community, hoặc file mới `validation.engagement.test.ts`): `sort` mặc định `newest`, chấp nhận `likes`, từ chối `"popular"`; comment `"  hi  "` → `"hi"`; `""`, `"   "`, 1001 ký tự, trường lạ → lỗi; đúng 1000 ký tự → qua; list query `limit` "51" lỗi, mặc định 20.

### 4.5 Cursor (O1, sửa `src/modules/community/domain/cursor.ts`)

Giữ **nguyên** `encodePublicPlanCursor` / `decodePublicPlanCursor` (v1, sort `newest`; link cũ vẫn chạy). Thêm:

```ts
// Plan 31 B-D7: "Most liked" pages. A v1 cursor is rejected here and a v2 cursor by the v1 decoder.
const publicPlanLikesCursorSchema = z
  .object({ v: z.literal(2), sort: z.literal("likes"), likeCount: z.number().int().nonnegative(), id: z.string().min(1) })
  .strict();

export interface PublicPlanLikesCursor { likeCount: number; id: string }

export function encodePublicPlanLikesCursor(cursor: PublicPlanLikesCursor): string;
export function decodePublicPlanLikesCursor(value: string): PublicPlanLikesCursor;

// Comment pages (plan 31 B-D11), newest first.
const publicCommentCursorSchema = z
  .object({ v: z.literal(1), kind: z.literal("comment"), createdAt: canonicalIsoTimestamp, id: z.string().min(1) })
  .strict();

export interface PublicCommentCursor { createdAt: Date; id: string }

export function encodePublicCommentCursor(cursor: PublicCommentCursor): string;
export function decodePublicCommentCursor(value: string): PublicCommentCursor;
```

Cài đặt giống hệt hàm v1 hiện có (kiểm ký tự base64url, mã hóa lại phải ra đúng chuỗi, `TextDecoder` fatal, zod strict, mọi lỗi → `invalidCursor()`). Có thể tách một helper nội bộ `decodeJsonCursor(value, schema)` dùng chung cho cả ba, miễn test cũ của v1 vẫn qua.

Unit test (thêm vào `public-plan-domain.test.ts`): khứ hồi likes cursor và comment cursor; v1 đưa vào decoder likes → `INVALID_CURSOR`; likes cursor đưa vào decoder v1 → `INVALID_CURSOR`; comment cursor vào decoder plan và ngược lại → `INVALID_CURSOR`; `likeCount` âm/thập phân → lỗi; trường lạ → lỗi.

### 4.6 DTO (O1, sửa `src/modules/community/domain/dto.ts`)

```ts
export interface PublicPlanEngagementDto {
  likeCount: number;
  viewCount: number;
  /** Visible comments only: not deleted, author not BANNED (plan 31 B-D8). */
  commentCount: number;
  /** Trips that still exist and were cloned from this plan. */
  cloneCount: number;
}

// PublicPlanListItemDto: thêm `engagement: PublicPlanEngagementDto;`
// PublicPlanDetailDto: thêm `/** null for signed-out viewers. */ likedByMe: boolean | null;`

export interface PublicPlanLikeDto {
  liked: boolean;
  likeCount: number;
}

export interface PublicCommentAuthorDto {
  name: string;
  /** True for DELETED accounts; the name is then "Deleted user". */
  deleted: boolean;
  /** 16 hex chars of sha256("comment-author:" + userId); seeds the generated avatar. */
  avatarSeed: string;
}

export interface PublicCommentDto {
  id: string;
  content: string;
  createdAt: string;
  author: PublicCommentAuthorDto;
  /** Viewer wrote this comment. */
  isMine: boolean;
  /** Viewer wrote it or authored the plan. */
  canDelete: boolean;
}

export interface PublicCommentListDto {
  items: PublicCommentDto[];
  nextCursor: string | null;
}

export interface CreatePublicCommentRequest {
  content: string;
}
```

**Sửa tối thiểu để typecheck xanh sau O1** (O1 làm, ghi rõ trong commit):

- `public-plan-service.ts`: thêm `likeCount`, `viewCount` vào `publicReadSelect` và vào câu `SELECT` của `listPublicPlans`; `toPublicListItem` trả `engagement: { likeCount, viewCount, commentCount: 0, cloneCount: 0 }`; `toPublicDetail` trả `likedByMe: null`. Mỗi chỗ có comment `// WB-B1 replaces this placeholder.` B1 bắt buộc thay thế (V1 kiểm `rg "WB-B1 replaces" src` = 0).
- Thêm `engagement` (và `likedByMe` cho detail) vào các object DTO dựng tay trong `discover.test.tsx`, `public-plan-detail.test.tsx` (và bất kỳ file nào typecheck báo).

### 4.7 Rate limits (O1, sửa `src/shared/http/rate-limit.ts`)

Thêm vào `RATE_LIMITS`:

```ts
  // Wave B (plan 31 B-D6). Views: subject is the user id, or "ip:<address>" for guests.
  publicPlanLike: { name: "public-plan-like-user", limit: 60, windowSeconds: 60 },
  publicPlanComment: { name: "public-plan-comment-user", limit: 10, windowSeconds: 60 * 60 },
  publicPlanView: { name: "public-plan-view", limit: 120, windowSeconds: 60 * 60 },
```

### 4.8 B1 — like, lượt xem, số đếm, sắp xếp

File mới `src/modules/community/server/public-plan-engagement-service.ts` (`import "server-only"`), thêm `export * from "./server/public-plan-engagement-service";` vào `src/modules/community/server.ts`. Sửa `public-plan-service.ts`.

**API của service (đóng băng):**

```ts
export async function setPublicPlanLike(
  userId: string,
  publicPlanId: string,
  liked: boolean,
): Promise<PublicPlanLikeDto>;

export interface RecordPublicPlanViewInput {
  publicPlanId: string;
  /** Signed-in ACTIVE viewer, else null (guest or disabled account). */
  viewerUserId: string | null;
  ip: string;
  userAgent: string | null;
  now?: Date;
}
export async function recordPublicPlanView(input: RecordPublicPlanViewInput): Promise<{ counted: boolean }>;

/** Engagement for up to 50 plans in two grouped queries plus the stored counters. */
export async function loadPublicPlanEngagement(
  rows: ReadonlyArray<{ id: string; likeCount: number; viewCount: number }>,
): Promise<Map<string, PublicPlanEngagementDto>>;

// public-plan-service.ts
export async function listPublicPlans(input: PublicPlanListQueryInput): Promise<PublicPlanListDto>; // input có `sort`
export async function getPublicPlan(publicPlanId: string, viewerUserId?: string | null): Promise<PublicPlanDetailDto>;
```

**`setPublicPlanLike`** — một `prisma.$transaction(async (tx) => …)`, các bước đúng thứ tự (khóa `User` trước `PublicPlan`):

1. `SELECT "status" FROM "User" WHERE "id" = ${userId} FOR SHARE` → không có hàng: `401 AUTH_REQUIRED`; `status <> ACTIVE`: `403 ACCOUNT_DISABLED` (cùng message như `clone-plan-service.ts`).
2. `SELECT "id", "likeCount" FROM "PublicPlan" WHERE "id" = ${publicPlanId} AND "status" = 'PUBLISHED'::"PublicPlanStatus" FOR UPDATE` → không có: `404 PUBLIC_PLAN_NOT_FOUND`.
3. `liked = true`: `INSERT INTO "PublicPlanLike" ("publicPlanId", "userId") VALUES (…) ON CONFLICT DO NOTHING RETURNING 1`. `liked = false`: `DELETE FROM "PublicPlanLike" WHERE "publicPlanId" = … AND "userId" = … RETURNING 1`.
4. Nếu bước 3 đổi 1 hàng: `UPDATE "PublicPlan" SET "likeCount" = "likeCount" + 1` (hoặc `- 1`) `WHERE "id" = … RETURNING "likeCount"`. Nếu không đổi: dùng `likeCount` đọc ở bước 2.
5. Trả `{ liked, likeCount }`.

Chỉ dùng SQL thô cho bộ đếm (không `prisma.publicPlan.update`, vì `@updatedAt` sẽ đổi `updatedAt`). Bất biến: `likeCount = count(PublicPlanLike)` của plan đó, luôn luôn. Lặp lại cùng thao tác là idempotent.

**`recordPublicPlanView`**:

1. `isBotUserAgent(userAgent)` → trả `{ counted: false }`, không chạm DB.
2. `viewerKey = sha256(viewerUserId ? "u:" + viewerUserId : "g:" + ip + "|" + (userAgent ?? "")).hex.slice(0, 32)` (`node:crypto`).
3. `day` = ngày UTC của `now ?? new Date()`, truyền dạng `Date` lúc `00:00:00.000Z` (để test đổi được ngày).
4. Một câu SQL:

```sql
WITH plan AS (
  SELECT "id" FROM "PublicPlan"
  WHERE "id" = ${publicPlanId}
    AND "status" = 'PUBLISHED'::"PublicPlanStatus"
    AND "authorId" <> ${viewerUserId ?? ""}
), inserted AS (
  INSERT INTO "PublicPlanView" ("publicPlanId", "viewerKey", "day")
  SELECT "id", ${viewerKey}, ${day}::date FROM plan
  ON CONFLICT DO NOTHING
  RETURNING "publicPlanId"
)
UPDATE "PublicPlan" SET "viewCount" = "viewCount" + 1
WHERE "id" IN (SELECT "publicPlanId" FROM inserted)
RETURNING "id"
```

`counted` = có hàng trả về. 5. Với xác suất 1% (`Math.random() < 0.01`, hằng số `VIEW_PRUNE_PROBABILITY`), sau đó chạy `DELETE FROM "PublicPlanView" WHERE "day" < ${day}::date - 1` (lỗi ở bước dọn chỉ log bằng `logUnexpectedError`, không ném).

**`loadPublicPlanEngagement`** — `ids` rỗng → `Map` rỗng, không truy vấn. Ngược lại hai truy vấn chạy `Promise.all`:

```sql
SELECT c."publicPlanId", count(*)::int AS "count"
FROM "PublicPlanComment" AS c
JOIN "User" AS u ON u."id" = c."authorId"
WHERE c."publicPlanId" IN (${Prisma.join(ids)})
  AND c."deletedAt" IS NULL
  AND u."status" <> 'BANNED'::"UserStatus"
GROUP BY c."publicPlanId";

SELECT t."sourcePublicPlanId" AS "publicPlanId", count(*)::int AS "count"
FROM "Trip" AS t
WHERE t."sourcePublicPlanId" IN (${Prisma.join(ids)})
GROUP BY t."sourcePublicPlanId";
```

Plan không có hàng → 0.

**`listPublicPlans`**:

- Thêm `p."likeCount", p."viewCount"` vào SELECT.
- `sort = "newest"`: giữ nguyên điều kiện cursor, `ORDER BY`, cách mã hóa cursor hiện có (`decodePublicPlanCursor` / `encodePublicPlanCursor`).
- `sort = "likes"`: `decodePublicPlanLikesCursor`; điều kiện `(p."likeCount" < ${c.likeCount} OR (p."likeCount" = ${c.likeCount} AND p."id" < ${c.id}))`; `ORDER BY p."likeCount" DESC, p."id" DESC`; `nextCursor = encodePublicPlanLikesCursor({ likeCount: last.likeCount, id: last.id })`.
- Sau khi cắt trang: `loadPublicPlanEngagement(page)` rồi gắn `engagement` vào từng item. Xóa placeholder của O1.

**`getPublicPlan(publicPlanId, viewerUserId = null)`**: đọc như hiện tại cộng `likeCount`, `viewCount`, `authorId` (không đưa `authorId` vào DTO); `engagement` từ `loadPublicPlanEngagement([row])`; `likedByMe` = `null` nếu không có viewer, ngược lại `EXISTS(PublicPlanLike của viewer)` (chạy song song với engagement).

**Routes B1** (mỗi file theo khung của `clone/route.ts`; mọi lỗi qua `errorResponse`):

| File | Handler | Các bước |
|---|---|---|
| `src/app/api/v1/public-plans/[publicPlanId]/like/route.ts` (mới) | `PUT`, `DELETE` | `assertSameOrigin` → `requireApiUser` → `enforceRateLimits([{ rule: RATE_LIMITS.publicPlanLike, subject: user.id }])` → `setPublicPlanLike(user.id, id, method === "PUT")` → `200` JSON `PublicPlanLikeDto`. Không đọc body |
| `src/app/api/v1/public-plans/[publicPlanId]/views/route.ts` (mới) | `POST` | `assertSameOrigin` (lỗi → 403 như thường). Viewer: `resolveCurrentUser()` trong try/catch (lỗi bất kỳ → `null`). `enforceRateLimits([{ rule: RATE_LIMITS.publicPlanView, subject: viewer?.id ?? "ip:" + clientIp(request.headers) }])`; nếu ném `AppError` mã `RATE_LIMITED` → trả `204` không đếm. Rồi `recordPublicPlanView({ publicPlanId, viewerUserId: viewer?.id ?? null, ip: clientIp(request.headers), userAgent: request.headers.get("user-agent") })` → **luôn** `new Response(null, { status: 204 })`, kể cả plan không tồn tại / bị gỡ (không cho dò) |
| `src/app/api/v1/public-plans/route.ts` (sửa) | `GET` | thêm `sort: searchParams.get("sort") ?? undefined` vào object parse |
| `src/app/api/v1/public-plans/[publicPlanId]/route.ts` (sửa) | `GET` | viewer như route views (try/catch → null); `getPublicPlan(id, viewer?.id ?? null)` |

### 4.9 B2 — bình luận

File mới `src/modules/community/server/public-plan-comment-service.ts` (`import "server-only"`), thêm `export * from "./server/public-plan-comment-service";` vào `server.ts`.

**API (đóng băng):**

```ts
export async function listPublicPlanComments(
  publicPlanId: string,
  input: PublicCommentListQueryInput,
  viewerUserId?: string | null,
): Promise<PublicCommentListDto>;

export async function createPublicPlanComment(
  userId: string,
  publicPlanId: string,
  input: CreatePublicCommentInput,
): Promise<PublicCommentDto>;

export async function deletePublicPlanComment(
  userId: string,
  publicPlanId: string,
  commentId: string,
): Promise<void>;
```

Helper nội bộ: `commentAvatarSeed(userId) = sha256("comment-author:" + userId).hex.slice(0, 16)`; `toPublicCommentDto(row, viewerUserId, planAuthorId)` dùng `publicCommentAuthorName`. Lỗi mới: `commentNotFound()` → `404 COMMENT_NOT_FOUND`, message "Comment was not found." (cùng mã với bình luận Place, docs/03 đã có).

**`listPublicPlanComments`**:

1. Plan: `SELECT "authorId" FROM "PublicPlan" WHERE "id" = … AND "status" = 'PUBLISHED'` → không có: `404 PUBLIC_PLAN_NOT_FOUND`. Cursor: `input.cursor ? decodePublicCommentCursor(input.cursor) : null` (giải mã trước khi truy vấn để `400 INVALID_CURSOR` đến trước).
2. Truy vấn:

```sql
SELECT c."id", c."content", c."createdAt", c."authorId", u."name", u."status"
FROM "PublicPlanComment" AS c
JOIN "User" AS u ON u."id" = c."authorId"
WHERE c."publicPlanId" = ${publicPlanId}
  AND c."deletedAt" IS NULL
  AND u."status" <> 'BANNED'::"UserStatus"
  -- khi có cursor:
  AND (c."createdAt" < ${cursor.createdAt} OR (c."createdAt" = ${cursor.createdAt} AND c."id" < ${cursor.id}))
ORDER BY c."createdAt" DESC, c."id" DESC
LIMIT ${input.limit + 1}
```

3. Cờ: `isMine = viewer === c.authorId`; `canDelete = viewer !== null && (viewer === c.authorId || viewer === planAuthorId)`. `nextCursor` từ hàng cuối của trang nếu còn.

**`createPublicPlanComment`** — một transaction:

1. `SELECT "name", "status" FROM "User" WHERE "id" = … FOR SHARE` → 401 / 403 như B1.
2. `SELECT "authorId" FROM "PublicPlan" WHERE "id" = … AND "status" = 'PUBLISHED' FOR SHARE` → 404.
3. `tx.publicPlanComment.create({ data: { publicPlanId, authorId: userId, content: input.content }, select: { id, content, createdAt } })`.
4. Trả DTO với `isMine: true`, `canDelete: true`, tên từ bước 1.

**`deletePublicPlanComment`** — một transaction:

1. User `FOR SHARE` → 401 / 403.
2. Plan `PUBLISHED` (`SELECT "authorId" … FOR SHARE`) → không có: `404 PUBLIC_PLAN_NOT_FOUND`.
3. `SELECT "authorId", "deletedAt" FROM "PublicPlanComment" WHERE "id" = ${commentId} AND "publicPlanId" = ${publicPlanId} FOR UPDATE` → không có: `404 COMMENT_NOT_FOUND`.
4. Người gọi không phải tác giả bình luận và không phải tác giả plan → `403 FORBIDDEN`, message "Only the comment author or the plan author can delete this comment.".
5. `deletedAt` đã có → trả về (idempotent). Ngược lại `UPDATE "PublicPlanComment" SET "deletedAt" = now() WHERE "id" = … AND "deletedAt" IS NULL`. **Không xóa hàng**, không đổi `content`.

**Routes B2:**

| File | Handler | Các bước |
|---|---|---|
| `src/app/api/v1/public-plans/[publicPlanId]/comments/route.ts` (mới) | `GET` | không cần origin/đăng nhập; viewer qua `resolveCurrentUser()` try/catch → null; parse `publicCommentListQuerySchema` từ `cursor`, `limit` → `200` `PublicCommentListDto` |
| cùng file | `POST` | `assertSameOrigin` → `requireApiUser` → `enforceRateLimits([{ rule: RATE_LIMITS.publicPlanComment, subject: user.id }])` → `parseJsonBody(request, createPublicCommentSchema)` (mặc định 16 KiB) → `201` `PublicCommentDto` |
| `src/app/api/v1/public-plans/[publicPlanId]/comments/[commentId]/route.ts` (mới) | `DELETE` | `assertSameOrigin` → `requireApiUser` → `deletePublicPlanComment` → `new Response(null, { status: 204 })` |

### 4.10 F1 — trang chi tiết `/plans/[publicPlanId]`

File mới trong `src/modules/community/ui/engagement/` (client component có `"use client"`; chỉ import domain/dto và `@/shared/*`):

**`like-button.tsx`** — `LikeButton({ publicPlanId, initialLiked, initialCount, signInHref })`:

- `initialLiked === null` (khách): `<Button asChild variant="secondary" size="lg"><Link href={signInHref}>` icon `Heart` + "Like" + số đếm. `signInHref = "/login?callbackUrl=" + encodeURIComponent("/plans/" + id)` (trang tính sẵn, cùng cách `ClonePlanDialog`).
- Đã đăng nhập: `<Button type="button" variant="secondary" size="lg" aria-pressed={liked}>`; icon `Heart` tô màu (`fill-current text-coral`) khi `liked`; nhãn hiển thị "Like" / "Liked" và số đếm `formatEngagementCount(count)`; `aria-label` = `liked ? "Unlike this itinerary" : "Like this itinerary"` kèm `` `, ${plural(count, "like")}` ``.
- Bấm: nếu đang chờ request thì bỏ qua; cập nhật lạc quan (`liked = !liked`, `count ± 1`); `fetch` `PUT`/`DELETE` `/api/v1/public-plans/${encodeURIComponent(id)}/like`; thành công → đặt `liked`, `count` theo JSON trả về; lỗi → hoàn tác và `toast.error(body.error?.message ?? "Couldn't update your like. Try again.")`; `429` → "You're doing that too fast. Try again in a minute.".

**`view-tracker.tsx`** — `ViewTracker({ publicPlanId })`, trả `null`. `useEffect` với `useRef` chốt (React Strict Mode chạy effect hai lần trên cùng instance): gửi đúng một lần `fetch(url, { method: "POST", keepalive: true }).catch(() => {})`. Không đọc kết quả.

**`comments-section.tsx`** — `CommentsSection({ publicPlanId, initialPage, initialCount, viewer, signInHref })` với `viewer: { name: string } | null`:

- `<section aria-labelledby="comments-heading" className="mt-14 max-w-3xl">`; heading `h2#comments-heading` "Comments" + số đếm `(${count})` theo state cục bộ (khởi tạo `initialCount` = `plan.engagement.commentCount`; +1 khi đăng, −1 khi xóa).
- Khách: đoạn "Sign in to join the conversation." + link "Sign in to comment" (`signInHref`). Không hiện form.
- Đã đăng nhập: `<form>` có `<label htmlFor>` "Add a comment" (có thể `sr-only`), `<textarea name="content" maxLength={1000} rows={3} required>`, bộ đếm `` `${length}/1000` `` (`aria-live="polite"` chỉ khi ≥ 900), dòng nhắc B-D9, nút "Post comment" (disable khi rỗng sau trim hoặc đang gửi). Gửi `POST` JSON `{ content }`; `201` → chèn DTO lên đầu, xóa ô, count + 1; `429` → lỗi inline "You're commenting too fast. Try again later."; lỗi khác → message trong envelope hoặc "Couldn't post your comment.". Lỗi hiện dưới form với `role="alert"`, ô nhập giữ nội dung.
- Danh sách `<ol aria-label="Comments">`, mỗi mục: `Avatar name seed={author.avatarSeed} size="sm"`, tên (nếu `author.deleted` thì chữ nghiêng màu `text-muted-foreground`), `LocalTime value={createdAt}`, nội dung `<p className="whitespace-pre-wrap break-words">`. Nếu `canDelete`: nút icon `Trash2` `aria-label="Delete comment"` → `Dialog` xác nhận "Delete this comment?" / "It will no longer be visible to anyone." / nút "Delete" (destructive) + "Cancel"; `DELETE` → `204` bỏ khỏi danh sách, count − 1; lỗi → `toast.error`.
- Trống: "No comments yet. Share a tip for other travelers." Có `nextCursor`: nút "Load more comments" → `GET …/comments?cursor=…`; nối vào cuối; lỗi → nút "Try again" cạnh thông báo lỗi; khi đang tải, nút `disabled` và `aria-busy`.

**`engagement-stats.tsx`** (không cần client) — `EngagementStats({ engagement })`: `<ul aria-label="Itinerary stats">` hai mục `Eye` + "N views", `Copy` + "N clones" (`plural`, số dạng `formatEngagementCount`, `aria-label` có số chính xác). Like nằm ở nút, bình luận ở heading, nên không lặp ở đây.

**Sửa `community/ui/detail/public-plan-detail.tsx`:** props thêm `comments: PublicCommentListDto`, `viewer: { name: string } | null`. Hàng nút: `ClonePlanDialog` rồi `LikeButton` (`initialLiked={plan.likedByMe}`, `initialCount={plan.engagement.likeCount}`). Dưới hàng nút (trên `PublishedBy`): `EngagementStats`. Sau `PlanSnapshotView`: `CommentsSection`. Đặt `<ViewTracker publicPlanId={plan.id} />` trong `article`.

**Sửa `src/app/plans/[publicPlanId]/page.tsx`:** giữ `auth()` cho `isAuthenticated` của clone. `user` = `resolveCurrentUser()` try/catch như hiện có (làm **trước**). Rồi `Promise.all([loadPublicPlan(id, user?.id ?? null), listPublicPlanComments(id, { limit: PUBLIC_COMMENT_PAGE_SIZE }, user?.id ?? null)])` (`loadPublicPlan` nhận thêm viewer; lỗi `PUBLIC_PLAN_NOT_FOUND` từ một trong hai → `notFound()`). Truyền `viewer={user ? { name: user.name ?? "Traveler" } : null}`.

Giao diện theo theme UI-02 (token sẵn có: `bg-surface`, `bg-surface-muted`, `text-muted-foreground`, `text-coral`, `text-stamp`, `rounded-control`, `shadow-card`), không thêm token. Mọi nút cao ≥ 44 px (`min-h-11`).

### 4.11 F2 — Explore `/discover`

**Sửa `community/ui/explore/discover.tsx`:**

- `DiscoverHrefInput` thêm `sort?: PublicPlanSort`; `buildDiscoverHref` đặt `sort` **chỉ khi** `sort === "likes"`, thứ tự tham số: `q`, `destination`, `durationDays`, `sort`, `cursor`.
- `PublicPlanCard`: thêm hàng số đếm ngay trên hàng tác giả: `<ul aria-label="Engagement" className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1 px-1.5 text-[0.8125rem] text-muted-foreground">` 4 mục theo thứ tự `Heart` like, `MessageCircle` comment, `Eye` view, `Copy` clone; mỗi mục: icon `aria-hidden`, số `formatEngagementCount`, và `<span className="sr-only">` nhãn chính xác `plural(n, "like")` v.v. Hàng nằm dưới lớp link phủ thẻ (giống mô tả), không bắt sự kiện.
- `LatestPlansSection` thêm props `sort: PublicPlanSort` và `sortHrefs: Record<PublicPlanSort, string>`. Heading: `newest` → "Community itineraries" (giữ), `likes` → "Most liked itineraries". Cạnh heading (xuống dòng ở 390 px): `<nav aria-label="Sort itineraries">` hai link "Newest" / "Most liked", link đang chọn có `aria-current="page"` và kiểu nổi bật; link luôn bỏ `cursor`.
- Thông báo trống giữ như hiện có.

**Sửa `src/app/discover/page.tsx`:** thêm `sort: raw.sort` vào parse; `nextHref` truyền `sort: filters.sort`; dựng `sortHrefs` từ bộ lọc hiện tại (`q`, `destination`, `durationDays`) với `sort` tương ứng; truyền `sort={filters.sort}`. `PublicPlanFilters` (nút gỡ bộ lọc) giữ `sort` hiện tại trong href nếu là `likes` (sửa chỗ dựng href trong component nếu cần).

### 4.12 Quyền và riêng tư

- Bình luận và tên tác giả bình luận **công khai**. `avatarSeed` là băm một chiều, không lộ `userId`. Không trả `User.image`, email, `authorId`.
- `likedByMe`, `isMine`, `canDelete` chỉ tính cho chính người xem; không có API trả danh sách ai đã like.
- Không trả IP, User-Agent, `viewerKey`. `POST /views` luôn `204`.
- Mọi route ghi: same-origin, `ACTIVE`, khóa `User` rồi `PublicPlan`.

## 5. Rủi ro

| Rủi ro | Mức | Xử lý |
|---|---|---|
| Spam like/bình luận | Trung bình | Chỉ ACTIVE, rate limit B-D6; tác giả plan xóa được; xử lý tay theo runbook (không có Báo cáo) |
| Bình luận xấu trên plan mà tác giả không còn hoạt động | Thấp (20–30 người dùng) | Owner xóa mềm bằng SQL theo runbook (O2 viết) |
| Thông tin cá nhân trong bình luận | Trung bình | Dòng nhắc B-D9; xóa được; văn bản thuần |
| Migration trên Neon production | Trung bình | Chỉ thêm; `migrate deploy` bằng `DATABASE_URL_UNPOOLED`, **chỉ khi user đồng ý**; migration trước code |
| `migrate diff` sinh lệnh DROP index có sẵn | Trung bình | §4.2 bước 2: xóa mọi dòng DROP; V1 kiểm file không có `DROP` |
| Bot/tự tải lại thổi phồng lượt xem | Thấp | Dedupe theo ngày, bỏ bot và tác giả, rate limit |
| Deadlock giữa like/bình luận và ban | Thấp | Thứ tự khóa cố định `User` → `PublicPlan` |
| `updatedAt` của plan đổi khi like | Thấp | Chỉ SQL thô cho bộ đếm; test kiểm |
| Lặp/lệch khi sắp theo like | Thấp | Chấp nhận (B-D7), ghi docs |
| Máy dev quá tải (đã crash) | Trung bình | Một việc nặng một lúc; `--maxWorkers=2`; chỉ một task dùng DB test |

## 6. Task DAG, nhánh và sở hữu file

```text
(Đợt A đã lên main) → O1 → B1 → B2 → F1 → F2 → V1 → O2 (+ migrate Neon khi user đồng ý) → user push
```

- Một nhánh `wave-b/wb` từ `main` (sau khi `wa-f/integration` đã merge và push), một worktree `D:/tripshare-worktrees/wave-b`. Các task chạy **tuần tự** trên nhánh này, mỗi task một hoặc vài commit có tiền tố `feat(wb-<id>)`; không cần worktree riêng vì không chạy song song. User chép env vào worktree trước O1.
- Sở hữu (mỗi task chỉ sửa file của mình; danh sách đầy đủ trong `docs/agents/tasks/wb-contracts.md`):
  - **O1:** `prisma/schema.prisma`, migration mới, `src/generated/**` (sinh), `community/domain/{engagement.ts,engagement.test.ts,validation.ts,cursor.ts,dto.ts}` + test domain, `src/shared/http/rate-limit.ts`, placeholder trong `public-plan-service.ts`, fixture trong 2 file test UI.
  - **B1:** `community/server/public-plan-engagement-service.ts` (+ test), `public-plan-service.ts`, 1 dòng trong `community/server.ts`, routes `like`, `views`, list, detail (+ `route.test.ts` nếu có mẫu), `src/test/integration/public-plan-engagement.integration.test.ts`.
  - **B2:** `community/server/public-plan-comment-service.ts` (+ test), 1 dòng trong `community/server.ts`, routes `comments/**`, `src/test/integration/public-plan-comment.integration.test.ts`.
  - **F1:** `community/ui/engagement/**`, `community/ui/detail/public-plan-detail.tsx` (+ test), `src/app/plans/[publicPlanId]/page.tsx`, `src/test/e2e/engagement-flow.spec.ts`.
  - **F2:** `community/ui/explore/discover.tsx` (+ test), `src/app/discover/page.tsx` (+ `page.test.tsx`).
  - **O2:** docs (§9).
- Dừng và hỏi Orchestrator/user khi: cần đổi hợp đồng §4.1–§4.6; cần dependency mới; cần sửa file ngoài danh sách; gặp hành vi Next.js 16 khác docs trong `node_modules/next/dist/docs/`.

## 7. Kế hoạch kiểm thử

Lệnh chung: `corepack pnpm typecheck`, `corepack pnpm lint`, `corepack pnpm format:check`, `corepack pnpm exec vitest run --config vitest.config.mts --maxWorkers=2`, `node scripts/check-client-boundary.mjs`, `rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips` (phải 1/1). Integration chỉ chạy file của mình: `corepack pnpm exec vitest run --config vitest.integration.config.mts <file>` sau `node scripts/check-test-db.mjs`.

**O1:** unit §4.3–§4.5; toàn bộ unit cũ xanh; migration (a)(b)(c) §4.2; `corepack pnpm build` với env của worktree.

**B1 — `src/test/integration/public-plan-engagement.integration.test.ts`** (gọi route thật cho các ca quyền, gọi service cho ca dữ liệu):

1. Like route: khách → 401 `AUTH_REQUIRED`; thiếu/sai `origin` → 403 `INVALID_ORIGIN`; user `DELETED`/`BANNED` → 403 `ACCOUNT_DISABLED`; plan không tồn tại và plan `UNPUBLISHED` → 404 `PUBLIC_PLAN_NOT_FOUND` (cả PUT và DELETE).
2. PUT → `{ liked: true, likeCount: 1 }`; PUT lần 2 → vẫn 1, chỉ 1 hàng; DELETE → 0; DELETE lần 2 → 0.
3. 20 user like đồng thời (`Promise.all`) → `likeCount = 20 = count(hàng)`; 10 like + 10 unlike xen kẽ của cùng tập user → `likeCount = count(hàng)`.
4. `updatedAt` của `PublicPlan` không đổi sau like/unlike/view.
5. Người like bị `softDeleteUser` và người like bị `banUser` → `likeCount` và hàng giữ nguyên.
6. Gỡ công khai rồi đăng lại (`unpublishPlan` / `publishPlan` như test hiện có) → `likeCount`, `viewCount` giữ nguyên.
7. Views: lượt đầu tính (`viewCount` 1); cùng viewer cùng ngày → không tính; cùng viewer `now` ngày hôm sau → tính; tác giả → không tính; UA bot và UA rỗng → không tính, không có hàng; hai khách khác IP → 2; cùng IP khác UA → 2; plan `UNPUBLISHED`/không tồn tại → route 204, không đổi gì; route luôn trả 204 không body; vượt `publicPlanView` (giảm giới hạn bằng cách gọi 121 lần với cùng subject, hoặc chèn sẵn bucket) → 204, không tính. Dọn: chèn hàng `day` = 3 ngày trước, gọi với `Math.random` mock trả 0 → hàng cũ bị xóa, hàng hôm nay còn.
8. List: `engagement` đúng cho 3 plan (bình luận đã xóa mềm không tính; tác giả bị ban không tính; tác giả `DELETED` có tính; clone qua `clonePublicPlan` hoặc chèn Trip có `sourcePublicPlanId` → `cloneCount`); plan không có gì → 0/0/0/0.
9. `sort=likes`: thứ tự `likeCount DESC, id DESC` (có hòa); phân trang `limit=2` qua 5 plan không trùng/không sót; cursor v1 với `sort=likes` → 400 `INVALID_CURSOR`; cursor likes với `sort=newest` → 400; `sort=popular` → 400 `VALIDATION_ERROR`. Các test list cũ (`public-plan.integration.test.ts`) vẫn xanh không sửa ngoài fixture.
10. Detail: `likedByMe` `null` (khách), `false`, `true`; route detail với `authMock` tương ứng.

**B2 — `src/test/integration/public-plan-comment.integration.test.ts`:**

1. GET khách đọc được; plan không tồn tại/`UNPUBLISHED` → 404 `PUBLIC_PLAN_NOT_FOUND`; cursor hỏng → 400 `INVALID_CURSOR`; `limit=51` → 400.
2. Thứ tự mới nhất trước (đặt `createdAt` khác nhau bằng SQL); phân trang `limit=2` qua 5 bình luận không trùng/không sót, có hòa `createdAt` thì theo `id DESC`.
3. Ẩn: bình luận `deletedAt` không hiện; tác giả `BANNED` không hiện, đặt lại `ACTIVE` bằng SQL thì hiện lại; tác giả `DELETED` hiện "Deleted user", `deleted: true`; `name` null → "Traveler".
4. `avatarSeed`: 16 ký tự hex, khác `userId`, ổn định giữa hai lần đọc, khác nhau giữa hai user. DTO không có khóa `authorId`/`email`/`image` (kiểm `Object.keys`).
5. Cờ: khách `isMine=false, canDelete=false`; tác giả bình luận `true/true`; tác giả plan với bình luận người khác `false/true`; người khác `false/false`.
6. POST: khách 401; origin sai 403; `DELETED`/`BANNED` 403 `ACCOUNT_DISABLED`; plan `UNPUBLISHED` 404; `""`, `"   "`, 1001 ký tự, trường lạ → 400 `VALIDATION_ERROR`; không phải JSON → 400 `INVALID_JSON`; thành công 201, `content` đã trim, `isMine/canDelete` true; lần thứ 11 trong giờ → 429 `RATE_LIMITED` có header `Retry-After`.
7. DELETE: tác giả bình luận → 204; tác giả plan xóa bình luận người khác → 204; người khác → 403 `FORBIDDEN`; `commentId` thuộc plan khác → 404 `COMMENT_NOT_FOUND`; xóa lần 2 → 204; sau xóa hàng **vẫn còn** với `deletedAt` và `content` nguyên vẹn; list không còn nó; `engagement.commentCount` của list giảm 1.
8. CHECK DB: `INSERT` thô `content = ''` và `content` 1001 ký tự → lỗi constraint.

**F1 — unit component (Testing Library, colocated):** `like-button.test.tsx` (khách: link đúng `callbackUrl`; bấm: lạc quan rồi lấy số từ server; lỗi: hoàn tác + `toast.error`; `aria-pressed`; bấm hai lần khi đang chờ chỉ gửi 1 request); `view-tracker.test.tsx` (render trong `React.StrictMode` → `fetch` 1 lần, `keepalive: true`, method POST); `comments-section.test.tsx` (danh sách, "Deleted user" kiểu riêng, trống, khách thấy link đăng nhập và không có textarea, đăng → chèn đầu + xóa ô + count+1, 429 → thông báo inline, bộ đếm ký tự, xóa có xác nhận → bỏ mục + count−1, Load more nối cuối, lỗi Load more → Try again); cập nhật `public-plan-detail.test.tsx`.
**F1 — E2E `src/test/e2e/engagement-flow.spec.ts`:** seed plan công khai của A bằng `pg` (như `community-flow.spec.ts`); B đăng ký/đăng nhập, mở plan → like (nút thành "Liked", số 1), bình luận "Great food stops!", tải lại → vẫn liked, bình luận còn, lượt xem 1 (B xem); A đăng nhập, xóa bình luận của B (xác nhận) → mất; khách (context mới) thấy số like 1, "Sign in to comment", không có textarea; Explore hiện "1 like" trên thẻ. Timeout ≥ 180 s như các spec dài.

**F2 — unit:** `discover.test.tsx` (hàng số đếm với nhãn `sr-only` chính xác; `buildDiscoverHref` với `sort` likes/newest và thứ tự tham số; link sắp xếp có `aria-current`, bỏ `cursor`; heading đổi theo sort); `src/app/discover/page.test.tsx` (`sort=likes` truyền vào service; `sort` sai → trạng thái bộ lọc không hợp lệ; `nextHref` giữ `sort`).

**V1 (verifier):** đọc diff `main..wave-b/wb` theo §4 và contracts; gate đầy đủ (`gates full` + `gates integration`), toàn bộ E2E (một lần, tuần tự), kiểm `rg "WB-B1 replaces" src` = 0, migration không có `DROP`, không có field riêng tư trong DTO; ảnh chụp trang chi tiết và Explore ở 1440 và 390, sáng và tối; bàn phím (Tab tới Like, form, Delete, dialog).

## 8. Triển khai production

1. User đồng ý → `prisma migrate deploy` lên Neon bằng `DATABASE_URL_UNPOOLED` theo `docs/release-runbook.md` (migration chỉ thêm), **trước** khi code mới deploy.
2. Merge `wave-b/wb` vào `main`; user push; Vercel deploy.
3. Smoke trên `https://www.tripshare.tech`: like/bỏ like, bình luận, xóa (tác giả bình luận và tác giả plan), số đếm trên Explore, "Most liked", lượt xem tăng 1 khi mở bằng tài khoản khác.
4. Rollback: quay code trên Vercel; không cần hoàn tác migration.

## 9. O2 — docs cần sửa

- `docs/01-overview-final.md` (dòng 7, 114): likes và public comments thuộc phạm vi (Đợt B); follow/feed/chat vẫn ngoài.
- `docs/02-erd-final.md`: 3 bảng, 2 cột, 2 index mới; sửa câu "Likes, public comments … không thuộc v1"; quyết định xóa mềm bình luận.
- `docs/03-api-routes.md`: mục 11 (public plans) thêm 5 route mới + `sort`, `engagement`, `likedByMe`; bảng tổng hợp "Community"; mục 13 "Không có update comment" áp dụng cho cả bình luận plan; không có route báo cáo.
- `docs/04-auth-permissions.md`: ma trận quyền like/bình luận/xóa; ẩn bình luận của tài khoản bị cấm.
- `docs/05-services.md`: 2 service mới, thứ tự khóa `User` → `PublicPlan`.
- `docs/09-testing-strategy.md`, `docs/10-deployment.md` (migration), `docs/13-ui-ux-spec.md` (Like, stats, comments, sort).
- `docs/auth-account-lifecycle-runbook.md`: ảnh hưởng tới like/bình luận khi xóa/cấm; SQL xóa mềm hoặc khôi phục một bình luận bằng tay.
- `docs/release-runbook.md`: bước migrate của Đợt B.

## 10. Kết quả thực hiện

Nhánh `wave-b/wb` (worktree `D:/tripshare-worktrees/wave-b`), từ `main` @ `b4b8a58`. Thực hiện tuần tự bởi một agent (Sonnet 5.5), V1 do agent `verifier` độc lập.

| Task | Commit | Kết quả (lệnh đã chạy) |
|---|---|---|
| O1 | `b89a336`, `68db759` | Migration SQL viết tay từ §4.2 (lệnh `prisma migrate diff` không in gì khi chạy không có env; sau đó `migrate diff` từ DB đã deploy sang `schema.prisma` với `--exit-code` trả 0 = không lệch). Trên schema tạm trong `tripshare_test`: (a) DB trống áp 10/10; (b) 9 migration cũ + dữ liệu, rồi áp migration mới: 10/10, hàng cũ còn, `likeCount = viewCount = 0`; 5 ràng buộc CHECK từ chối đúng (`likeCount`/`viewCount` âm, nội dung rỗng/trắng/1001 ký tự), 1000 ký tự được nhận. Áp lên `tripshare_test` (`migrate status`: up to date). `corepack pnpm build` pass. Unit 710/710 |
| B1 | `8b3d568` | `public-plan-engagement.integration.test.ts` 17/17; `public-plan.integration` 20/20, `clone-plan.integration` pass |
| B2 | `f797955` | `public-plan-comment.integration.test.ts` 15/15 |
| F1 | `b47446d` | Unit `community/ui` 121/121 khi đó; E2E `engagement-flow`, `community-flow`, `publication-flow` pass |
| F2 | `57860e3` | Unit 736/736 toàn repo; E2E `engagement-flow` (có phần Explore) pass |
| V1 | báo cáo của `verifier` | **PASS**, 0 Blocker, 0 Major, 4 Minor. Gate: typecheck, lint, format, unit 736/736, boundary 51 file 0 leak, ngoại lệ import 1/1, `git diff --check`, `build`, integration 15 file 183/183 (lần đầu 1 file `date-change` timeout 60 s do gọi Liveblocks thật, chạy lại riêng 11/11 và cả suite 183/183), E2E 16/16 |
| Sửa 4 Minor | `8622fed` | Focus về tiêu đề sau khi xóa bình luận (+ test); nhãn nút Like cố định "Like this itinerary, N likes" và `aria-pressed` mang trạng thái (**lệch có chủ đích so với §4.10**, theo đề xuất của verifier); đổi câu CTA Explore thành "…trip comments stay private" và nút sắp xếp cao 44 px; test republish dùng `publishPlan` thật. Sau đó: unit community 278/278, integration engagement 17/17, E2E `engagement-flow` pass |

Ảnh chụp 1440 và 390, sáng và tối (chế độ tối bật bằng `localStorage["tripshare-theme"]="dark"`), trang chi tiết và Explore: bố cục đúng, từ dài tự xuống dòng, không tràn. Cảnh báo hydration trong console khi chụp là do Playwright chèn `caret-color` vào ô nhập, không phải lỗi app.

**Sau V1 (2026-11-02):** user áp migration lên Neon (tạo branch backup trước), push và smoke test trên production: ổn. Thêm theo yêu cầu user: nút lọc dạng biểu tượng cho sắp xếp (thay hai nút), Create account mỗi ô một hàng với nút ở đáy khung, Plan with AI không lưu bản nháp, script seed số liệu mẫu có integration test 8/8.

**Chưa kiểm khi viết V1 (một phần đã được user xác nhận sau đó):** migration trên Neon production; hành vi trên production; điều hướng bàn phím bằng trình duyệt thật (chỉ đọc code); chạy lại toàn bộ integration/E2E sau 4 sửa Minor (chỉ các file liên quan).

**Còn mở:** chốt thời điểm migrate Neon; smoke §8; xóa tài khoản vẫn chỉ qua runbook (không có route người dùng); backlog xóa `name`/`image` khi xóa tài khoản.
