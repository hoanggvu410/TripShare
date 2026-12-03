import { spawnSync } from "node:child_process";

import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.test.local", quiet: true });

const databaseUrl = process.env.DATABASE_URL_TEST;
if (!databaseUrl) throw new Error("DATABASE_URL_TEST is required.");
const url = new URL(databaseUrl);
if (url.pathname !== "/tripshare_test") {
  throw new Error("Migration verification requires tripshare_test.");
}

/** Chạy migration và kiểm tra kết quả trên database test. */
function migrate(targetUrl, label) {
  process.stdout.write(`Verifying ${label} migration on tripshare_test...\n`);
  const result = spawnSync(
    process.env.ComSpec ?? "cmd.exe",
    ["/d", "/s", "/c", "corepack pnpm exec prisma migrate deploy"],
    {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "test", DATABASE_URL_TEST: targetUrl },
      stdio: "inherit",
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label} migration failed.`);
}

const freshUrl = new URL(url);
freshUrl.searchParams.set("schema", "m5_fresh_20261003");
const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
try {
  await client.query('CREATE SCHEMA IF NOT EXISTS "m5_fresh_20261003"');
} finally {
  await client.end();
}
migrate(freshUrl.toString(), "fresh 001-005");
migrate(url.toString(), "existing 004-005");
