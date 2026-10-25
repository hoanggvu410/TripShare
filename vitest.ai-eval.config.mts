// AI-01 E1 prompt evaluation (plan 29 §5.5). Real AI provider and Photon calls: run by hand only,
// on a free-tier key. Usage: AI_EVAL_MODELS=gemini-3.5-flash-lite,gemini-3.1-flash-lite \
//   corepack pnpm exec vitest run --config vitest.ai-eval.config.mts
import { config as loadEnvironmentFile } from "dotenv";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.env.NODE_ENV = "test";
// AI_* (and an optional GEOCODING_BASE_URL) come from the local app env file; never printed.
loadEnvironmentFile({ path: ".env.local", override: false, quiet: true });

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./src/test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/test/provider/plan-draft-eval.provider.test.ts"],
    fileParallelism: false,
    testTimeout: 60 * 60_000,
  },
});
