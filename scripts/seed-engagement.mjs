// Seeds starting likes, views and comments for the PUBLISHED public plans (Wave B follow-up), so
// Explore does not open empty. The numbers are real data from here on: likes are real
// PublicPlanLike rows, comments are real PublicPlanComment rows, and viewCount is the stored
// counter, so everything keeps counting from the seeded values and a real person's like or
// comment simply adds one.
//
//   node scripts/seed-engagement.mjs --dry-run
//   node scripts/seed-engagement.mjs --confirm=<database name>
//   node scripts/seed-engagement.mjs --confirm=<database name> --author-email=<email>   one author
//   node scripts/seed-engagement.mjs --confirm=<database name> --remove                 undo likes+comments
//
// DATABASE_URL comes from the environment (falls back to .env.local). Writes need --confirm with
// the exact database name. A plan that already has seeded engagement is skipped, so re-running
// never doubles it. The seeded travelers are ordinary ACTIVE users with unusable
// `@tripshare.invalid` emails and no password: they can never sign in.
//
// `--remove` deletes the seeded likes and comments and recomputes `likeCount`. It cannot take the
// seeded views back (viewCount is a plain counter), so those stay.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import pg from "pg";

export const SEED_USER_PREFIX = "seed-traveler-";
const SEED_EMAIL_DOMAIN = "tripshare.invalid";

export const SEED_TRAVELERS = [
  "Lan Phạm",
  "Minh Lê",
  "Hà Nguyễn",
  "Tuấn Trần",
  "Mai Võ",
  "Khoa Đặng",
  "Thu Hoàng",
  "Nam Bùi",
  "Linh Đỗ",
  "Quân Phan",
  "Trang Vũ",
  "Huy Ngô",
  "Yến Dương",
  "Sơn Lý",
  "Chi Trịnh",
  "Bảo Hồ",
  "Ngọc Lâm",
  "Đạt Mai",
  "An Tạ",
  "Vy Cao",
  "Phúc Đinh",
  "Hạnh Chu",
  "Long Kiều",
  "My Tô",
  "Dũng Lương",
  "Oanh Văn",
  "Tín Hà",
  "Xuân Thái",
  "Hiếu La",
  "Nhung Mạc",
];

export const SEED_COMMENTS = [
  "Used this for our own trip and it worked really well. Go early, the mornings are lovely.",
  "Saved! The order of the stops makes sense, not too much backtracking.",
  "Great pacing. We swapped one stop for a cafe and it was still perfect.",
  "Do you think this works in the rainy season?",
  "The food stops are the best part. Don't skip them.",
  "Cloned it for next month with two friends. Thanks for sharing!",
  "Would add a bit more time for the first day, otherwise spot on.",
  "Exactly the kind of plan I was looking for.",
  "Booked based on this. Fingers crossed for good weather!",
  "Nice and realistic, not one of those plans that squeeze in ten places a day.",
  "The map view helped a lot to see how close everything is.",
  "Did this last year, can confirm the views are worth the early start.",
];

/** Small deterministic generator (mulberry32) so the same plan always gets the same numbers. */
/** Tạo bộ sinh số ngẫu nhiên cố định theo chuỗi gốc. */
export function seededRandom(seed) {
  let state = 0;
  for (const char of seed) state = (Math.imul(state, 31) + char.codePointAt(0)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lấy số nguyên ngẫu nhiên trong khoảng min đến max. */
function between(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** The starting numbers for one plan: deterministic from its id. */
/** Tính số like, view, bình luận ban đầu cho một plan công khai. */
export function engagementFor(publicPlanId) {
  const random = seededRandom(publicPlanId);
  const likes = between(random, 6, SEED_TRAVELERS.length);
  const views = likes * between(random, 9, 22) + between(random, 0, 40);
  const comments = between(random, 2, 5);
  return { likes, views, comments };
}

/** Tạo id cho người dùng giả (traveler) theo số thứ tự. */
function travelerId(index) {
  return `${SEED_USER_PREFIX}${String(index + 1).padStart(2, "0")}`;
}

/** Picks `count` distinct traveler indexes, deterministic from the plan id. */
/** Chọn ngẫu nhiên một số traveler không trùng nhau. */
function pickTravelers(random, count) {
  const indexes = SEED_TRAVELERS.map((_, index) => index);
  for (let index = indexes.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [indexes[index], indexes[swap]] = [indexes[swap], indexes[index]];
  }
  return indexes.slice(0, count);
}

/** Tạo các tài khoản traveler giả nếu chưa có. */
async function ensureTravelers(client) {
  for (const [index, name] of SEED_TRAVELERS.entries()) {
    await client.query(
      `INSERT INTO "User" (id, name, email, status, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 'ACTIVE', now(), now())
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, "updatedAt" = now()`,
      [travelerId(index), name, `${travelerId(index)}@${SEED_EMAIL_DOMAIN}`],
    );
  }
}

/** Lấy các plan công khai cần thêm tương tác mẫu. */
async function targetPlans(client, authorEmail) {
  const result = await client.query(
    `SELECT p.id, p."publishedAt"
     FROM "PublicPlan" AS p
     JOIN "User" AS u ON u.id = p."authorId"
     WHERE p.status = 'PUBLISHED'
       AND ($1::text IS NULL OR u.email = $1)
     ORDER BY p."publishedAt" DESC, p.id DESC`,
    [authorEmail ?? null],
  );
  return result.rows;
}

/**
 * Adds the starting engagement to every PUBLISHED plan that has none seeded yet. Returns what was
 * written (or would be, with `dryRun`). `client` is a connected pg client.
 */
/** Thêm like, bình luận, lượt xem mẫu cho các plan đã đăng. */
export async function seedEngagement(
  client,
  { authorEmail, dryRun = false, now = new Date() } = {},
) {
  const plans = await targetPlans(client, authorEmail);
  const summary = [];
  if (!dryRun) {
    await client.query("BEGIN");
  }
  try {
    // No plan to seed means no travelers to create either.
    if (!dryRun && plans.length > 0) await ensureTravelers(client);
    for (const plan of plans) {
      const already = await client.query(
        `SELECT 1 FROM "PublicPlanLike" WHERE "publicPlanId" = $1 AND "userId" LIKE $2
         UNION ALL
         SELECT 1 FROM "PublicPlanComment" WHERE "publicPlanId" = $1 AND "authorId" LIKE $2
         LIMIT 1`,
        [plan.id, `${SEED_USER_PREFIX}%`],
      );
      if (already.rows.length > 0) {
        summary.push({ id: plan.id, skipped: true });
        continue;
      }

      const { likes, views, comments } = engagementFor(plan.id);
      const random = seededRandom(`${plan.id}:rows`);
      const likers = pickTravelers(random, likes);
      const commenters = pickTravelers(random, comments);
      summary.push({ id: plan.id, skipped: false, likes, views, comments });
      if (dryRun) continue;

      for (const index of likers) {
        await client.query(
          `INSERT INTO "PublicPlanLike" ("publicPlanId", "userId", "createdAt")
           VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [
            plan.id,
            travelerId(index),
            new Date(now.getTime() - between(random, 1, 20) * 3_600_000),
          ],
        );
      }
      for (const [position, index] of commenters.entries()) {
        // Spread over the days after publishing, oldest first, never in the future.
        const publishedAt = new Date(plan.publishedAt).getTime();
        const span = Math.max(now.getTime() - publishedAt, 3_600_000);
        const createdAt = new Date(publishedAt + ((position + 1) / (comments + 1)) * span);
        await client.query(
          `INSERT INTO "PublicPlanComment" (id, "publicPlanId", "authorId", content, "createdAt")
           VALUES ($1, $2, $3, $4, $5)`,
          [
            `${SEED_USER_PREFIX}c-${plan.id}-${position}`,
            plan.id,
            travelerId(index),
            SEED_COMMENTS[Math.floor(random() * SEED_COMMENTS.length)],
            createdAt,
          ],
        );
      }
      // The counters continue from here: likeCount equals the number of like rows, viewCount is
      // the stored counter (views keep no per-person rows beyond the daily dedupe window).
      await client.query(
        `UPDATE "PublicPlan"
         SET "likeCount" = (SELECT count(*) FROM "PublicPlanLike" WHERE "publicPlanId" = $1),
             "viewCount" = "viewCount" + $2
         WHERE id = $1`,
        [plan.id, views],
      );
    }
    if (!dryRun) await client.query("COMMIT");
  } catch (error) {
    if (!dryRun) await client.query("ROLLBACK");
    throw error;
  }
  return summary;
}

/** Deletes the seeded likes and comments and recomputes `likeCount` for the plans they touched. */
/** Xóa tương tác mẫu và tính lại số like. */
export async function removeSeededEngagement(client) {
  await client.query("BEGIN");
  try {
    const touched = await client.query(
      `SELECT DISTINCT "publicPlanId" AS id FROM "PublicPlanLike" WHERE "userId" LIKE $1
       UNION
       SELECT DISTINCT "publicPlanId" FROM "PublicPlanComment" WHERE "authorId" LIKE $1`,
      [`${SEED_USER_PREFIX}%`],
    );
    await client.query(`DELETE FROM "PublicPlanLike" WHERE "userId" LIKE $1`, [
      `${SEED_USER_PREFIX}%`,
    ]);
    await client.query(`DELETE FROM "PublicPlanComment" WHERE "authorId" LIKE $1`, [
      `${SEED_USER_PREFIX}%`,
    ]);
    for (const { id } of touched.rows) {
      await client.query(
        `UPDATE "PublicPlan"
         SET "likeCount" = (SELECT count(*) FROM "PublicPlanLike" WHERE "publicPlanId" = $1)
         WHERE id = $1`,
        [id],
      );
    }
    await client.query("COMMIT");
    return { plans: touched.rows.length };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

/** Lấy chuỗi kết nối database từ biến môi trường hoặc file cấu hình cục bộ. */
function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const localFile = new URL("../.env.local", import.meta.url);
  if (existsSync(localFile)) return dotenv.parse(readFileSync(localFile)).DATABASE_URL;
  return undefined;
}

/** Đọc giá trị của một tham số dòng lệnh dạng --ten=giá-trị. */
function option(name) {
  const argument = process.argv.find((value) => value.startsWith(`${name}=`));
  return argument ? argument.slice(name.length + 1) : undefined;
}

/** Chạy script thêm hoặc gỡ tương tác mẫu. */
async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const remove = process.argv.includes("--remove");
  const confirm = option("--confirm");
  const authorEmail = option("--author-email");
  const value = databaseUrl();
  if (!value) throw new Error("DATABASE_URL is not set.");

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("DATABASE_URL must be a PostgreSQL URL.");
  }
  const database = decodeURIComponent(url.pathname.slice(1));
  // Never print credentials: host and database name only.
  console.log(`Target: ${url.hostname}/${database}`);

  if (!dryRun && confirm !== database) {
    throw new Error(`Refusing to write: pass --confirm=${database} to change this database.`);
  }

  const client = new pg.Client({ connectionString: value });
  await client.connect();
  try {
    if (remove) {
      const result = await removeSeededEngagement(client);
      console.log(`Removed seeded likes and comments from ${result.plans} plans (views stay).`);
      return;
    }
    const summary = await seedEngagement(client, { authorEmail, dryRun });
    for (const row of summary) {
      console.log(
        row.skipped
          ? `  ${row.id}: already seeded, skipped`
          : `  ${row.id}: +${row.likes} likes, +${row.views} views, +${row.comments} comments`,
      );
    }
    const done = summary.filter((row) => !row.skipped).length;
    console.log(
      dryRun
        ? `Dry run: ${done} plans would be seeded; nothing written.`
        : `Seeded ${done} plans (${summary.length - done} already had seeded engagement).`,
    );
  } finally {
    await client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Unknown seed failure.");
    process.exitCode = 1;
  });
}
