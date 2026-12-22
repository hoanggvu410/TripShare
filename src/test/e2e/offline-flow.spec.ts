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
}

// Plan 40 K4: a trip saved for offline can be read with no network, and signing out wipes it.
test("a saved trip opens with no network, and signing out removes it from the device", async ({
  browser,
}) => {
  // Never below the CI default (120 s in playwright.config.ts).
  test.setTimeout(300_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  await registerVerifyAndLogin(page, "Offline Owner", "offline-owner@example.com");

  await page.getByRole("link", { name: "New Trip" }).first().click();
  await page.getByLabel("Trip name").fill("Offline Trip");
  await page.getByLabel("Destination").fill("Da Lat");
  await page.getByLabel("Start date").fill("2027-05-01");
  await page.getByLabel("End date").fill("2027-05-03");
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(page.getByRole("heading", { name: "Offline Trip" }).first()).toBeVisible();
  const tripId = new URL(page.url()).pathname.split("/").pop()!;

  // --- Save the trip on this device --------------------------------------------------------
  await page.goto(`/trips/${tripId}/plan`);
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved on this device" })).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByRole("button", { name: "Update offline copy" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove offline copy" })).toBeVisible();

  // The worker kept the offline page, and nothing with the trip's data (only that page + assets).
  const cached = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) =>
      name.startsWith("tripshare-offline-shell"),
    );
    const cache = await caches.open(names[0]);
    return { names, urls: (await cache.keys()).map((request) => new URL(request.url).pathname) };
  });
  expect(cached.names).toHaveLength(1);
  expect(cached.urls).toContain("/offline");
  expect(
    cached.urls.filter((url) => !url.startsWith("/_next/static/") && url !== "/offline"),
  ).toEqual([]);

  // Open the page once online so the browser's own asset requests pass through the worker too.
  await page.goto("/offline");
  await expect(page.getByRole("heading", { level: 1, name: "Saved trips" })).toBeVisible();
  await expect(page.getByText("Offline Trip")).toBeVisible();

  // --- No network: any page navigation falls back to the saved trips ------------------------
  await context.setOffline(true);
  await page.goto("/trips");
  await expect(page.getByRole("heading", { level: 1, name: "Saved trips" })).toBeVisible();
  // Under next dev the page hydrates only when the address matches the saved page (a production
  // build hydrates on any address: checked on next start, plan 40 §7), so go on from /offline.
  await page.goto("/offline");
  await expect(page.getByText(/You are offline/)).toBeVisible();
  await page.getByRole("link", { name: "Open Offline Trip" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Offline Trip" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: /^Day 1 · / })).toBeVisible();
  await expect(page.getByText(/as it was when you saved it/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to my trips" })).toHaveCount(0);
  await context.setOffline(false);

  // --- Signing out wipes the copy, the cached page and the worker ---------------------------
  await page.goto("/profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  const left = await page.evaluate(async () => ({
    caches: (await caches.keys()).filter((name) => name.startsWith("tripshare-offline-shell")),
    databases: (await indexedDB.databases()).map((database) => database.name),
    workers: (await navigator.serviceWorker.getRegistrations()).length,
  }));
  expect(left.caches).toEqual([]);
  expect(left.databases).not.toContain("tripshare-offline");
  expect(left.workers).toBe(0);
});
