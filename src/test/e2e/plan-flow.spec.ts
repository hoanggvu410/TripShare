import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

interface CapturedEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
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

test("OWNER and MEMBER complete the M3 Place and Comment flow", async ({ browser }) => {
  // Each plan-mode change calls the Liveblocks API several times on the server; one change has
  // taken 30-40 s against the real service, so leave room for two of them.
  test.setTimeout(300_000);
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await ownerContext.route(MAP_TILE_REQUESTS, (route) => route.abort());
  await registerVerifyAndLogin(ownerPage, "M3 Owner", "m3-owner@example.com");
  await ownerPage.getByRole("link", { name: "New Trip" }).first().click();
  await ownerPage.getByLabel("Trip name").fill("Da Nang Plan");
  await ownerPage.getByLabel("Destination").fill("Da Nang");
  await ownerPage.getByLabel("Start date").fill("2026-11-12");
  await ownerPage.getByLabel("End date").fill("2026-11-15");
  await ownerPage.getByRole("button", { name: "Create trip" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Da Nang Plan" }).first()).toBeVisible();
  const tripUrl = ownerPage.url();
  const tripId = new URL(tripUrl).pathname.split("/").pop()!;

  await ownerPage.getByRole("link", { name: /^Members/ }).click();
  await ownerPage.getByRole("button", { name: "Create invitation link" }).click();
  const inviteUrl = await ownerPage.getByLabel("Trip invitation link").inputValue();

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await memberContext.route(MAP_TILE_REQUESTS, (route) => route.abort());
  const memberPassword = await registerVerifyAndLogin(
    memberPage,
    "M3 Member",
    "m3-member@example.com",
  );
  await memberContext.clearCookies();
  await memberPage.goto(inviteUrl);
  await memberPage.getByLabel("Email").fill("m3-member@example.com");
  await memberPage.getByLabel("Password", { exact: true }).fill(memberPassword);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await memberPage.getByRole("button", { name: "Join trip" }).click();

  // FEAT-01-F1: search -> select -> save. The place-search API is stubbed, so
  // neither the app server nor the browser contacts Photon during E2E.
  const placeSearchRequests: Array<{ path: string; q: string | null }> = [];
  const photonRequests: string[] = [];
  ownerPage.on("request", (request) => {
    if (new URL(request.url()).hostname.includes("photon")) photonRequests.push(request.url());
  });
  await ownerPage.route("**/place-search**", async (route) => {
    const url = new URL(route.request().url());
    placeSearchRequests.push({ path: url.pathname, q: url.searchParams.get("q") });
    await route.fulfill({
      json: {
        results: [
          {
            name: "My Khe Beach",
            address: "Vo Nguyen Giap, Son Tra, Da Nang, Vietnam",
            latitude: 16.0544,
            longitude: 108.2461,
            category: "beach",
          },
          {
            name: "My Khe Beach Hotel",
            address: "Da Nang, Vietnam",
            latitude: 16.0611,
            longitude: 108.2442,
            category: "hotel",
          },
        ],
      },
    });
  });
  await ownerPage.goto(`${tripUrl}/plan`);
  await expect(ownerPage.getByText("No places yet")).toBeVisible();
  await ownerPage.getByRole("button", { name: "Add place" }).click();
  await expect(ownerPage.getByRole("dialog")).toBeVisible();
  const placeSearch = ownerPage.getByRole("combobox", { name: "Search for a place" });
  await expect(placeSearch).toBeFocused();
  await placeSearch.pressSequentially("My Khe");
  const suggestions = ownerPage.getByRole("listbox", { name: "Place suggestions" });
  await expect(suggestions.getByRole("option")).toHaveCount(2);
  await expect(
    ownerPage.getByText("Search by Photon and LocationIQ.com · © OpenStreetMap contributors"),
  ).toBeVisible();
  expect(placeSearchRequests).toEqual([
    { path: `/api/v1/trips/${tripId}/place-search`, q: "My Khe" },
  ]);
  await placeSearch.press("ArrowDown");
  await expect(placeSearch).toHaveAttribute("aria-activedescendant", /option/);
  await placeSearch.press("Enter");
  await expect(suggestions).toHaveCount(0);
  await expect(ownerPage.getByLabel("Place name")).toHaveValue("My Khe Beach");
  await expect(ownerPage.getByLabel("Address")).toHaveValue(
    "Vo Nguyen Giap, Son Tra, Da Nang, Vietnam",
  );
  await expect(ownerPage.getByLabel("Place type")).toHaveValue("beach");
  await expect(ownerPage.getByLabel("Latitude")).toHaveValue("16.054400");
  await expect(ownerPage.getByLabel("Longitude")).toHaveValue("108.246100");
  // Filled fields stay editable before saving.
  await ownerPage.getByLabel("Place type").fill("ATTRACTION");
  await ownerPage.getByRole("button", { name: "Save place" }).click();
  // After saving, the sheet stays open on the place detail (a modal, so the list behind it is
  // hidden from the accessibility tree until the panel closes).
  const savedPlaceDetail = ownerPage.getByRole("dialog", { name: "My Khe Beach" });
  await expect(savedPlaceDetail.getByRole("heading", { name: "My Khe Beach" })).toBeVisible();
  await expect(savedPlaceDetail.getByRole("term")).toHaveText(["Place type", "Coordinates"]);
  await expect(savedPlaceDetail.getByRole("definition")).toHaveText([
    "ATTRACTION",
    "16.0544, 108.2461",
  ]);
  await ownerPage.getByRole("button", { name: "Close panel" }).click();
  await expect(savedPlaceDetail).toHaveCount(0);
  await expect(
    ownerPage.getByRole("region", { name: "Saved places" }).getByRole("button", {
      name: /^1\s*My Khe Beach/,
    }),
  ).toBeVisible();
  await expect(ownerPage.locator(".leaflet-marker-icon")).toHaveCount(1);
  expect(photonRequests).toEqual([]);
  // The single map marker opens the same place detail.
  await ownerPage.locator(".leaflet-marker-icon").click();
  await expect(savedPlaceDetail.getByRole("heading", { name: "My Khe Beach" })).toBeVisible();
  await ownerPage.getByRole("button", { name: "Close panel" }).click();
  await expect(savedPlaceDetail).toHaveCount(0);

  // M9-F7-1: "Manage & share" opened on the Plan tab stays above the plan list and map,
  // on a phone-sized screen (list is a bottom sheet) and on desktop.
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await ownerPage.setViewportSize(viewport);
    await ownerPage.getByRole("button", { name: "Manage & share" }).click();
    const manageDialog = ownerPage.getByRole("dialog", { name: "Manage trip" });
    await expect(manageDialog).toBeVisible();
    const box = (await manageDialog.boundingBox())!;
    // The element painted near the dialog's bottom edge must belong to the dialog itself.
    const onTop = await manageDialog.evaluate(
      (dialog, [x, y]) => dialog.contains(document.elementFromPoint(x, y)),
      [box.x + box.width / 2, box.y + box.height - 24] as const,
    );
    expect(onTop).toBe(true);
    await ownerPage.keyboard.press("Escape");
    await expect(manageDialog).toHaveCount(0);
  }
  await ownerPage.setViewportSize({ width: 1280, height: 720 });

  await memberPage.goto(`${tripUrl}/plan`);
  await expect(memberPage.getByText("My Khe Beach").first()).toBeVisible();
  const ownerItinerary = ownerPage.getByRole("region", { name: "Collaborative plan" });
  const memberItinerary = memberPage.getByRole("region", { name: "Collaborative plan" });
  await expect(ownerPage.getByRole("status").getByText("Connected", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(memberPage.getByRole("status").getByText("Connected", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  // Plan 38 I2: picking a saved place adds it to the day at once.
  await ownerItinerary.getByRole("combobox", { name: "Add a place to Day 1" }).fill("My Khe");
  await ownerItinerary.getByRole("option", { name: /My Khe Beach/ }).click();
  await expect(memberItinerary.locator("ol").first().getByText("My Khe Beach")).toBeVisible();
  // Day and Position in the Edit form replace the old move arrows; nothing is shared before Save.
  await ownerItinerary.getByRole("button", { name: "Edit My Khe Beach" }).first().click();
  const ownerEditForm = ownerItinerary.getByRole("form", { name: "Edit My Khe Beach" });
  await ownerEditForm.getByLabel("Day", { exact: true }).selectOption({ index: 1 });
  await ownerEditForm.getByRole("button", { name: "Save", exact: true }).click();
  await memberItinerary.getByRole("button", { name: /^Day 2/ }).click();
  await expect(
    memberItinerary.getByRole("button", { name: "Remove My Khe Beach from day 2" }),
  ).toBeVisible();
  await memberItinerary.getByRole("button", { name: "Edit My Khe Beach" }).click();
  const memberEditForm = memberItinerary.getByRole("form", { name: "Edit My Khe Beach" });
  await memberEditForm.getByLabel("Note", { exact: true }).fill("Two-browser note");
  await memberEditForm.getByRole("button", { name: "Save", exact: true }).click();
  await ownerItinerary.getByRole("button", { name: /^Day 2/ }).click();
  await expect(ownerItinerary.locator("ol").first().getByText("Two-browser note")).toBeVisible();
  // Map markers are named "N. Place name" too, so open the place from the Saved places list.
  await memberPage
    .getByRole("region", { name: "Saved places" })
    .getByRole("button", { name: /^1\s*My Khe Beach/ })
    .click();
  await expect(memberPage.getByRole("dialog")).toBeVisible();
  await expect(memberPage.getByRole("button", { name: "Edit", exact: true })).toBeVisible();

  await ownerPage.goto(tripUrl);
  await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  const modeResponsePromise = ownerPage.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/trips/${tripId}/plan-mode`) &&
      response.request().method() === "PATCH",
    { timeout: 90_000 },
  );
  await ownerPage
    .getByRole("group", { name: "Plan editing" })
    .getByRole("button", { name: "View-only" })
    .click();
  const modeResponse = await modeResponsePromise;
  expect(modeResponse.status()).toBe(200);
  if (!(await ownerPage.getByRole("dialog", { name: "Manage trip" }).isVisible())) {
    await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  }
  await expect(
    ownerPage
      .getByRole("group", { name: "Plan editing" })
      .getByRole("button", { name: "View-only" }),
  ).toHaveAttribute("aria-pressed", "true", {
    timeout: 30_000,
  });

  await memberPage.getByRole("button", { name: "Edit" }).click();
  await memberPage.getByLabel("Address").fill("Stale update");
  await memberPage.getByRole("button", { name: "Save place" }).click();
  await expect(memberPage.getByRole("alert")).toContainText("view-only");
  await expect(memberPage.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await expect(memberPage.getByRole("button", { name: "Add place" })).toHaveCount(0);

  await memberPage.getByLabel("Write a comment").fill("Best before sunrise");
  await memberPage.getByLabel("Rating (optional)").selectOption("5");
  await memberPage.getByRole("button", { name: "Post comment" }).click();
  await expect(memberPage.getByText("Best before sunrise")).toBeVisible();

  // Poll, and say what the API returned when it fails: a bare "undefined" hides the cause.
  let seen = "no response";
  let comment: { id: string; placeId: string } | undefined;
  await expect
    .poll(
      async () => {
        const placesResponse = await ownerPage.request.get(`/api/v1/trips/${tripId}/places`);
        const places = (await placesResponse.json()) as Array<{ id: string }>;
        const found: Array<{ id: string; placeId: string }> = [];
        for (const place of places) {
          const response = await ownerPage.request.get(
            `/api/v1/trips/${tripId}/places/${place.id}/comments`,
          );
          const list = (await response.json()) as Array<{ id: string; placeId: string }>;
          seen = `places=${places.length} status=${response.status()} comments=${JSON.stringify(list)}`;
          found.push(...list);
        }
        comment = found[0];
        // The last value is what a failure prints.
        return found.length > 0 ? "found" : seen;
      },
      { timeout: 20_000 },
    )
    .toBe("found");
  const deniedDelete = await ownerPage.request.delete(
    `/api/v1/trips/${tripId}/places/${comment!.placeId}/comments/${comment!.id}`,
    { headers: { origin: "http://localhost:3000" } },
  );
  expect(deniedDelete.status()).toBe(403);

  await memberPage.getByRole("button", { name: "Delete your comment" }).click();
  await expect(memberPage.getByText("Best before sunrise")).toHaveCount(0);

  if (!(await ownerPage.getByRole("dialog", { name: "Manage trip" }).isVisible())) {
    await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  }
  // Same as the first change: wait for the slow PATCH itself, then for the refreshed button.
  const editResponsePromise = ownerPage.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/trips/${tripId}/plan-mode`) &&
      response.request().method() === "PATCH",
    { timeout: 90_000 },
  );
  await ownerPage
    .getByRole("group", { name: "Plan editing" })
    .getByRole("button", { name: "Everyone can edit" })
    .click();
  expect((await editResponsePromise).status()).toBe(200);
  if (!(await ownerPage.getByRole("dialog", { name: "Manage trip" }).isVisible())) {
    await ownerPage.getByRole("button", { name: "Manage & share" }).click();
  }
  await expect(
    ownerPage
      .getByRole("group", { name: "Plan editing" })
      .getByRole("button", { name: "Everyone can edit" }),
  ).toHaveAttribute("aria-pressed", "true", {
    timeout: 30_000,
  });
  await memberPage.reload();
  await expect(memberPage.getByRole("button", { name: "Add place" })).toBeVisible();

  await memberPage.setViewportSize({ width: 390, height: 844 });
  await memberPage.locator(".leaflet-marker-icon").click();
  await expect(memberPage.getByRole("dialog")).toBeVisible();
  await expect(memberPage.getByLabel("Write a comment")).toBeVisible();

  await memberContext.close();
  await ownerContext.close();
});
