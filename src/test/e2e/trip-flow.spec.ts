import { expect, test, type Page } from "@playwright/test";

import { readFile } from "node:fs/promises";
import path from "node:path";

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

test("two users create, join, manage, remove, and reuse a generic Trip invite", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await registerVerifyAndLogin(ownerPage, "M2 Owner", "m2-owner@example.com");
  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("Hoi An Weekend");
  await ownerPage.getByLabel("Destination").fill("Hoi An");
  await ownerPage.getByLabel("Start date").fill("2026-11-12");
  await ownerPage.getByLabel("End date").fill("2026-11-15");
  await ownerPage.getByRole("button", { name: "Create Trip" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Hoi An Weekend" }).first()).toBeVisible();
  const tripUrl = ownerPage.url();
  await ownerPage.getByRole("tab", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invite link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Invite link").inputValue();

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const memberPassword = await registerVerifyAndLogin(
    memberPage,
    "M2 Member",
    "m2-member@example.com",
  );
  await memberContext.clearCookies();
  await memberPage.goto(inviteUrl);
  await expect(memberPage.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await memberPage.getByLabel("Email").fill("m2-member@example.com");
  await memberPage.getByLabel("Password").fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await expect(memberPage.getByRole("button", { name: "Join Trip" })).toBeVisible();
  await memberPage.getByRole("button", { name: "Join Trip" }).click();
  await expect(memberPage.getByRole("heading", { name: "Hoi An Weekend" }).first()).toBeVisible();
  await memberPage.goto("/trips");
  await expect(memberPage.getByText("Hoi An Weekend")).toBeVisible();

  await ownerPage.reload();
  await expect(ownerPage.getByRole("heading", { name: "M2 Member", level: 3 })).toBeVisible();
  await ownerPage.goto(tripUrl);
  await ownerPage.getByRole("button", { name: "Set Plan to view only" }).click();
  await expect(ownerPage.getByText("View-only Plan")).toBeVisible();
  await ownerPage.getByRole("tab", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Remove M2 Member" }).click();
  const [removeResponse] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().includes("/members/") && response.request().method() === "DELETE",
    ),
    ownerPage.getByRole("button", { name: "Remove member" }).click(),
  ]);
  expect(removeResponse.status()).toBe(204);
  await expect(ownerPage.getByRole("heading", { name: "M2 Member", level: 3 })).toHaveCount(0);

  const tripId = new URL(tripUrl).pathname.split("/").pop();
  const denied = await memberPage.request.get(`/api/v1/trips/${tripId}`);
  expect(denied.status()).toBe(403);
  await memberPage.goto(inviteUrl);
  await memberPage.getByRole("button", { name: "Join Trip" }).click();
  await expect(memberPage.getByRole("heading", { name: "Hoi An Weekend" }).first()).toBeVisible();

  await memberContext.close();
  await ownerContext.close();
});
