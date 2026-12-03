import { readFile } from "node:fs/promises";
import path from "node:path";

import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.test.local", quiet: true });

const databaseUrl = process.env.DATABASE_URL_TEST;
if (!databaseUrl) throw new Error("DATABASE_URL_TEST is required.");
const url = new URL(databaseUrl);
if (decodeURIComponent(url.pathname) !== "/tripshare_test") {
  throw new Error("Migration verification requires exactly tripshare_test.");
}

const migrationsDirectory = path.resolve("prisma/migrations");
const migrations = [
  "20260927081616_init_auth",
  "20260927120000_trip_membership",
  "20260928100000_plan_foundation",
  "20261001000000_place_archive",
  "20261003000000_expense",
  "20261004000000_public_plan",
];
const schemas = {
  fresh: "m6_fresh_20261004",
  upgrade: "m6_upgrade_20261004",
};

/** Đặt tên bảng hoặc schema trong dấu ngoặc kép an toàn cho SQL. */
function quoteIdentifier(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

/** Đọc file SQL của một migration. */
async function migrationSql(name) {
  return readFile(path.join(migrationsDirectory, name, "migration.sql"), "utf8");
}

/** Xóa và tạo lại một schema database để thử migration. */
async function recreateSchema(client, schema) {
  const quoted = quoteIdentifier(schema);
  await client.query(`DROP SCHEMA IF EXISTS ${quoted} CASCADE`);
  await client.query(`CREATE SCHEMA ${quoted}`);
  await client.query(`SET search_path TO ${quoted}`);
}

/** Chạy lần lượt các migration được chỉ định. */
async function applyMigrations(client, names) {
  for (const name of names) {
    await client.query(await migrationSql(name));
  }
}

/** Chèn dữ liệu cũ (trước M6) để thử nâng cấp. */
async function seedPreM6Rows(client) {
  await client.query(`
    INSERT INTO "User" ("id", "email", "status", "createdAt", "updatedAt")
    VALUES ('upgrade-user', 'upgrade@example.invalid', 'ACTIVE', now(), now());
    INSERT INTO "Trip" (
      "id", "name", "destination", "startDate", "endDate", "currency",
      "planMode", "createdBy", "createdAt", "updatedAt"
    ) VALUES (
      'upgrade-trip', 'Upgrade Trip', 'Da Nang', DATE '2026-10-04', DATE '2026-10-05',
      'VND', 'EDIT', 'upgrade-user', now(), now()
    );
  `);
}

/** Kiểm tra cấu trúc và dữ liệu sau migration M6. */
async function assertM6Shape(client, schema, expectedTripId) {
  const table = await client.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name = 'PublicPlan'`,
    [schema],
  );
  if (table.rowCount !== 1) throw new Error(`${schema}: PublicPlan table is missing.`);

  const constraints = await client.query(
    `SELECT conname FROM pg_constraint
     WHERE connamespace = $1::regnamespace
       AND conname IN (
         'PublicPlan_durationDays_check',
         'PublicPlan_published_source_check',
         'Trip_source_lineage_check',
         'PublicPlan_sourceTripId_fkey',
         'PublicPlan_authorId_fkey',
         'Trip_sourcePublicPlanId_fkey',
         'Trip_sourceAuthorId_fkey'
       )`,
    [schema],
  );
  if (constraints.rowCount !== 7) throw new Error(`${schema}: M6 constraints are incomplete.`);

  const indexes = await client.query(
    `SELECT indexname FROM pg_indexes
     WHERE schemaname = $1
       AND indexname IN (
         'PublicPlan_sourceTripId_key',
         'PublicPlan_status_publishedAt_id_idx',
         'PublicPlan_status_destination_duration_publishedAt_id_idx',
         'PublicPlan_status_durationDays_publishedAt_id_idx',
         'PublicPlan_search_idx',
         'PublicPlan_authorId_status_idx'
       )`,
    [schema],
  );
  if (indexes.rowCount !== 6) throw new Error(`${schema}: M6 indexes are incomplete.`);

  if (expectedTripId) {
    const trip = await client.query(
      `SELECT "id", "sourcePublicPlanId", "sourceAuthorId", "sourceAuthorNameSnapshot"
       FROM "Trip" WHERE "id" = $1`,
      [expectedTripId],
    );
    if (
      trip.rowCount !== 1 ||
      trip.rows[0].sourcePublicPlanId !== null ||
      trip.rows[0].sourceAuthorId !== null ||
      trip.rows[0].sourceAuthorNameSnapshot !== null
    ) {
      throw new Error(`${schema}: pre-M6 Trip was not preserved with null lineage.`);
    }
  }
}

const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
try {
  await recreateSchema(client, schemas.fresh);
  await applyMigrations(client, migrations);
  await assertM6Shape(client, schemas.fresh);

  await recreateSchema(client, schemas.upgrade);
  await applyMigrations(client, migrations.slice(0, -1));
  await seedPreM6Rows(client);
  await applyMigrations(client, migrations.slice(-1));
  await assertM6Shape(client, schemas.upgrade, "upgrade-trip");

  process.stdout.write("M6 migration verification: fresh 001-006 PASS; upgrade 005-006 PASS.\n");
} finally {
  await client.end();
}
