import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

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
}

async function seedPaginationFixtures(authorEmail: string) {
  const connectionString = process.env.DATABASE_URL_TEST;
  if (!connectionString) throw new Error("DATABASE_URL_TEST is required for E2E tests.");

  const databaseName = new URL(connectionString).pathname.replace(/^\//, "").toLowerCase();
  if (!databaseName.includes("tripshare_test") || databaseName.includes("prod")) {
    throw new Error("Refusing to seed a database that is not the dedicated TripShare test DB.");
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    const author = await client.query<{ id: string }>(
      'SELECT "id" FROM "User" WHERE "email" = $1',
      [authorEmail],
    );
    const authorId = author.rows[0]?.id;
    if (!authorId) throw new Error("M7 E2E author was not found.");

    const snapshot = JSON.stringify({
      schemaVersion: 1,
      places: [],
      days: [{ dayIndex: 1, notes: null, items: [] }],
    });

    for (let index = 0; index < 20; index += 1) {
      const tripId = `m7-pagination-trip-${index.toString().padStart(2, "0")}`;
      const publishedAt = new Date(Date.UTC(2025, 0, 1, 0, index));
      await client.query(
        `INSERT INTO "Trip" (
          "id", "name", "description", "destination", "startDate", "endDate", "currency",
          "planMode", "createdBy", "createdAt", "updatedAt"
        ) VALUES ($1, $2, NULL, $3, '2025-01-01', '2025-01-01', 'VND', 'EDIT', $4, $5, $5)`,
        [tripId, `Pagination source ${index + 1}`, "Pagination Bay", authorId, publishedAt],
      );
      await client.query(
        `INSERT INTO "PublicPlan" (
          "id", "sourceTripId", "authorId", "authorNameSnapshot", "title", "description",
          "destination", "durationDays", "status", "snapshot", "publishedAt", "createdAt", "updatedAt"
        ) VALUES ($1, $2, $3, $4, $5, NULL, $6, 1, 'PUBLISHED', $7::jsonb, $8, $8, $8)`,
        [
          `m7-pagination-${index.toString().padStart(2, "0")}`,
          tripId,
          authorId,
          "M7 Publisher",
          `Pagination fixture ${index + 1}`,
          "Pagination Bay",
          snapshot,
          publishedAt,
        ],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

test("anonymous visitors discover, filter and read a published plan until it is unpublished", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ownerEmail = "m7-publisher@example.com";
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await registerVerifyAndLogin(ownerPage, "M7 Publisher", ownerEmail);

  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("Kyoto Temple Walks");
  await ownerPage.getByLabel("Destination").fill("Kyoto, Japan");
  await ownerPage.getByLabel("Start date").fill("2027-05-10");
  await ownerPage.getByLabel("End date").fill("2027-05-12");
  await ownerPage.getByRole("button", { name: "Create Trip" }).click();
  await expect(
    ownerPage.getByRole("heading", { name: "Kyoto Temple Walks" }).first(),
  ).toBeVisible();

  const tripId = new URL(ownerPage.url()).pathname.split("/").pop();
  if (!tripId) throw new Error("Trip ID was not present in the overview URL.");

  await expect(ownerPage.getByRole("heading", { name: "Share this trip plan" })).toBeVisible();
  await ownerPage.getByLabel("Public title").fill("Three peaceful temple days in Kyoto");
  await ownerPage
    .getByLabel(/Description/)
    .fill("Temple gardens, quiet lanes and neighborhood walks.");

  const [publishResponse] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "POST",
    ),
    ownerPage.getByRole("button", { name: "Publish plan" }).click(),
  ]);
  expect(publishResponse.status()).toBe(201);
  const publication = (await publishResponse.json()) as { id: string; status: string };
  expect(publication.status).toBe("PUBLISHED");

  await seedPaginationFixtures(ownerEmail);

  const anonymousContext = await browser.newContext();
  const anonymousPage = await anonymousContext.newPage();
  const runtimeErrors: string[] = [];
  anonymousPage.on("pageerror", (error) => runtimeErrors.push(error.message));
  anonymousPage.on("console", (message) => {
    if (message.type() === "error" && /hydrat|server rendered/i.test(message.text())) {
      runtimeErrors.push(message.text());
    }
  });

  await anonymousPage.goto("/discover");
  const discoverLink = anonymousPage.getByRole("link", { name: "Discover" });
  await expect(discoverLink).toBeVisible();
  await expect(discoverLink).toHaveAttribute("aria-current", "page");
  await expect(anonymousPage.getByText("20 on this page")).toBeVisible();
  await anonymousPage.getByRole("link", { name: "Load more plans" }).click();
  await expect(anonymousPage).toHaveURL(/\/discover\?cursor=/);
  await expect(anonymousPage.getByText("1 on this page")).toBeVisible();

  await anonymousPage.goto("/discover");
  await anonymousPage.getByRole("searchbox", { name: "Search public plans" }).fill("temple");
  await anonymousPage.getByRole("textbox", { name: "Destination" }).fill("kyoto, japan");
  await anonymousPage.getByRole("spinbutton", { name: "Duration" }).fill("3");
  await anonymousPage.getByRole("button", { name: "Explore Plans" }).click();
  await expect(anonymousPage).toHaveURL(
    /\/discover\?q=temple&destination=kyoto(%2C|,)\+japan&durationDays=3/i,
  );
  await expect(
    anonymousPage.getByRole("heading", { name: "Three peaceful temple days in Kyoto" }),
  ).toBeVisible();
  await expect(anonymousPage.getByText("1 on this page")).toBeVisible();
  await anonymousPage.getByRole("link", { name: "View Plan" }).click();

  await expect(anonymousPage).toHaveURL(`/plans/${publication.id}`);
  await expect(
    anonymousPage.getByRole("heading", { name: "Three peaceful temple days in Kyoto" }),
  ).toBeVisible();
  await expect(anonymousPage.getByRole("link", { name: "Discover" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(anonymousPage.getByRole("button", { name: /clone/i })).toHaveCount(0);
  await expect(anonymousPage.getByRole("link", { name: /clone/i })).toHaveCount(0);

  await anonymousPage.setViewportSize({ width: 390, height: 844 });
  expect(
    await anonymousPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
  await anonymousPage.getByRole("button", { name: "Open navigation menu" }).click();
  await expect(
    anonymousPage.getByRole("dialog").getByRole("link", { name: "Discover" }),
  ).toHaveAttribute("aria-current", "page");
  await anonymousPage.getByRole("button", { name: "Close sheet" }).click();

  await anonymousPage.emulateMedia({ colorScheme: "dark" });
  await anonymousPage.reload();
  await expect(
    anonymousPage.getByRole("heading", { name: "Three peaceful temple days in Kyoto" }),
  ).toBeVisible();
  expect(
    await anonymousPage
      .locator("html")
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe("rgb(17, 25, 29)");
  expect(runtimeErrors).toEqual([]);

  await ownerPage.getByRole("button", { name: "Unpublish" }).click();
  const confirmation = ownerPage.getByRole("dialog", { name: "Unpublish this plan?" });
  const [unpublishResponse] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "DELETE",
    ),
    confirmation.getByRole("button", { name: "Confirm unpublish" }).click(),
  ]);
  expect(unpublishResponse.status()).toBe(204);

  await anonymousPage.reload();
  await expect(anonymousPage.getByRole("heading", { name: "Public plan not found" })).toBeVisible();
  await anonymousPage.goto("/discover?q=temple&destination=Kyoto%2C+Japan&durationDays=3");
  await expect(anonymousPage.getByRole("heading", { name: "No public plans found" })).toBeVisible();
  expect(runtimeErrors).toEqual([]);

  await anonymousContext.close();
  await ownerContext.close();
});
