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
  await expect(page.getByRole("status")).toContainText("Your email has been verified.");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your Trips" })).toBeVisible();
  return password;
}

test("M5 real Expenses UI preserves exact balances, creator ownership, and history", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  const errors: string[] = [];
  ownerPage.on("pageerror", (error) => errors.push(error.message));
  await registerVerifyAndLogin(ownerPage, "Expense Owner", "m5-owner@example.com");
  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("M5 Expense Trip");
  await ownerPage.getByLabel("Destination").fill("Kyoto");
  await ownerPage.getByLabel("Start date").fill("2026-11-12");
  await ownerPage.getByLabel("End date").fill("2026-11-15");
  await ownerPage.getByRole("button", { name: "Create Trip" }).click();
  await expect(ownerPage.getByRole("heading", { name: "M5 Expense Trip" }).first()).toBeVisible();
  const tripUrl = ownerPage.url();
  const tripId = new URL(tripUrl).pathname.split("/").pop()!;
  await ownerPage.getByRole("tab", { name: /^Expenses/ }).click();
  await expect(ownerPage.getByText("No expenses yet")).toBeVisible();

  await ownerPage.getByRole("tab", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invite link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Invite link").inputValue();
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  memberPage.on("pageerror", (error) => errors.push(error.message));
  const memberPassword = await registerVerifyAndLogin(
    memberPage,
    "Expense Member",
    "m5-member@example.com",
  );
  await memberContext.clearCookies();
  await memberPage.goto(inviteUrl);
  await memberPage.getByLabel("Email").fill("m5-member@example.com");
  await memberPage.getByLabel("Password").fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await memberPage.getByRole("button", { name: "Join Trip" }).click();
  await expect(memberPage.getByRole("heading", { name: "M5 Expense Trip" }).first()).toBeVisible();
  await memberPage.goto(`${tripUrl}/expenses`);

  await memberPage.getByRole("button", { name: "Add Expense" }).click();
  const dialog = memberPage.getByRole("dialog", { name: "Add an expense" });
  await dialog.getByLabel("Description").fill("Dinner");
  await dialog.getByLabel("Amount (VND)").fill("101");
  await dialog.getByLabel("Paid by").selectOption({ label: "Expense Owner" });
  await dialog.getByRole("button", { name: "Save expense" }).click();
  await expect(memberPage.getByText("Dinner", { exact: true })).toBeVisible();
  await expect(memberPage.getByText("-50 VND").first()).toBeVisible();

  await ownerPage.goto(`${tripUrl}/expenses`);
  await expect(ownerPage.getByText("Dinner", { exact: true })).toBeVisible();
  await expect(ownerPage.getByRole("button", { name: "Edit Dinner" })).toHaveCount(0);
  const expenses = (await (
    await ownerPage.request.get(`/api/v1/trips/${tripId}/expenses`)
  ).json()) as Array<{ id: string }>;
  const forbiddenStatus = await ownerPage.evaluate(
    async ({ tripId, expenseId }) => {
      const response = await fetch(`/api/v1/trips/${tripId}/expenses/${expenseId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ description: "Not allowed" }),
      });
      return response.status;
    },
    { tripId, expenseId: expenses[0].id },
  );
  expect(forbiddenStatus).toBe(403);

  await memberPage.getByRole("button", { name: "Edit Dinner" }).click();
  const edit = memberPage.getByRole("dialog", { name: "Edit expense" });
  await edit.getByLabel("Split type").selectOption("PERCENTAGE");
  await edit.getByLabel("Expense Owner percentage").fill("60");
  await edit.getByLabel("Expense Member percentage").fill("30");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit.getByRole("alert")).toContainText("total exactly 100");
  await edit.getByLabel("Expense Member percentage").fill("40");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toHaveCount(0);

  await memberPage.getByRole("button", { name: "Edit Dinner" }).click();
  const custom = memberPage.getByRole("dialog", { name: "Edit expense" });
  await custom.getByLabel("Split type").selectOption("CUSTOM");
  await custom.getByRole("checkbox", { name: "Expense Owner" }).uncheck();
  await custom.getByLabel("Expense Member amount").fill("100");
  await custom.getByRole("button", { name: "Save changes" }).click();
  await expect(custom.getByRole("alert")).toContainText("must equal");
  await custom.getByLabel("Expense Member amount").fill("101");
  await custom.getByRole("button", { name: "Save changes" }).click();
  await expect(custom).toHaveCount(0);
  await expect(memberPage.getByText("-101 VND").first()).toBeVisible();

  await memberPage.getByRole("button", { name: "Add Expense" }).click();
  const second = memberPage.getByRole("dialog", { name: "Add an expense" });
  await second.getByLabel("Description").fill("Taxi");
  await second.getByLabel("Amount (VND)").fill("20");
  await second.getByRole("button", { name: "Save expense" }).click();
  await memberPage.getByRole("button", { name: "Edit Taxi" }).click();
  await memberPage
    .getByRole("dialog", { name: "Edit expense" })
    .getByRole("button", { name: "Delete expense" })
    .click();
  await expect(memberPage.getByText("Taxi", { exact: true })).toHaveCount(0);

  await memberPage.getByRole("tab", { name: /^Members/ }).click();
  await memberPage.getByRole("button", { name: /Leave Trip/i }).click();
  await memberPage
    .getByRole("button", { name: /Confirm leave|Leave trip/i })
    .last()
    .click();
  await ownerPage.goto(`${tripUrl}/expenses`);
  await expect(ownerPage.getByText("Dinner", { exact: true })).toBeVisible();
  await expect(ownerPage.getByText("-101 VND").first()).toBeVisible();
  await ownerPage.setViewportSize({ width: 390, height: 844 });
  await expect(ownerPage.getByRole("heading", { name: "Expenses" })).toBeVisible();
  await ownerPage.evaluate(() => localStorage.setItem("tripshare-theme", "dark"));
  await ownerPage.reload();
  await expect(ownerPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(ownerPage.getByRole("heading", { name: "Expenses" })).toBeVisible();
  expect(errors).toEqual([]);
  await memberContext.close();
  await ownerContext.close();
});
