import { config as loadEnvironmentFile } from "dotenv";
import { defineConfig } from "prisma/config";

const isTestEnvironment = process.env.NODE_ENV === "test";

loadEnvironmentFile({
  path: isTestEnvironment ? ".env.test.local" : ".env.local",
  override: false,
  quiet: true,
});

const databaseUrl = isTestEnvironment ? process.env.DATABASE_URL_TEST : process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
