import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

// Plan 39 (Wave J): the EN | VI toggle changes the whole app, keeps the choice across a reload,
// and each locale stays its own page (the address bar never shows the locale).

interface CapturedEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
}

const captureFile = path.resolve(process.cwd(), ".tripshare/e2e-auth-emails.jsonl");

async function verificationLink(email: string) {
  let link: string | undefined;
  await expect
    .poll(async () => {
      try {
        const messages = (await readFile(captureFile, "utf8"))
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as CapturedEmail);
        link = messages
          .reverse()
          .find((item) => item.to === email && item.kind === "email-verification")?.link;
        return Boolean(link);
      } catch {
        return false;
      }
    })
    .toBe(true);
  return link!;
}

async function registerVerifyAndLogin(page: Page, name: string, email: string) {
  const password = "tripshare-password";
  await page.goto("/register");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.goto(await verificationLink(email));
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(page.getByText("Email verified. Sign in to continue.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Where to next/ })).toBeVisible();
}

async function switchTo(page: Page, locale: "EN" | "VI") {
  const select = page.getByRole("combobox", { name: /Language|Ngôn ngữ/ }).first();
  const target = locale === "VI" ? "vi" : "en";
  const reloaded = page.waitForEvent("load");
  // A choice made before hydration does nothing; the dropdown writes its cookie once it works, so
  // choose until that cookie is there, then wait for the page to reload.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await select.selectOption(target);
    const cookies = await page.context().cookies();
    if (cookies.some((cookie) => cookie.name === "tripshare-locale" && cookie.value === target)) {
      break;
    }
    await page.waitForTimeout(500);
  }
  await reloaded;
}

test("the language toggle switches the whole app, survives a reload and switches back", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const email = `locale-${Date.now()}@example.com`;

  // A static page first: English by default, then Vietnamese, with the same URL.
  await page.goto("/discover");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const origin = new URL(page.url()).origin;
  await switchTo(page, "VI");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page).toHaveURL(/\/discover$/);
  await expect(page.getByRole("link", { name: "Khám phá" }).first()).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await switchTo(page, "EN");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  // Sign in (English forms), build a small trip through the API, then use the app in Vietnamese.
  await registerVerifyAndLogin(page, "Linh Nguyễn", email);
  const trip = await (
    await page.request.post("/api/v1/trips", {
      headers: { origin },
      data: {
        name: "Hà Nội 2 ngày",
        destination: "Hà Nội",
        startDate: "2028-03-10",
        endDate: "2028-03-11",
        currency: "VND",
      },
    })
  ).json();
  const tripId: string = trip.id;

  // Signed in, the language dropdown lives in Settings on the profile page.
  await page.goto("/profile");
  await switchTo(page, "VI");
  await page.goto("/trips");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.getByRole("heading", { name: "Chuyến đi của tôi" })).toBeVisible();
  await expect(page.getByText("My Trips", { exact: true })).toHaveCount(0);

  await page.goto(`/trips/${tripId}/plan`);
  await expect(page.getByText("Ngày 1").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Trip days")).toHaveCount(0);

  await page.goto(`/trips/${tripId}/expenses`);
  await expect(page.getByRole("button", { name: "Thêm khoản chi", exact: true })).toBeVisible();
  await expect(page.getByText("Group total")).toHaveCount(0);

  // The choice is a cookie, so a new page load keeps it and the account stays signed in.
  await page.goto("/profile");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await switchTo(page, "EN");
  await page.goto(`/trips/${tripId}/expenses`);
  await expect(page.getByRole("button", { name: "Add expense", exact: true })).toBeVisible();
  await context.close();
});

test("a visitor who is not signed in sees a Sign in button that returns to the page", async ({
  page,
}) => {
  await page.goto("/discover");
  const signIn = page.getByRole("link", { name: "Sign in", exact: true }).first();
  await expect(signIn).toHaveAttribute("href", "/login?callbackUrl=%2Fdiscover");
  await switchTo(page, "VI");
  await expect(page.getByRole("link", { name: "Đăng nhập", exact: true }).first()).toHaveAttribute(
    "href",
    "/login?callbackUrl=%2Fdiscover",
  );
});
