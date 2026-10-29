import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test } from "@playwright/test";
import { Client } from "pg";

interface CapturedEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
}

const captureFile = path.resolve(process.cwd(), ".tripshare/e2e-auth-emails.jsonl");

async function findCapturedEmail(
  to: string,
  kind: CapturedEmail["kind"],
): Promise<CapturedEmail | null> {
  try {
    const contents = await readFile(captureFile, "utf8");
    const messages = contents
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as CapturedEmail);
    return messages.reverse().find((message) => message.to === to && message.kind === kind) ?? null;
  } catch {
    return null;
  }
}

async function waitForCapturedEmail(to: string, kind: CapturedEmail["kind"]) {
  let captured: CapturedEmail | null = null;
  await expect
    .poll(async () => {
      captured = await findCapturedEmail(to, kind);
      return captured !== null;
    })
    .toBe(true);
  return captured!;
}

async function banUserByEmail(email: string) {
  const connectionString = process.env.DATABASE_URL_TEST;
  if (!connectionString) throw new Error("DATABASE_URL_TEST is required for E2E tests.");
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<{ id: string }>(
      'SELECT "id" FROM "User" WHERE "email" = $1 FOR UPDATE',
      [email],
    );
    const userId = result.rows[0]?.id;
    if (!userId) throw new Error("E2E user was not found.");
    await client.query(
      'UPDATE "AuthToken" SET "usedAt" = NOW() WHERE "userId" = $1 AND "usedAt" IS NULL',
      [userId],
    );
    await client.query('UPDATE "User" SET "status" = \'BANNED\' WHERE "id" = $1', [userId]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

async function emailVerifiedAt(email: string) {
  const connectionString = process.env.DATABASE_URL_TEST;
  if (!connectionString) throw new Error("DATABASE_URL_TEST is required for E2E tests.");
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query<{ emailVerified: Date | null }>(
      'SELECT "emailVerified" FROM "User" WHERE "email" = $1',
      [email],
    );
    return result.rows[0]?.emailVerified ?? null;
  } finally {
    await client.end();
  }
}

test("registers, verifies, signs in, recovers password, and enforces account state", async ({
  browser,
  page,
}) => {
  // The longest auth journey; every /login also renders the landing page behind the popup.
  // Never below the CI default (120 s in playwright.config.ts): at 60 s the CI dev server ran out
  // of time mid-test (first visits compile routes) and the last navigation was aborted.
  test.setTimeout(180_000);
  const email = "linh.e2e@example.com";
  const originalPassword = "original-password";
  const newPassword = "replacement-password";

  await page.goto("/register");
  await page.getByLabel("Your name").fill("Linh");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(originalPassword);
  await page.getByLabel("Confirm password", { exact: true }).fill(originalPassword);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  const verificationEmail = await waitForCapturedEmail(email, "email-verification");
  await page.goto(verificationEmail.link);
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  expect(await emailVerifiedAt(email)).toBeNull();
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(page.getByText("Email verified. Sign in to continue.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("definitely-wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("dialog").getByText("Email or password is incorrect.")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(originalPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Where to next/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Explore" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Archive" })).toHaveCount(0);

  await page.getByRole("link", { name: "Open Linh's profile" }).click();
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await page
    .getByRole("radiogroup", { name: "Appearance" })
    .getByRole("radio", { name: "Dark" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Open Linh's profile" })).toHaveCount(0);
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

  await page.goto("/register");
  await page.getByLabel("Your name").fill("Linh Again");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(originalPassword);
  await page.getByLabel("Confirm password", { exact: true }).fill(originalPassword);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("dialog").getByText("This email can't be used to create an account."),
  ).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await expect(page.getByRole("link", { name: "Resend verification email" })).toBeVisible();

  await page.goto("/login");

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(originalPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Where to next/ })).toBeVisible();

  const forgotResponse = await page.request.post("/api/v1/auth/forgot-password", {
    data: { email },
  });
  expect(forgotResponse.status()).toBe(202);
  const resetEmail = await waitForCapturedEmail(email, "password-reset");

  const resetContext = await browser.newContext();
  const resetPage = await resetContext.newPage();
  await resetPage.goto(resetEmail.link);
  await resetPage.getByLabel("New password").fill(newPassword);
  await resetPage.getByRole("button", { name: "Reset password" }).click();
  await expect(
    resetPage.getByText("Password reset. Sign in with your new password."),
  ).toBeVisible();
  await resetPage.getByLabel("Email").fill(email);
  await resetPage.getByLabel("Password", { exact: true }).fill(newPassword);
  await resetPage.getByRole("button", { name: "Sign in" }).click();
  await expect(resetPage.getByRole("heading", { name: /Where to next/ })).toBeVisible();
  await resetContext.close();

  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();

  await banUserByEmail(email);
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("keeps provider and invalid-token errors friendly and allowlisted", async ({ page }) => {
  await page.goto("/login?error=RawProviderSecret%3Ado-not-render");
  await expect(page.getByRole("alert")).toContainText(
    "Google sign-in was cancelled or could not be completed.",
  );
  await expect(page.getByText(/RawProviderSecret/)).toHaveCount(0);

  await page.goto(`/verify-email?token=${"a".repeat(43)}`);
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(
    page
      .getByRole("main")
      .getByText("This verification link is invalid or expired. Request a new link."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Request a new link" })).toBeVisible();
});

test("keeps the auth shell responsive without unfinished navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Explore" })).toHaveCount(0);
  const hasPageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasPageOverflow).toBe(false);
});

// Light is the default whatever the device prefers; dark only after the person picks it.
for (const theme of [
  { name: "light", colorScheme: "light" as const, saved: null, background: "rgb(255, 249, 246)" },
  {
    name: "light on a dark device",
    colorScheme: "dark" as const,
    saved: null,
    background: "rgb(255, 249, 246)",
  },
  { name: "dark", colorScheme: "light" as const, saved: "dark", background: "rgb(19, 27, 45)" },
]) {
  test(`renders semantic tokens in ${theme.name} mode without hydration errors`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ colorScheme: theme.colorScheme });
    if (theme.saved) {
      await context.addInitScript((value) => {
        localStorage.setItem("tripshare-theme", value);
      }, theme.saved);
    }
    const page = await context.newPage();
    const runtimeErrors: string[] = [];

    page.on("pageerror", (error) => runtimeErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") runtimeErrors.push(message.text());
    });

    await page.goto("/login");
    const backgroundColor = await page.locator("html").evaluate((element) => {
      return getComputedStyle(element).backgroundColor;
    });

    expect(backgroundColor).toBe(theme.background);
    expect(runtimeErrors).toEqual([]);
    await context.close();
  });
}
