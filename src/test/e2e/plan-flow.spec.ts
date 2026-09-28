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
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your Trips" })).toBeVisible();
  return password;
}

test("OWNER and MEMBER complete the M3 Place and Comment flow", async ({ browser }) => {
  test.setTimeout(120_000);
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await ownerContext.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  await registerVerifyAndLogin(ownerPage, "M3 Owner", "m3-owner@example.com");
  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("Da Nang Plan");
  await ownerPage.getByLabel("Destination").fill("Da Nang");
  await ownerPage.getByLabel("Start date").fill("2026-11-12");
  await ownerPage.getByLabel("End date").fill("2026-11-15");
  await ownerPage.getByRole("button", { name: "Create Trip" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Da Nang Plan" }).first()).toBeVisible();
  const tripUrl = ownerPage.url();
  const tripId = new URL(tripUrl).pathname.split("/").pop()!;

  await ownerPage.getByRole("tab", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invite link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Invite link").inputValue();

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await memberContext.route("**/tile.openstreetmap.org/**", (route) => route.abort());
  const memberPassword = await registerVerifyAndLogin(
    memberPage,
    "M3 Member",
    "m3-member@example.com",
  );
  await memberContext.clearCookies();
  await memberPage.goto(inviteUrl);
  await memberPage.getByLabel("Email").fill("m3-member@example.com");
  await memberPage.getByLabel("Password").fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await memberPage.getByRole("button", { name: "Join Trip" }).click();

  await ownerPage.goto(`${tripUrl}/plan`);
  await expect(ownerPage.getByText("No places yet")).toBeVisible();
  await ownerPage.getByRole("button", { name: "Add place" }).click();
  await expect(ownerPage.getByRole("dialog")).toBeVisible();
  await expect(ownerPage.getByLabel("Name")).toBeFocused();
  await ownerPage.getByLabel("Name").fill("My Khe Beach");
  await ownerPage.getByLabel("Address").fill("Da Nang, Vietnam");
  await ownerPage.getByLabel("Category").fill("ATTRACTION");
  await ownerPage.getByLabel("Latitude").fill("16.0544");
  await ownerPage.getByLabel("Longitude").fill("108.2461");
  await ownerPage.getByRole("button", { name: "Save place" }).click();
  await expect(ownerPage.getByText("My Khe Beach").first()).toBeVisible();
  await ownerPage.getByRole("button", { name: "Close sheet" }).click();
  await ownerPage.locator(".leaflet-marker-icon").click();
  await expect(ownerPage.getByRole("dialog")).toBeVisible();

  await memberPage.goto(`${tripUrl}/plan`);
  await expect(memberPage.getByText("My Khe Beach").first()).toBeVisible();
  await memberPage.getByRole("button", { name: /My Khe Beach/ }).click();
  await expect(memberPage.getByRole("dialog")).toBeVisible();
  await expect(memberPage.getByRole("button", { name: "Edit" })).toBeVisible();

  await ownerPage.goto(tripUrl);
  await ownerPage.getByRole("button", { name: "Set Plan to view only" }).click();
  await expect(ownerPage.getByText("View-only Plan")).toBeVisible();

  await memberPage.getByRole("button", { name: "Edit" }).click();
  await memberPage.getByLabel("Address").fill("Stale update");
  await memberPage.getByRole("button", { name: "Save place" }).click();
  await expect(memberPage.getByRole("alert")).toContainText("read-only");
  await expect(memberPage.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(memberPage.getByRole("button", { name: "Add place" })).toHaveCount(0);

  await memberPage.getByLabel("Add a comment").fill("Best before sunrise");
  await memberPage.getByLabel("Rating (optional)").selectOption("5");
  await memberPage.getByRole("button", { name: "Post comment" }).click();
  await expect(memberPage.getByText("Best before sunrise")).toBeVisible();

  const placesResponse = await ownerPage.request.get(`/api/v1/trips/${tripId}/places`);
  const [place] = (await placesResponse.json()) as Array<{ id: string }>;
  const comments = await ownerPage.request.get(
    `/api/v1/trips/${tripId}/places/${place.id}/comments`,
  );
  const [comment] = (await comments.json()) as Array<{ id: string; placeId: string }>;
  const deniedDelete = await ownerPage.request.delete(
    `/api/v1/trips/${tripId}/places/${comment.placeId}/comments/${comment.id}`,
    { headers: { origin: "http://localhost:3000" } },
  );
  expect(deniedDelete.status()).toBe(403);

  await memberPage.getByRole("button", { name: "Delete your comment" }).click();
  await expect(memberPage.getByText("Best before sunrise")).toHaveCount(0);

  await ownerPage.getByRole("button", { name: "Set Plan to editable" }).click();
  await expect(ownerPage.getByRole("button", { name: "Set Plan to view only" })).toBeVisible();
  await memberPage.reload();
  await expect(memberPage.getByRole("button", { name: "Add place" })).toBeVisible();

  await memberPage.setViewportSize({ width: 390, height: 844 });
  await memberPage.getByRole("button", { name: /My Khe Beach/ }).click();
  await expect(memberPage.getByRole("dialog")).toBeVisible();
  await expect(memberPage.getByLabel("Add a comment")).toBeVisible();

  await memberContext.close();
  await ownerContext.close();
});
