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

test("M5 real Expenses UI preserves exact balances, creator ownership, and history", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  // CI retries re-register, so each attempt needs its own accounts.
  const attempt = test.info().retry;
  const ownerEmail = `m5-owner-${attempt}@example.com`;
  const memberEmail = `m5-member-${attempt}@example.com`;
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  const errors: string[] = [];
  ownerPage.on("pageerror", (error) => errors.push(error.message));
  await registerVerifyAndLogin(ownerPage, "Expense Owner", ownerEmail);
  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("M5 Expense Trip");
  await ownerPage.getByLabel("Destination").fill("Kyoto");
  await ownerPage.getByLabel("Start date").fill("2026-11-12");
  await ownerPage.getByLabel("End date").fill("2026-11-15");
  await ownerPage.getByRole("button", { name: "Create trip" }).click();
  await expect(ownerPage.getByRole("heading", { name: "M5 Expense Trip" }).first()).toBeVisible();
  const tripUrl = ownerPage.url();
  const tripId = new URL(tripUrl).pathname.split("/").pop()!;
  await ownerPage.getByRole("link", { name: /^Expenses/ }).click();
  // Overview also says "No expenses yet" (two cards), so wait for the Expenses tab first.
  await expect(ownerPage).toHaveURL(/\/expenses$/);
  await expect(ownerPage.getByText("No expenses yet")).toBeVisible();

  await ownerPage.getByRole("link", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invitation link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Trip invitation link").inputValue();
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  memberPage.on("pageerror", (error) => errors.push(error.message));
  const memberPassword = await registerVerifyAndLogin(memberPage, "Expense Member", memberEmail);
  await memberContext.clearCookies();
  await memberPage.goto(inviteUrl);
  await memberPage.getByLabel("Email").fill(memberEmail);
  await memberPage.getByLabel("Password", { exact: true }).fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await memberPage.getByRole("button", { name: "Join trip" }).click();
  await expect(memberPage.getByRole("heading", { name: "M5 Expense Trip" }).first()).toBeVisible();
  await memberPage.goto(`${tripUrl}/expenses`);

  await memberPage.getByRole("button", { name: "Add expense" }).click();
  const dialog = memberPage.getByRole("dialog", { name: "Add expense" });
  await dialog.getByRole("textbox", { name: "Expense", exact: true }).fill("Dinner");
  await dialog.getByLabel("Amount (₫)").fill("101");
  await dialog.getByLabel("Paid by").selectOption({ label: "Expense Owner" });
  await dialog.getByRole("button", { name: "Save expense" }).click();
  await expect(memberPage.getByText("Dinner", { exact: true })).toBeVisible();
  await expect(memberPage.getByText(/-50\s*₫/).first()).toBeVisible();

  await ownerPage.goto(`${tripUrl}/expenses`);
  await expect(ownerPage.getByText("Dinner", { exact: true })).toBeVisible();
  await expect(ownerPage.getByRole("button", { name: "Edit expense Dinner" })).toHaveCount(0);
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

  await memberPage.getByRole("button", { name: "Edit expense Dinner" }).click();
  const edit = memberPage.getByRole("dialog", { name: "Edit expense" });
  await edit.getByRole("radio", { name: "By percentage" }).click();
  await edit.getByLabel("Percentage for Expense Owner").fill("60");
  await edit.getByLabel("Percentage for Expense Member").fill("30");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit.getByRole("alert")).toContainText("total exactly 100");
  await edit.getByLabel("Percentage for Expense Member").fill("40");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toHaveCount(0);

  await memberPage.getByRole("button", { name: "Edit expense Dinner" }).click();
  const custom = memberPage.getByRole("dialog", { name: "Edit expense" });
  await custom.getByRole("radio", { name: "By amount" }).click();
  await custom.getByRole("checkbox", { name: "Expense Owner" }).uncheck();
  await custom.getByLabel("Amount for Expense Member").fill("100");
  await custom.getByRole("button", { name: "Save changes" }).click();
  await expect(custom.getByRole("alert")).toContainText("must equal");
  await custom.getByLabel("Amount for Expense Member").fill("101");
  await custom.getByRole("button", { name: "Save changes" }).click();
  await expect(custom).toHaveCount(0);
  await expect(memberPage.getByText(/-101\s*₫/).first()).toBeVisible();

  await memberPage.getByRole("button", { name: "Add expense" }).click();
  const second = memberPage.getByRole("dialog", { name: "Add expense" });
  await second.getByRole("textbox", { name: "Expense", exact: true }).fill("Taxi");
  await second.getByLabel("Amount (₫)").fill("20");
  await second.getByRole("button", { name: "Save expense" }).click();
  await memberPage.getByRole("button", { name: "Edit expense Taxi" }).click();
  await memberPage
    .getByRole("dialog", { name: "Edit expense" })
    .getByRole("button", { name: "Delete expense" })
    .click();
  await memberPage.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(memberPage.getByText("Taxi", { exact: true })).toHaveCount(0);

  // FEAT-01 S9: the payer ticks, the receiver sees it Paid and unticks it.
  const settleTick = /^Mark Expense Member pays Expense Owner 101\s₫ as paid$/;
  await memberPage.getByRole("checkbox", { name: settleTick }).click();
  const memberPaid = memberPage.getByRole("region", { name: "Paid", exact: true });
  await expect(memberPaid).toContainText("Expense Member paid Expense Owner");
  await expect(memberPage.getByText("All paid up")).toBeVisible();
  await expect(memberPage.getByRole("checkbox", { name: settleTick })).toHaveCount(0);

  await ownerPage.reload();
  const ownerPaid = ownerPage.getByRole("region", { name: "Paid", exact: true });
  await expect(ownerPaid).toContainText("Expense Member paid Expense Owner");
  await expect(ownerPaid).toContainText("Marked by Expense Member");
  await expect(ownerPage.getByText("All paid up")).toBeVisible();
  await ownerPaid
    .getByRole("button", { name: /^Undo Expense Member paid Expense Owner 101\s₫$/ })
    .click();
  await expect(ownerPage.getByRole("checkbox", { name: settleTick })).toBeEnabled();
  await expect(ownerPage.getByRole("region", { name: "Paid", exact: true })).toHaveCount(0);
  await expect(ownerPage.getByText(/-101\s*₫/).first()).toBeVisible();

  await memberPage.getByRole("link", { name: /^Members/ }).click();
  await memberPage.getByRole("button", { name: "Leave trip" }).click();
  // Plan 37 H-D1: leaving with a balance warns first; the confirm button sends the flag.
  const leave = memberPage.getByRole("dialog", { name: "Leave this trip?" });
  await expect(leave).toContainText(
    /You still owe 101\s₫\. It stays in Settle up after you leave\./,
  );
  await leave.getByRole("button", { name: "Leave anyway" }).click();
  await expect(memberPage).toHaveURL(/\/trips$/);
  await ownerPage.goto(`${tripUrl}/expenses`);
  await expect(ownerPage.getByText("Dinner", { exact: true })).toBeVisible();
  await expect(ownerPage.getByText(/-101\s*₫/).first()).toBeVisible();
  // H-D3: the former member is labelled; H-D4: the owner may delete their Expense.
  await expect(ownerPage.getByText(/Expense Member \(left\)/).first()).toBeVisible();
  // V1 M1: editing the description keeps the former member in the split, balances unchanged.
  await ownerPage.getByRole("button", { name: "Edit expense Dinner" }).click();
  const orphanEdit = ownerPage.getByRole("dialog", { name: "Edit expense" });
  await expect(orphanEdit.getByRole("checkbox", { name: /Expense Member \(left\)/ })).toBeChecked();
  // The "(left)" row must not widen the dialog on a phone.
  await ownerPage.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      orphanEdit.evaluate((dialog) => {
        const right = dialog.getBoundingClientRect().right;
        return [...dialog.querySelectorAll("*")]
          .filter((node) => node.getBoundingClientRect().right > right + 1)
          .map((node) => `${node.tagName}.${String(node.className).slice(0, 60)}`);
      }),
    )
    .toEqual([]);
  await ownerPage.setViewportSize({ width: 1280, height: 720 });
  await orphanEdit.getByRole("textbox", { name: "Expense", exact: true }).fill("Dinner out");
  await orphanEdit.getByRole("button", { name: "Save changes" }).click();
  await expect(orphanEdit).toHaveCount(0);
  await expect(ownerPage.getByText("Dinner out", { exact: true })).toBeVisible();
  await expect(ownerPage.getByText(/-101\s*₫/).first()).toBeVisible();
  await ownerPage.getByText("View split").first().click();
  await expect(ownerPage.getByText(/Expense Member \(left\)/).first()).toBeVisible();
  await ownerPage.getByRole("button", { name: "Edit expense Dinner out" }).click();
  await ownerPage
    .getByRole("dialog", { name: "Edit expense" })
    .getByRole("button", { name: "Delete expense" })
    .click();
  await ownerPage.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(ownerPage.getByText("Dinner out", { exact: true })).toHaveCount(0);
  await ownerPage.setViewportSize({ width: 390, height: 844 });
  await expect(
    ownerPage.getByRole("heading", { name: "Shared expenses", exact: true }),
  ).toBeVisible();
  await ownerPage.evaluate(() => localStorage.setItem("tripshare-theme", "dark"));
  await ownerPage.reload();
  await expect(ownerPage.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(
    ownerPage.getByRole("heading", { name: "Shared expenses", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
  await memberContext.close();
  await ownerContext.close();
});
