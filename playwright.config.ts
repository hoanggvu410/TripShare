import { defineConfig, devices } from "@playwright/test";
import { config as loadEnvironmentFile } from "dotenv";

loadEnvironmentFile({ path: ".env.test.local", override: false, quiet: true });

const databaseUrl = process.env.DATABASE_URL_TEST;
const authSecret = process.env.AUTH_SECRET;
const tripInviteSecret = process.env.TRIP_INVITE_SECRET;
const appUrl = process.env.APP_URL ?? "http://localhost:3000";

if (!databaseUrl || !authSecret || !tripInviteSecret) {
  throw new Error("Playwright requires DATABASE_URL_TEST, AUTH_SECRET, and TRIP_INVITE_SECRET.");
}

export default defineConfig({
  testDir: "./src/test/e2e",
  globalSetup: "./src/test/e2e/global-setup.ts",
  // Next's development server uses a single HMR channel. Running these shell
  // checks serially avoids test workers racing that channel during hydration.
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  // No retries: the specs register fixed accounts, so a retry collides with the first
  // attempt's users and only hides the real failure.
  retries: 0,
  // On CI the dev server compiles each route on first use; 30 s is too tight there.
  timeout: process.env.CI ? 120_000 : 30_000,
  // Stop before the CI job limit (40 min) so the run still writes its report and traces.
  globalTimeout: process.env.CI ? 25 * 60_000 : undefined,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  // On CI the dev server compiles each route on first use, on a slow shared runner: a client
  // navigation to a route that is still compiling has been seen pending for over 15 s.
  expect: { timeout: process.env.CI ? 30_000 : 5_000 },
  use: {
    baseURL: "http://localhost:3000",
    // Keep evidence for every failure, locally (retries: 0) and in CI (uploaded as an artifact).
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Same reason as expect.timeout: Playwright's own defaults are unlimited for actions and 0
    // for navigation, so only the test timeout would stop a hung request.
    actionTimeout: process.env.CI ? 45_000 : undefined,
    navigationTimeout: process.env.CI ? 60_000 : undefined,
  },
  webServer: {
    command: "corepack pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: false,
    timeout: 120_000,
    // next dev starts next-server in its own process group, so the default SIGKILL of the
    // group leaves it running and Playwright waits on its output until the global timeout.
    // SIGTERM lets next dev stop its child. Ignored on Windows.
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    env: {
      DATABASE_URL: databaseUrl,
      DATABASE_URL_TEST: databaseUrl,
      AUTH_SECRET: authSecret,
      TRIP_INVITE_SECRET: tripInviteSecret,
      APP_URL: appUrl,
      AUTH_EMAIL_CAPTURE_FILE: ".tripshare/e2e-auth-emails.jsonl",
      // Many sign-ups come from one local IP; limits stay enforced in production.
      RATE_LIMIT_DISABLED: "1",
      // AI-01: the plan-draft feature must be on for plan-draft.spec.ts, which stubs
      // POST /api/v1/plan-drafts in the browser. These override any real key in the local env
      // file; the closed port means an unstubbed call never reaches an AI provider (it would
      // still look up the destination on Photon first, then fail with 503).
      AI_API_KEY: "e2e-stub",
      AI_PROVIDER: "custom",
      AI_BASE_URL: "http://127.0.0.1:9/",
      AI_MODEL: "e2e-stub",
      // Wave D: photos go to .tripshare/photos, never to Vercel Blob (an empty token overrides any
      // real one in the local env file).
      PHOTO_STORAGE_DRIVER: "local",
      BLOB_READ_WRITE_TOKEN: "",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
