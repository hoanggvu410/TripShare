// Runs `prisma migrate status` or `prisma migrate deploy` against the PRODUCTION Neon database
// (plan 41 L-D2). The connection string comes from DATABASE_URL_NEON_UNPOOLED in the local env file
// of --env-dir (default: this checkout); it is passed to Prisma only and never printed.
// Refuses anything that is not a direct (unpooled) Neon host.
// Usage: node scripts/migrate-production.mjs status|deploy [--env-dir <folder>]
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const [action, ...rest] = process.argv.slice(2);
if (action !== "status" && action !== "deploy") {
  console.error("Usage: node scripts/migrate-production.mjs status|deploy [--env-dir <folder>]");
  process.exit(2);
}
const envDirIndex = rest.indexOf("--env-dir");
const envDir = envDirIndex >= 0 ? path.resolve(rest[envDirIndex + 1] ?? "") : repoRoot;

// Đọc biến kết nối production từ file env cục bộ mà không đưa vào process.env của script.
function readProductionUrl() {
  const file = path.join(envDir, ".env.local");
  const { parsed } = dotenv.config({ path: file, processEnv: {}, quiet: true });
  return parsed?.DATABASE_URL_NEON_UNPOOLED;
}

const raw = readProductionUrl();
if (!raw) {
  console.error(`DATABASE_URL_NEON_UNPOOLED is not set in the local env file of ${envDir}.`);
  process.exit(1);
}

let url;
try {
  url = new URL(raw);
} catch {
  console.error("DATABASE_URL_NEON_UNPOOLED is not a valid URL.");
  process.exit(1);
}
const database = url.pathname.replace(/^\//, "");
console.log(
  `production target: neon=${url.hostname.endsWith(".neon.tech")} pooled=${url.hostname.includes("-pooler")} db=${database}`,
);
if (!url.hostname.endsWith(".neon.tech") || url.hostname.includes("-pooler")) {
  console.error("Refusing: the target must be a direct (unpooled) Neon host.");
  process.exit(1);
}

const result = spawnSync("corepack", ["pnpm", "exec", "prisma", "migrate", action], {
  cwd: repoRoot,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, NODE_ENV: "production", DATABASE_URL_UNPOOLED: raw, DATABASE_URL: raw },
});
process.exit(result.status ?? 1);
