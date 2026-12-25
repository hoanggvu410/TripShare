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

test("two users create, join, manage, remove, and reuse a generic Trip invite", async ({
  browser,
}) => {
  // Never below the CI default (120 s in playwright.config.ts).
  test.setTimeout(180_000);
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await registerVerifyAndLogin(ownerPage, "M2 Owner", "m2-owner@example.com");
  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("Hoi An Weekend");
  await ownerPage.getByLabel("Destination").fill("Hoi An");
  await ownerPage.getByLabel("Start date").fill("2026-11-12");
  await ownerPage.getByLabel("End date").fill("2026-11-15");
  await ownerPage.getByRole("button", { name: "Create trip" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Hoi An Weekend" }).first()).toBeVisible();
  const tripUrl = ownerPage.url();
  await ownerPage.getByRole("link", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invitation link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Trip invitation link").inputValue();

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
  await memberPage.getByLabel("Password", { exact: true }).fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await expect(memberPage.getByRole("button", { name: "Join trip" })).toBeVisible();
  await memberPage.getByRole("button", { name: "Join trip" }).click();
  await expect(memberPage.getByRole("heading", { name: "Hoi An Weekend" }).first()).toBeVisible();
  await memberPage.goto("/trips");
  await expect(memberPage.getByText("Hoi An Weekend")).toBeVisible();

  await ownerPage.reload();
  await expect(
    ownerPage.getByRole("heading", { name: "M2 Member", level: 3, exact: true }),
  ).toBeVisible();
  await ownerPage.goto(tripUrl);
  await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  // Plan 41 L27: the owner moves the trip and makes it a day longer in one save.
  const manage = ownerPage.getByRole("dialog", { name: "Manage trip" });
  await manage.getByLabel("Start date").fill("2026-11-20");
  await manage.getByLabel("End date").fill("2026-11-24");
  const [detailsResponse] = await Promise.all([
    ownerPage.waitForResponse((response) => response.request().method() === "PATCH", {
      timeout: 60_000,
    }),
    manage.getByRole("button", { name: "Save details" }).click(),
  ]);
  expect(detailsResponse.status()).toBe(200);
  expect(await detailsResponse.json()).toMatchObject({
    startDate: "2026-11-20",
    endDate: "2026-11-24",
  });
  await expect(manage.getByText("Trip details saved.")).toBeVisible();
  // The dialog must not scroll sideways on a phone.
  const viewport = ownerPage.viewportSize();
  await ownerPage.setViewportSize({ width: 390, height: 844 });
  expect(await manage.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  if (viewport) await ownerPage.setViewportSize(viewport);
  await ownerPage
    .getByRole("group", { name: "Plan editing" })
    .getByRole("button", { name: "View-only" })
    .click();
  if (!(await ownerPage.getByRole("dialog", { name: "Manage trip" }).isVisible())) {
    await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  }
  await expect(
    ownerPage
      .getByRole("group", { name: "Plan editing" })
      .getByRole("button", { name: "View-only" }),
  ).toHaveAttribute("aria-pressed", "true");
  await ownerPage.getByRole("button", { name: "Close dialog" }).click();
  await ownerPage.getByRole("link", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Remove M2 Member from the trip" }).click();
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
  // Plan 37 H-D6: the old link no longer works for someone the owner removed.
  await memberPage.goto(inviteUrl);
  await memberPage.getByRole("button", { name: "Join trip" }).click();
  await expect(
    memberPage.getByText("You were removed from this trip. Ask the owner for a new invite link."),
  ).toBeVisible();

  // A link issued after the removal works. Invite tokens carry whole seconds, so wait past the
  // removal second before creating it.
  await ownerPage.waitForTimeout(1500);
  await ownerPage.getByRole("button", { name: "Create invitation link" }).click();
  const newInviteUrl = await ownerPage.getByLabel("Trip invitation link").inputValue();
  expect(newInviteUrl).not.toBe(inviteUrl);
  await memberPage.goto(newInviteUrl);
  await memberPage.getByRole("button", { name: "Join trip" }).click();
  await expect(memberPage.getByRole("heading", { name: "Hoi An Weekend" }).first()).toBeVisible();

  await memberContext.close();
  await ownerContext.close();
});
