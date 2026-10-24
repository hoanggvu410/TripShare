import { config as loadEnvironmentFile } from "dotenv";
import { defineConfig } from "prisma/config";

const isTestEnvironment = process.env.NODE_ENV === "test";

loadEnvironmentFile({
  path: isTestEnvironment ? ".env.test.local" : ".env.local",
  override: false,
  quiet: true,
});

// M9-B6: the Prisma CLI (migrate, db push) needs a direct connection; the app keeps the pooled
// DATABASE_URL through the pg adapter. On Neon, DATABASE_URL_UNPOOLED is the host without
// "-pooler". Locally both are the same database, so it stays optional.
const databaseUrl = isTestEnvironment
  ? process.env.DATABASE_URL_TEST
  : (process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
