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
  retries: process.env.CI ? 2 : 0,
  // Stop before the CI job limit (40 min) so the run still writes its report and traces.
  globalTimeout: process.env.CI ? 25 * 60_000 : undefined,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    // Keep evidence for every failure, locally (retries: 0) and in CI (uploaded as an artifact).
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "corepack pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: databaseUrl,
      DATABASE_URL_TEST: databaseUrl,
      AUTH_SECRET: authSecret,
      TRIP_INVITE_SECRET: tripInviteSecret,
      APP_URL: appUrl,
      AUTH_EMAIL_CAPTURE_FILE: ".tripshare/e2e-auth-emails.jsonl",
      // Many sign-ups come from one local IP; limits stay enforced in production.
      RATE_LIMIT_DISABLED: "1",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
