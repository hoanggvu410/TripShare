// Prints only the host and database name that integration/E2E tests will use, and fails unless the
// database is the local test database. Never prints credentials or the connection string.
// Usage: node scripts/check-test-db.mjs
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";

const envFile = fileURLToPath(new URL("../.env.test.local", import.meta.url));
const { parsed } = dotenv.config({ path: envFile, processEnv: {}, quiet: true });
const raw = parsed?.DATABASE_URL_TEST;
if (!raw) {
  console.error("DATABASE_URL_TEST is not set in the test env file.");
  process.exit(1);
}

const url = new URL(raw);
const database = url.pathname.replace(/^\//, "");
const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
console.log(`test database: host=${url.hostname} db=${database}`);

if (database !== "tripshare_test" || !localHosts.has(url.hostname)) {
  console.error("Refusing: integration/E2E must target the local tripshare_test database.");
  process.exit(1);
}
