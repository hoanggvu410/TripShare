import { config as loadEnvironmentFile } from "dotenv";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.env.NODE_ENV = "test";
// Suites register many users from one "IP"; rate-limit.integration.test.ts re-enables limits.
process.env.RATE_LIMIT_DISABLED ??= "1";
loadEnvironmentFile({ path: ".env.test.local", override: false, quiet: true });

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    testTimeout: 60_000,
    include: ["src/test/integration/**/*.integration.test.ts"],
    passWithNoTests: true,
    fileParallelism: false,
    sequence: {
      concurrent: false,
    },
  },
});
