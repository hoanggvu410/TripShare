import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

interface CapturedEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
}

// Map tiles are aborted so tests never depend on a tile provider.
const MAP_TILE_REQUESTS =
  /^https:\/\/(?:[a-z]\.)?tile\.openstreetmap\.org\/|^https:\/\/basemaps\.cartocdn\.com\//;

const captureFile = path.resolve(process.cwd(), ".tripshare/e2e-auth-emails.jsonl");
const PLAN_ID = "wb-engagement-plan";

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

async function seedPublishedPlan(authorEmail: string) {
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
    if (!authorId) throw new Error("WB E2E author was not found.");
    const snapshot = JSON.stringify({
      schemaVersion: 1,
      places: [],
      days: [{ dayIndex: 1, notes: null, items: [] }],
    });
    const publishedAt = new Date("2026-10-30T00:00:00.000Z");
    await client.query(
      `INSERT INTO "Trip" (
        "id", "name", "description", "destination", "startDate", "endDate", "currency",
        "planMode", "createdBy", "createdAt", "updatedAt"
      ) VALUES ('wb-engagement-trip', 'Engagement source', NULL, 'Hue', '2026-10-30', '2026-10-30',
        'VND', 'EDIT', $1, $2, $2)`,
      [authorId, publishedAt],
    );
    await client.query(
      `INSERT INTO "PublicPlan" (
        "id", "sourceTripId", "authorId", "authorNameSnapshot", "title", "description",
        "destination", "durationDays", "status", "snapshot", "publishedAt", "createdAt", "updatedAt"
      ) VALUES ($1, 'wb-engagement-trip', $2, 'WB Author', 'Hue imperial weekend', NULL, 'Hue', 1,
        'PUBLISHED', $3::jsonb, $4, $4, $4)`,
      [PLAN_ID, authorId, snapshot, publishedAt],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

test("a traveler likes and comments, the author deletes, and guests only read", async ({
  browser,
}) => {
  // Never below the CI default (120 s in playwright.config.ts).
  test.setTimeout(240_000);
  const authorContext = await browser.newContext();
  const fanContext = await browser.newContext();
  const guestContext = await browser.newContext();
  for (const context of [authorContext, fanContext, guestContext]) {
    await context.route(MAP_TILE_REQUESTS, (route) => route.abort());
  }
  const authorPage = await authorContext.newPage();
  const fanPage = await fanContext.newPage();
  const guestPage = await guestContext.newPage();

  await registerVerifyAndLogin(authorPage, "WB Author", "wb-author@example.com");
  await registerVerifyAndLogin(fanPage, "WB Fan", "wb-fan@example.com");
  await seedPublishedPlan("wb-author@example.com");

  // Guests read, but get sign-in prompts instead of controls.
  await guestPage.goto(`/plans/${PLAN_ID}`);
  await expect(
    guestPage.getByRole("heading", { level: 1, name: "Hue imperial weekend" }),
  ).toBeVisible();
  await expect(guestPage.getByRole("link", { name: "Sign in to comment" })).toBeVisible();
  await expect(guestPage.getByRole("textbox")).toHaveCount(0);
  await expect(
    guestPage.getByRole("link", { name: /Sign in to like this itinerary/ }),
  ).toBeVisible();

  // A traveler likes and comments.
  await fanPage.goto(`/plans/${PLAN_ID}`);
  const likeButton = fanPage.getByRole("button", { name: /Like this itinerary, 0 likes/ });
  // Wait for the server to store the like: the reload below must not cancel the request.
  const likeSaved = fanPage.waitForResponse(
    (response) => response.url().endsWith("/like") && response.request().method() === "PUT",
  );
  await likeButton.click();
  expect((await likeSaved).status()).toBe(200);
  await expect(
    fanPage.getByRole("button", { name: "Like this itinerary, 1 like" }),
  ).toHaveAttribute("aria-pressed", "true");
  await fanPage.getByRole("textbox", { name: "Add a comment" }).fill("Great food stops!");
  await fanPage.getByRole("button", { name: "Post comment" }).click();
  const comments = fanPage.getByRole("list", { name: "Comments" });
  await expect(comments.getByText("Great food stops!")).toBeVisible();
  await expect(fanPage.getByRole("heading", { name: /Comments/ })).toContainText("(1)");

  // The guest's and the traveler's visits each counted once (different viewers).
  await fanPage.reload();
  await expect(
    fanPage.getByRole("button", { name: "Like this itinerary, 1 like" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    fanPage.getByRole("list", { name: "Comments" }).getByText("Great food stops!"),
  ).toBeVisible();
  await expect(fanPage.getByRole("list", { name: "Itinerary stats" })).toContainText("2 views");

  // The plan's author sees the comment with a delete control and removes it.
  await authorPage.goto(`/plans/${PLAN_ID}`);
  const authorComments = authorPage.getByRole("list", { name: "Comments" });
  await expect(authorComments.getByText("Great food stops!")).toBeVisible();
  await authorPage.getByRole("button", { name: "Delete comment" }).click();
  await authorPage
    .getByRole("dialog", { name: "Delete this comment?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(authorPage.getByText("Great food stops!")).toHaveCount(0);
  await expect(
    authorPage.getByText("No comments yet. Share a tip for other travelers."),
  ).toBeVisible();

  // Guests now see one like and no comments. Neither the author's visit nor the guest's reload
  // (same viewer, same day) added a view.
  await guestPage.reload();
  await expect(
    guestPage.getByRole("link", { name: "Sign in to like this itinerary, 1 like" }),
  ).toBeVisible();
  await expect(guestPage.getByText("Great food stops!")).toHaveCount(0);
  await expect(guestPage.getByRole("list", { name: "Itinerary stats" })).toContainText("2 views");

  // Explore shows the counts on the card and can order by likes.
  await guestPage.goto("/discover");
  const card = guestPage.locator("article", { hasText: "Hue imperial weekend" });
  await expect(card.getByRole("list", { name: "Engagement" })).toContainText("1 like");
  await expect(card.getByRole("list", { name: "Engagement" })).toContainText("0 comments");
  await guestPage.getByRole("button", { name: "Sort itineraries, currently Newest" }).click();
  await guestPage.getByRole("menuitemradio", { name: "Most liked" }).click();
  await expect(guestPage).toHaveURL(/\/discover\?sort=likes$/);
  await expect(guestPage.getByRole("heading", { name: "Most liked itineraries" })).toBeVisible();
  await expect(guestPage.locator("article", { hasText: "Hue imperial weekend" })).toBeVisible();

  await Promise.all([authorContext.close(), fanContext.close(), guestContext.close()]);
});
