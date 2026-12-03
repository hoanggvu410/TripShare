// Finds trip photo files on Vercel Blob that no TripPhoto row points to (Wave D, plan 33 §4.6):
// left behind when a file delete failed after its row was removed, or by a crash between the upload
// and the insert. Reports by default; deleting needs --delete AND --confirm=<database name>.
//
//   node scripts/photo-orphans.mjs                                  report only
//   node scripts/photo-orphans.mjs --delete --confirm=<database>    delete the orphans
//   node scripts/photo-orphans.mjs --grace-minutes=30               skip files newer than 30 min
//
// DATABASE_URL and BLOB_READ_WRITE_TOKEN come from the shell environment (DATABASE_URL falls back
// to .env.local, like seed-engagement.mjs; the token is never read from a file). Files newer than
// the grace period (default 15 minutes) are never reported: an upload may still be inserting its
// row. Only pathnames under "trips/" are looked at.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { del, list } from "@vercel/blob";
import dotenv from "dotenv";
import pg from "pg";

export const PHOTO_PREFIX = "trips/";
export const DEFAULT_GRACE_MINUTES = 15;

/**
 * Blobs with no row, oldest first. `blobs` are `{ pathname, uploadedAt }` from Blob `list()`;
 * `rowKeys` are the TripPhoto.storageKey values. Pure.
 */
/** Tìm ảnh trên Blob không còn dòng nào trong database trỏ tới (ảnh mồ côi). */
export function findOrphans(
  blobs,
  rowKeys,
  { now = new Date(), graceMinutes = DEFAULT_GRACE_MINUTES } = {},
) {
  const known = new Set(rowKeys);
  const cutoff = now.getTime() - graceMinutes * 60_000;
  return blobs
    .filter((blob) => blob.pathname.startsWith(PHOTO_PREFIX))
    .filter((blob) => !known.has(blob.pathname))
    .filter((blob) => new Date(blob.uploadedAt).getTime() <= cutoff)
    .sort((a, b) => new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime());
}

/** Every blob under the photo prefix, following the cursor until there is no more. */
/** Liệt kê toàn bộ ảnh trên Blob, đi hết các trang kết quả. */
export async function listAllPhotoBlobs(listBlobs = list) {
  const blobs = [];
  let cursor;
  do {
    const page = await listBlobs({ prefix: PHOTO_PREFIX, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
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

/** Chạy script dọn ảnh mồ côi, chỉ xóa khi có --delete và xác nhận. */
async function main() {
  const doDelete = process.argv.includes("--delete");
  const confirm = option("--confirm");
  const graceMinutes = Number(option("--grace-minutes") ?? DEFAULT_GRACE_MINUTES);
  if (!Number.isFinite(graceMinutes) || graceMinutes < 0) throw new Error("Bad --grace-minutes.");
  const value = databaseUrl();
  if (!value) throw new Error("DATABASE_URL is not set.");
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is not set in the shell environment.");
  }

  const url = new URL(value);
  const database = decodeURIComponent(url.pathname.slice(1));
  // Never print credentials: host and database name only.
  console.log(`Target: ${url.hostname}/${database}`);
  if (doDelete && confirm !== database) {
    throw new Error(`Refusing to delete: pass --confirm=${database}.`);
  }

  const client = new pg.Client({ connectionString: value });
  await client.connect();
  try {
    const { rows } = await client.query('SELECT "storageKey" FROM "TripPhoto"');
    const blobs = await listAllPhotoBlobs();
    const orphans = findOrphans(
      blobs,
      rows.map((row) => row.storageKey),
      { graceMinutes },
    );
    console.log(
      `Blobs under ${PHOTO_PREFIX}: ${blobs.length}; rows: ${rows.length}; orphans: ${orphans.length}`,
    );
    for (const blob of orphans.slice(0, 20)) console.log(`  ${blob.pathname} (${blob.uploadedAt})`);
    if (orphans.length > 20) console.log(`  … and ${orphans.length - 20} more`);
    if (!doDelete) {
      console.log("Report only; nothing deleted.");
      return;
    }
    for (let index = 0; index < orphans.length; index += 100) {
      await del(orphans.slice(index, index + 100).map((blob) => blob.url));
    }
    console.log(`Deleted ${orphans.length} files.`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Unknown failure.");
    process.exitCode = 1;
  });
}
