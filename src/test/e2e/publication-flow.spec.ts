import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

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

/**
 * M9-F5: OWNER picks a curated cover in Manage & share. The picker saves through
 * `PUT /api/v1/trips/:tripId/cover` and updates the dialog without a reload.
 */
async function pickCover(page: Page, tripId: string, label: string, key: string) {
  const section = page.getByRole("region", { name: "Cover photo" });
  await section.getByRole("button", { name: "Change cover" }).click();
  const picker = page.getByRole("dialog", { name: "Choose a cover photo" });
  await picker.getByText(label, { exact: true }).click();
  await expect(picker.getByRole("radio", { name: label })).toBeChecked();
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.url().endsWith(`/api/v1/trips/${tripId}/cover`) &&
        candidate.request().method() === "PUT",
    ),
    picker.getByRole("button", { name: "Save cover" }).click(),
  ]);
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ coverKey: key });
  await expect(picker).toHaveCount(0);
  await expect(section).toContainText(`Current cover: ${label}`);
  await expect(section.locator(`[data-cover-key="${key}"]`)).toHaveCount(1);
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
  return password;
}

test("OWNER publishes, unpublishes and republishes while MEMBER has no controls", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  const runtimeErrors: string[] = [];
  ownerPage.on("pageerror", (error) => runtimeErrors.push(error.message));
  ownerPage.on("console", (message) => {
    if (message.type() === "error" && /hydrat|server rendered/i.test(message.text())) {
      runtimeErrors.push(message.text());
    }
  });
  await registerVerifyAndLogin(ownerPage, "M6 Owner", "m6-owner@example.com");

  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("Da Nang Highlights");
  await ownerPage.getByLabel("Destination").fill("Da Nang");
  await ownerPage.getByLabel("Start date").fill("2027-04-10");
  await ownerPage.getByLabel("End date").fill("2027-04-12");
  await ownerPage.getByRole("button", { name: "Create trip" }).click();
  await expect(
    ownerPage.getByRole("heading", { name: "Da Nang Highlights" }).first(),
  ).toBeVisible();
  const tripUrl = ownerPage.url();
  const tripId = new URL(tripUrl).pathname.split("/").pop();
  if (!tripId) throw new Error("Trip ID was not present in the overview URL.");

  await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Share this plan" })).toBeVisible();
  await expect(ownerPage.getByText("Not shared")).toBeVisible();
  await expect(ownerPage.getByRole("region", { name: "Cover photo" })).toContainText(
    "Current cover: No cover",
  );
  await pickCover(ownerPage, tripId, "Santorini", "santorini");
  await ownerPage.getByLabel("Public plan name").fill("Three days in Da Nang");
  await ownerPage
    .getByRole("region", { name: "Share this plan" })
    .getByLabel(/Description/)
    .fill("Food and city highlights");
  // Wave I (I-D3): "Show cost" is on for a first publish.
  const showSpend = ownerPage.getByRole("checkbox", { name: "Show cost" });
  await expect(showSpend).toBeChecked();

  const [firstPublish] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "POST",
    ),
    ownerPage.getByRole("button", { name: "Share plan" }).click(),
  ]);
  expect(firstPublish.status()).toBe(201);
  expect(firstPublish.request().postDataJSON()).toMatchObject({ showSpend: true });
  const firstPublication = (await firstPublish.json()) as {
    id: string;
    status: string;
    coverKey: string | null;
    groupSize: number | null;
    showSpend: boolean;
    spend: unknown;
  };
  expect(firstPublication.status).toBe("PUBLISHED");
  expect(firstPublication.coverKey).toBe("santorini");
  // The Trip has no Expense yet, so nothing is public beyond the group size.
  expect(firstPublication).toMatchObject({ groupSize: 1, showSpend: true, spend: null });
  await expect(ownerPage.getByText("No expenses recorded yet")).toBeVisible();
  const republishHint = ownerPage.getByText("Republish to update the public cover.");
  await expect(republishHint).toHaveCount(0);
  await expect(ownerPage.getByText("Shared", { exact: true }).first()).toBeVisible();

  await ownerPage.getByRole("button", { name: "Stop sharing" }).click();
  const confirmation = ownerPage.getByRole("dialog", { name: "Stop sharing this plan?" });
  const [unpublish] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "DELETE",
    ),
    confirmation.getByRole("button", { name: "Confirm stop sharing" }).click(),
  ]);
  expect(unpublish.status()).toBe(204);
  await expect(ownerPage.getByText("Sharing stopped", { exact: true })).toBeVisible();

  // A later Trip cover change does not reach the public plan until the owner republishes.
  await pickCover(ownerPage, tripId, "Eiffel Tower", "eiffel-tower");
  await expect(republishHint).toBeVisible();

  // The stored choice is kept; turning it off hides the cost at the next publish.
  await expect(showSpend).toBeChecked();
  await showSpend.uncheck();

  const [republish] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "POST",
    ),
    ownerPage.getByRole("button", { name: "Update plan template" }).click(),
  ]);
  expect(republish.status()).toBe(200);
  expect(republish.request().postDataJSON()).toMatchObject({ showSpend: false });
  const republished = (await republish.json()) as {
    id: string;
    status: string;
    coverKey: string | null;
    showSpend: boolean;
    spend: unknown;
  };
  expect(republished).toMatchObject({
    id: firstPublication.id,
    status: "PUBLISHED",
    coverKey: "eiffel-tower",
    showSpend: false,
    spend: null,
  });
  await expect(republishHint).toHaveCount(0);
  await expect(showSpend).not.toBeChecked();
  await expect(ownerPage.getByText("No expenses recorded yet")).toHaveCount(0);

  await ownerPage.setViewportSize({ width: 390, height: 844 });
  expect(
    await ownerPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
  await ownerPage.evaluate(() => localStorage.setItem("tripshare-theme", "dark"));
  await ownerPage.reload();
  await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Share this plan" })).toBeVisible();
  expect(
    await ownerPage
      .locator("html")
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe("rgb(19, 27, 45)");
  expect(runtimeErrors).toEqual([]);
  await ownerPage.setViewportSize({ width: 1280, height: 900 });

  await ownerPage.getByRole("button", { name: "Close dialog" }).click();
  await ownerPage.getByRole("link", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invitation link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Trip invitation link").inputValue();

  // My Trips shows the chosen cover (or the marble when the photo file is missing) in its row.
  await ownerPage.goto("/trips");
  await expect(
    ownerPage
      .getByRole("link", { name: "Open trip Da Nang Highlights" })
      .locator('[data-cover-key="eiffel-tower"]'),
  ).toHaveCount(1);

  // Wave I (plan 38 §4.3, panel since Wave J): filter Explore by group size and budget from the
  // "Filters" button beside the sort menu; every option is a link.
  await ownerPage.goto("/discover");
  const planHeading = ownerPage.getByRole("heading", { name: "Three days in Da Nang" });
  const planCard = ownerPage.getByRole("article").filter({ has: planHeading });
  await ownerPage.getByRole("button", { name: "Filters", exact: true }).click();
  await ownerPage
    .getByRole("group", { name: "People" })
    .getByRole("menuitemradio", { name: "Solo", exact: true })
    .click();
  await expect(ownerPage).toHaveURL(/\/discover\?people=1$/);
  await ownerPage.getByRole("button", { name: "Filters, 1 active" }).click();
  await expect(
    ownerPage
      .getByRole("group", { name: "People" })
      .getByRole("menuitemradio", { name: "Solo", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await ownerPage.keyboard.press("Escape");
  await expect(planCard).toContainText("1 person");
  await expect(planCard).not.toContainText("per person/day");

  // The cost is hidden, so no budget filter matches this plan.
  await ownerPage.getByRole("button", { name: "Filters, 1 active" }).click();
  await ownerPage
    .getByRole("group", { name: "Budget" })
    .getByRole("menuitemradio", { name: /^Premium/ })
    .click();
  await expect(ownerPage).toHaveURL(/\/discover\?people=1&spend=high$/);
  await expect(planHeading).toHaveCount(0);
  await ownerPage.getByRole("link", { name: "Remove budget filter Premium" }).click();
  await expect(ownerPage).toHaveURL(/\/discover\?people=1$/);
  await expect(planHeading).toBeVisible();

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const memberPassword = await registerVerifyAndLogin(
    memberPage,
    "M6 Member",
    "m6-member@example.com",
  );
  await memberContext.clearCookies();
  await memberPage.goto(inviteUrl);
  await memberPage.getByLabel("Email").fill("m6-member@example.com");
  await memberPage.getByLabel("Password", { exact: true }).fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await memberPage.getByRole("button", { name: "Join trip" }).click();
  await expect(
    memberPage.getByRole("heading", { name: "Da Nang Highlights" }).first(),
  ).toBeVisible();
  await expect(memberPage.getByRole("heading", { name: "Share this plan" })).toHaveCount(0);
  await expect(memberPage.getByRole("button", { name: "Manage & share" })).toHaveCount(0);
  await expect(memberPage.getByRole("button", { name: "Change cover" })).toHaveCount(0);
  await expect(memberPage.getByRole("link", { name: "Explore" })).toBeVisible();

  await memberContext.close();
  await ownerContext.close();
});
