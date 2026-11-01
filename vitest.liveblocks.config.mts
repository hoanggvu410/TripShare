import { config as loadEnvironmentFile } from "dotenv";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.env.NODE_ENV = "test";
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
    include: ["src/test/provider/**/*.provider.test.ts"],
    // Real AI provider + geocoder calls; has its own config (vitest.ai-eval.config.mts).
    exclude: ["src/test/provider/plan-draft-eval.provider.test.ts"],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 240_000,
    hookTimeout: 240_000,
  },
});
