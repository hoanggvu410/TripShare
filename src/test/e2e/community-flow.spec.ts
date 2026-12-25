import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

interface CapturedEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
}

interface CloneTripResponse {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: "EDIT";
  currentUserRole: "OWNER";
  attribution: {
    publicPlanId: string;
    authorName: string;
    publicLinkAvailable: boolean;
  };
}

interface PlaceResponse {
  id: string;
  name: string;
}

// Map tiles are aborted so tests never depend on a tile provider (OpenStreetMap fallback or CARTO).
const MAP_TILE_REQUESTS =
  /^https:\/\/(?:[a-z]\.)?tile\.openstreetmap\.org\/|^https:\/\/basemaps\.cartocdn\.com\//;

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
 * M9-F5: a cover frame shows the catalog photo at `size`, or, while the photo file is missing
 * (before the A1 assets land) or fails to load, the marble fallback in the same fixed frame.
 */
async function expectCoverOrFallback(
  cover: Locator,
  key: string,
  size: 800 | 1600,
  aspectRatio: number,
) {
  await expect(cover).toHaveCount(1);
  await expect
    .poll(async () => {
      const state = await cover.getAttribute("data-cover-state");
      if (state !== "image") return state;
      const src = await cover.locator("img").first().getAttribute("src");
      const pathname = src ? new URL(src, "http://localhost").pathname : null;
      return pathname === `/covers/${key}-${size}.webp` ? "image" : `unexpected src ${src}`;
    })
    .toMatch(/^(image|fallback)$/);
  if ((await cover.getAttribute("data-cover-state")) === "fallback") {
    await expect(cover.locator("[data-tone] img")).toHaveAttribute(
      "src",
      /\/trip-covers\/cover-\d{2}\.svg$/,
    );
  }
  const box = await cover.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width / box!.height).toBeCloseTo(aspectRatio, 1);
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
    if (!authorId) throw new Error("M8 E2E author was not found.");

    const snapshot = JSON.stringify({
      schemaVersion: 1,
      places: [],
      days: [{ dayIndex: 1, notes: null, items: [] }],
    });

    for (let index = 0; index < 20; index += 1) {
      const tripId = `m8-pagination-trip-${index.toString().padStart(2, "0")}`;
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
          `m8-pagination-${index.toString().padStart(2, "0")}`,
          tripId,
          authorId,
          "M8 Publisher",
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

test("a visitor authenticates, clones a public plan, and keeps an independent private Trip", async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const ownerEmail = "m8-publisher@example.com";
  const ownerContext = await browser.newContext();
  await ownerContext.route(MAP_TILE_REQUESTS, (route) => route.abort());
  const ownerPage = await ownerContext.newPage();
  await registerVerifyAndLogin(ownerPage, "M8 Publisher", ownerEmail);

  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("Kyoto Temple Walks");
  await ownerPage.getByLabel("Destination").fill("Kyoto, Japan");
  await ownerPage.getByLabel("Start date").fill("2027-05-10");
  await ownerPage.getByLabel("End date").fill("2027-05-12");
  await ownerPage.getByRole("button", { name: "Create trip" }).click();
  await expect(
    ownerPage.getByRole("heading", { name: "Kyoto Temple Walks" }).first(),
  ).toBeVisible();

  const tripId = new URL(ownerPage.url()).pathname.split("/").pop();
  if (!tripId) throw new Error("Trip ID was not present in the overview URL.");

  await ownerPage.getByRole("link", { name: /^Plan/ }).click();
  await expect(ownerPage.getByRole("status").getByText("Connected", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await ownerPage.getByRole("button", { name: "Add place" }).click();
  await ownerPage.getByLabel("Place name").fill("Nanzen-ji Temple");
  await ownerPage.getByLabel("Address").fill("Kyoto, Japan");
  await ownerPage.getByLabel("Place type").fill("Temple");
  await ownerPage.getByLabel("Latitude").fill("35.0114");
  await ownerPage.getByLabel("Longitude").fill("135.7945");
  const [createPlaceResponse] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/places`) &&
        response.request().method() === "POST",
    ),
    ownerPage.getByRole("button", { name: "Save place" }).click(),
  ]);
  expect(createPlaceResponse.status()).toBe(201);
  await ownerPage.getByRole("button", { name: "Close panel" }).click();

  const ownerItinerary = ownerPage.getByRole("region", { name: "Collaborative plan" });
  await ownerItinerary.getByRole("combobox", { name: "Add a place to Day 1" }).click();
  await ownerItinerary.getByRole("option", { name: /Nanzen-ji Temple/ }).click();
  // Plan 38 I2: the time opens the stop's Edit form; time and note are shared on Save.
  await ownerItinerary.getByRole("button", { name: "Add time for Nanzen-ji Temple" }).click();
  const ownerEditForm = ownerItinerary.getByRole("form", { name: "Edit Nanzen-ji Temple" });
  await ownerEditForm.getByLabel("Time", { exact: true }).fill("09:30");
  await ownerEditForm.getByLabel("Note", { exact: true }).fill("Walk through the quiet garden.");
  await ownerEditForm.getByRole("button", { name: "Save", exact: true }).click();
  await expect(ownerPage.getByRole("status").getByText("Saved", { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  const sourcePlacesResponse = await ownerPage.request.get(`/api/v1/trips/${tripId}/places`);
  expect(sourcePlacesResponse.status()).toBe(200);
  const [sourcePlace] = (await sourcePlacesResponse.json()) as PlaceResponse[];
  expect(sourcePlace?.name).toBe("Nanzen-ji Temple");

  await ownerPage.goto(`/trips/${tripId}`);

  await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Share this plan" })).toBeVisible();

  // M9-F5: the owner picks a curated cover; publishing copies it to the public plan.
  const coverSection = ownerPage.getByRole("region", { name: "Cover photo" });
  await coverSection.getByRole("button", { name: "Change cover" }).click();
  const coverPicker = ownerPage.getByRole("dialog", { name: "Choose a cover photo" });
  await coverPicker.getByText("Mountain temple", { exact: true }).click();
  const [coverResponse] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/cover`) &&
        response.request().method() === "PUT",
    ),
    coverPicker.getByRole("button", { name: "Save cover" }).click(),
  ]);
  expect(coverResponse.status()).toBe(200);
  expect(await coverResponse.json()).toMatchObject({ coverKey: "mountain-temple" });
  await expect(coverPicker).toHaveCount(0);
  await expect(coverSection).toContainText("Current cover: Mountain temple");

  await ownerPage.getByLabel("Public plan name").fill("Three peaceful temple days in Kyoto");
  await ownerPage
    .getByRole("region", { name: "Share this plan" })
    .getByLabel(/Description/)
    .fill("Temple gardens, quiet lanes and neighborhood walks.");

  const [publishResponse] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "POST",
    ),
    ownerPage.getByRole("button", { name: "Share plan" }).click(),
  ]);
  expect(publishResponse.status()).toBe(201);
  const publication = (await publishResponse.json()) as {
    id: string;
    status: string;
    coverKey: string | null;
  };
  expect(publication.status).toBe("PUBLISHED");
  expect(publication.coverKey).toBe("mountain-temple");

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
  const discoverLink = anonymousPage.getByRole("link", { name: "Explore" });
  await expect(discoverLink).toBeVisible();
  await expect(discoverLink).toHaveAttribute("aria-current", "page");
  await expect(anonymousPage.locator("#latest-plans article")).toHaveCount(20);
  await anonymousPage.getByRole("link", { name: "More itineraries" }).click();
  await expect(anonymousPage).toHaveURL(/\/discover\?cursor=/);
  await expect(anonymousPage.locator("#latest-plans article")).toHaveCount(1);

  await anonymousPage.goto("/discover");
  // M9-F7: one search box + Search button, with destination suggestions below.
  const suggestions = anonymousPage.getByRole("list", { name: "Suggested destinations" });
  await expect(suggestions.getByRole("link")).toHaveCount(4);
  await expect(suggestions.getByRole("link", { name: "Kyoto, Japan" })).toHaveAttribute(
    "href",
    /\/discover\?q=Kyoto%2C\+Japan/,
  );
  const search = anonymousPage.getByRole("search");
  await expect(search.getByRole("textbox")).toHaveCount(0);
  await search.getByRole("searchbox", { name: "Search itineraries" }).fill("temple");
  await search.getByRole("button", { name: "Search" }).click();
  await expect(anonymousPage).toHaveURL(/\/discover\?q=temple$/);
  await expect(
    anonymousPage.getByRole("heading", { name: "Three peaceful temple days in Kyoto" }),
  ).toBeVisible();
  await expect(anonymousPage.locator("#latest-plans article")).toHaveCount(1);
  // The Explore card has a large 16:9 cover on top: the photo, or the marble while it is missing.
  await expectCoverOrFallback(
    anonymousPage.locator('#latest-plans article [data-cover-key="mountain-temple"]'),
    "mountain-temple",
    800,
    16 / 9,
  );
  // M9-F7: the card's "⋯" menu offers Share and Clone; signed-out Clone goes to login first.
  const cardMenuButton = anonymousPage.getByRole("button", {
    name: "More actions for Three peaceful temple days in Kyoto",
  });
  await cardMenuButton.click();
  const cardMenu = anonymousPage.getByRole("menu");
  await expect(cardMenu.getByRole("menuitem")).toHaveText(["Share", "Clone"]);
  await expect(cardMenu.getByRole("menuitem", { name: "Share" })).toBeFocused();
  await anonymousPage.keyboard.press("Escape");
  await expect(cardMenu).toHaveCount(0);
  await expect(cardMenuButton).toBeFocused();
  await cardMenuButton.click();
  await cardMenu.getByRole("menuitem", { name: "Clone" }).click();
  await expect(anonymousPage).toHaveURL(
    `/login?callbackUrl=${encodeURIComponent(`/plans/${publication.id}`)}`,
  );
  await anonymousPage.goBack();
  await anonymousPage.getByRole("link", { name: "Three peaceful temple days in Kyoto" }).click();

  await expect(anonymousPage).toHaveURL(`/plans/${publication.id}`);
  await expect(
    anonymousPage.getByRole("heading", { name: "Three peaceful temple days in Kyoto" }),
  ).toBeVisible();
  // UI-02: the header cover is a 4:3 postcard (`aspect-[4/3]`) and loads the 1600 file.
  await expectCoverOrFallback(
    anonymousPage.locator('article header [data-cover-key="mountain-temple"]'),
    "mountain-temple",
    1600,
    4 / 3,
  );
  await expect(anonymousPage.getByRole("link", { name: "Explore", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const anonymousCloneResponse = await anonymousPage.request.post(
    `/api/v1/public-plans/${publication.id}/clone`,
    {
      data: { startDate: "2028-04-15" },
      headers: { origin: "http://localhost:3000" },
    },
  );
  expect(anonymousCloneResponse.status()).toBe(401);

  await anonymousPage.getByRole("link", { name: "Use this itinerary" }).click();
  await expect(anonymousPage.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  const loginUrl = new URL(anonymousPage.url());
  expect(loginUrl.pathname).toBe("/login");
  expect(loginUrl.searchParams.get("callbackUrl")).toBe(`/plans/${publication.id}`);

  const clonerContext = await browser.newContext();
  await clonerContext.route(MAP_TILE_REQUESTS, (route) => route.abort());
  const clonerPage = await clonerContext.newPage();
  await registerVerifyAndLogin(clonerPage, "M8 Cloner", "m8-cloner@example.com");
  await clonerPage.goto(`/plans/${publication.id}`);
  await clonerPage.getByRole("button", { name: "Use this itinerary" }).click();
  const cloneDialog = clonerPage.getByRole("dialog", { name: "Create a trip from this itinerary" });
  await expect(cloneDialog.getByText("Kyoto, Japan")).toBeVisible();
  await expect(cloneDialog.getByText("3 days")).toBeVisible();
  await cloneDialog.getByLabel("Trip name").fill("My independent Kyoto plan");
  await cloneDialog.getByLabel("Departure date").fill("2028-04-15");
  await cloneDialog.getByLabel("Currency").fill("usd");

  const [cloneResponse] = await Promise.all([
    clonerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/public-plans/${publication.id}/clone`) &&
        response.request().method() === "POST",
    ),
    cloneDialog.getByRole("button", { name: "Create private trip" }).click(),
  ]);
  expect(cloneResponse.status()).toBe(201);
  const cloned = (await cloneResponse.json()) as CloneTripResponse;
  expect(cloned).toMatchObject({
    name: "My independent Kyoto plan",
    destination: "Kyoto, Japan",
    startDate: "2028-04-15",
    endDate: "2028-04-17",
    currency: "USD",
    planMode: "EDIT",
    currentUserRole: "OWNER",
    attribution: {
      publicPlanId: publication.id,
      authorName: "M8 Publisher",
      publicLinkAvailable: true,
    },
  });
  await expect(clonerPage).toHaveURL(`/trips/${cloned.id}`);
  await expect(
    clonerPage.getByRole("heading", { name: "My independent Kyoto plan" }).first(),
  ).toBeVisible();
  await expect(clonerPage.getByText("Just you so far")).toBeVisible();
  await expect(clonerPage.getByText("Original author: M8 Publisher")).toBeVisible();
  await expect(clonerPage.getByRole("link", { name: "View original plan" })).toHaveAttribute(
    "href",
    `/plans/${publication.id}`,
  );

  const cloneTripResponse = await clonerPage.request.get(`/api/v1/trips/${cloned.id}`);
  expect(cloneTripResponse.status()).toBe(200);
  const clonedTrip = (await cloneTripResponse.json()) as CloneTripResponse & {
    coverKey: string | null;
  };
  // Clone keeps the public plan's cover (plan 26 C2).
  expect(clonedTrip.coverKey).toBe("mountain-temple");
  expect(clonedTrip).toMatchObject({
    id: cloned.id,
    name: cloned.name,
    destination: cloned.destination,
    startDate: cloned.startDate,
    endDate: cloned.endDate,
    currency: cloned.currency,
    planMode: cloned.planMode,
    currentUserRole: cloned.currentUserRole,
    attribution: cloned.attribution,
  });

  await clonerPage.goto(`/trips/${cloned.id}/plan`);
  await expect(clonerPage.getByRole("status").getByText("Connected", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  const clonedItinerary = clonerPage.getByRole("region", { name: "Collaborative plan" });
  await expect(
    clonedItinerary.getByRole("button", { name: "Remove Nanzen-ji Temple from day 1" }),
  ).toBeVisible();
  await expect(clonedItinerary.getByText("09:30", { exact: true })).toBeVisible();
  await expect(clonedItinerary.getByText("Walk through the quiet garden.")).toBeVisible();

  const clonedPlacesResponse = await clonerPage.request.get(`/api/v1/trips/${cloned.id}/places`);
  expect(clonedPlacesResponse.status()).toBe(200);
  const [clonedPlace] = (await clonedPlacesResponse.json()) as PlaceResponse[];
  expect(clonedPlace).toMatchObject({ name: "Nanzen-ji Temple" });
  expect(clonedPlace.id).not.toBe(sourcePlace.id);

  const cloneEditResponse = await clonerPage.request.patch(
    `/api/v1/trips/${cloned.id}/places/${clonedPlace.id}`,
    {
      data: { name: "Clone-only tea stop" },
      headers: { origin: "http://localhost:3000" },
    },
  );
  expect(cloneEditResponse.status()).toBe(200);
  const unchangedSourcePlaces = await ownerPage.request.get(`/api/v1/trips/${tripId}/places`);
  expect(unchangedSourcePlaces.status()).toBe(200);
  expect(((await unchangedSourcePlaces.json()) as PlaceResponse[])[0]?.name).toBe(
    "Nanzen-ji Temple",
  );
  const unchangedPublicPlan = await clonerPage.request.get(
    `/api/v1/public-plans/${publication.id}`,
  );
  expect(unchangedPublicPlan.status()).toBe(200);
  expect(
    (await unchangedPublicPlan.json()) as { snapshot: { places: PlaceResponse[] } },
  ).toMatchObject({ snapshot: { places: [{ name: "Nanzen-ji Temple" }] } });

  await anonymousPage.setViewportSize({ width: 390, height: 844 });
  await anonymousPage.goto(`/plans/${publication.id}`);
  await expect(
    anonymousPage.getByRole("heading", { name: "Three peaceful temple days in Kyoto" }),
  ).toBeVisible();
  expect(
    await anonymousPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
  await anonymousPage.getByRole("button", { name: "Open navigation menu" }).click();
  await expect(
    anonymousPage.getByRole("dialog").getByRole("link", { name: "Explore" }),
  ).toHaveAttribute("aria-current", "page");
  await anonymousPage.getByRole("button", { name: "Close panel" }).click();

  // Light is the default whatever the device prefers; pick Dark the way a person does (saved).
  await anonymousPage.evaluate(() => localStorage.setItem("tripshare-theme", "dark"));
  await anonymousPage.reload();
  await expect(
    anonymousPage.getByRole("heading", { name: "Three peaceful temple days in Kyoto" }),
  ).toBeVisible();
  expect(
    await anonymousPage
      .locator("html")
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe("rgb(19, 27, 45)");
  expect(runtimeErrors).toEqual([]);

  await ownerPage.getByRole("button", { name: "Stop sharing" }).click();
  const confirmation = ownerPage.getByRole("dialog", { name: "Stop sharing this plan?" });
  const [unpublishResponse] = await Promise.all([
    ownerPage.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "DELETE",
    ),
    confirmation.getByRole("button", { name: "Confirm stop sharing" }).click(),
  ]);
  expect(unpublishResponse.status()).toBe(204);

  await clonerPage.goto(`/trips/${cloned.id}`);
  await expect(
    clonerPage.getByRole("heading", { name: "My independent Kyoto plan" }).first(),
  ).toBeVisible();
  await expect(clonerPage.getByText("Original author: M8 Publisher")).toBeVisible();
  await expect(clonerPage.getByRole("link", { name: "View original plan" })).toHaveCount(0);
  const hiddenSourceTripResponse = await clonerPage.request.get(`/api/v1/trips/${cloned.id}`);
  expect(hiddenSourceTripResponse.status()).toBe(200);
  expect((await hiddenSourceTripResponse.json()) as CloneTripResponse).toMatchObject({
    id: cloned.id,
    attribution: {
      publicPlanId: publication.id,
      authorName: "M8 Publisher",
      publicLinkAvailable: false,
    },
  });

  await clonerPage.goto(`/trips/${cloned.id}/plan`);
  await expect(clonerPage.getByRole("status").getByText("Connected", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(
    clonerPage.getByRole("button", { name: "Remove Clone-only tea stop from day 1" }),
  ).toBeVisible();

  await anonymousPage.reload();
  await expect(anonymousPage.getByRole("heading", { name: "Itinerary not found" })).toBeVisible();
  await anonymousPage.goto("/discover?q=temple&destination=Kyoto%2C+Japan&durationDays=3");
  await expect(
    anonymousPage.getByRole("heading", { name: "No matching itineraries" }),
  ).toBeVisible();
  expect(runtimeErrors).toEqual([]);

  await clonerContext.close();
  await anonymousContext.close();
  await ownerContext.close();
});
