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

async function registerVerifyAndLogin(page: Page, name: string, email: string) {
  const password = "tripshare-password";
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.goto(await verificationLink(email));
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByRole("status")).toContainText("has been verified");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your Trips" })).toBeVisible();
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
  await ownerPage.getByRole("button", { name: "Create Trip" }).click();
  await expect(
    ownerPage.getByRole("heading", { name: "Da Nang Highlights" }).first(),
  ).toBeVisible();
  const tripUrl = ownerPage.url();
  const tripId = new URL(tripUrl).pathname.split("/").pop();
  if (!tripId) throw new Error("Trip ID was not present in the overview URL.");

  await expect(ownerPage.getByRole("heading", { name: "Share this trip plan" })).toBeVisible();
  await expect(ownerPage.getByText("Not published")).toBeVisible();
  await ownerPage.getByLabel("Public title").fill("Three days in Da Nang");
  await ownerPage.getByLabel(/Description/).fill("Food and city highlights");

  const [firstPublish] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "POST",
    ),
    ownerPage.getByRole("button", { name: "Publish plan" }).click(),
  ]);
  expect(firstPublish.status()).toBe(201);
  const firstPublication = (await firstPublish.json()) as { id: string; status: string };
  expect(firstPublication.status).toBe("PUBLISHED");
  await expect(ownerPage.getByText("Published", { exact: true }).first()).toBeVisible();

  await ownerPage.getByRole("button", { name: "Unpublish" }).click();
  const confirmation = ownerPage.getByRole("dialog", { name: "Unpublish this plan?" });
  const [unpublish] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "DELETE",
    ),
    confirmation.getByRole("button", { name: "Confirm unpublish" }).click(),
  ]);
  expect(unpublish.status()).toBe(204);
  await expect(ownerPage.getByText("Unpublished", { exact: true })).toBeVisible();

  const [republish] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "POST",
    ),
    ownerPage.getByRole("button", { name: "Republish plan" }).click(),
  ]);
  expect(republish.status()).toBe(200);
  const republished = (await republish.json()) as { id: string; status: string };
  expect(republished).toMatchObject({ id: firstPublication.id, status: "PUBLISHED" });

  await ownerPage.setViewportSize({ width: 390, height: 844 });
  expect(
    await ownerPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
  await ownerPage.emulateMedia({ colorScheme: "dark" });
  await ownerPage.reload();
  await expect(ownerPage.getByRole("heading", { name: "Share this trip plan" })).toBeVisible();
  expect(
    await ownerPage
      .locator("html")
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe("rgb(17, 25, 29)");
  expect(runtimeErrors).toEqual([]);
  await ownerPage.setViewportSize({ width: 1280, height: 900 });

  await ownerPage.getByRole("tab", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invite link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Invite link").inputValue();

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
  await memberPage.getByLabel("Password").fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await memberPage.getByRole("button", { name: "Join Trip" }).click();
  await expect(
    memberPage.getByRole("heading", { name: "Da Nang Highlights" }).first(),
  ).toBeVisible();
  await expect(memberPage.getByRole("heading", { name: "Share this trip plan" })).toHaveCount(0);
  await expect(memberPage.getByRole("link", { name: "Discover" })).toHaveCount(0);

  await memberContext.close();
  await ownerContext.close();
});
