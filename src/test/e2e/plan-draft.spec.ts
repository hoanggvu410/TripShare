// AI-01 F1: draft a trip with AI, review it and create a Trip from it; the draft is never kept.
// `POST /api/v1/plan-drafts` is answered by `page.route` with a fixed PlanDraftDto, so CI never
// calls an AI provider or the geocoder. The Trip is created through the real
// `POST /api/v1/plan-drafts/trips` route (AI-01 B1). The page needs `isPlanDraftEnabled()`, so the
// dev server must see an `AI_API_KEY` (any value; the stub answers before the server is reached).
import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import type { PlanDraftDto } from "@/modules/community/domain/plan-draft";
import type {
  DestinationSuggestionDto,
  DestinationSuggestResponseDto,
} from "@/modules/planning/domain/dto";

interface CapturedEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
}

interface TripResponse {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: "EDIT";
  currentUserRole: "OWNER";
  attribution: null;
}

interface PlaceResponse {
  id: string;
  name: string;
}

// Map tiles are aborted so tests never depend on a tile provider (OpenStreetMap fallback or CARTO).
const MAP_TILE_REQUESTS =
  /^https:\/\/(?:[a-z]\.)?tile\.openstreetmap\.org\/|^https:\/\/basemaps\.cartocdn\.com\//;

const captureFile = path.resolve(process.cwd(), ".tripshare/e2e-auth-emails.jsonl");

// Plan 29 D9, verbatim.
const PRIVACY_NOTICE =
  "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note.";

// Wave A suggestion fixtures in the frozen DestinationSuggestionDto shape.
const hoiAn: DestinationSuggestionDto = {
  name: "Hội An",
  label: "Hội An · Quảng Nam, Việt Nam",
  countryCode: "VN",
  latitude: 15.8801,
  longitude: 108.338,
  extent: { west: 108.27, south: 15.83, east: 108.42, north: 15.95 },
  kind: "city",
};
const kyoto: DestinationSuggestionDto = {
  name: "Kyoto",
  label: "Kyoto · Kyoto Prefecture, Japan",
  countryCode: "JP",
  latitude: 35.0116,
  longitude: 135.7681,
  extent: null,
  kind: "city",
};

// Budget ranges for "Medium" (plan 30 A-D2); a no-break space sits before ₫.
const DOMESTIC_MEDIUM =
  /^In Vietnam: 500,000–2,000,000\s₫\/person\/day · estimate, flights excluded$/;
const ABROAD_MEDIUM = /^Abroad: 1,500,000–4,000,000\s₫\/person\/day · estimate, flights excluded$/;

const draft: PlanDraftDto = {
  title: "2 ngày Hội An: phố cổ và biển",
  destination: "Hội An, Quảng Nam, Việt Nam",
  durationDays: 2,
  snapshot: {
    schemaVersion: 1,
    notes: "Hai ngày chậm rãi ở phố cổ.\n• Mang theo tiền mặt",
    places: [
      {
        key: "place_1",
        name: "Chùa Cầu",
        address: "Nguyễn Thị Minh Khai, Hội An",
        latitude: 15.8771,
        longitude: 108.3263,
        category: "landmark",
      },
      {
        key: "place_2",
        name: "Bánh mì Phượng",
        address: "2B Phan Châu Trinh, Hội An",
        latitude: 15.8789,
        longitude: 108.3301,
        category: "restaurant",
      },
      {
        key: "place_3",
        name: "Biển An Bàng",
        address: "An Bàng, Hội An",
        latitude: 15.9121,
        longitude: 108.3417,
        category: "beach",
      },
    ],
    days: [
      {
        dayIndex: 1,
        notes: "Phố cổ và sông Hoài",
        items: [
          { placeKey: "place_1", order: 0, startTime: "08:30", notes: "Khoảng 45 phút." },
          { placeKey: "place_2", order: 1, startTime: "11:30", notes: "Khoảng 30 phút." },
        ],
      },
      {
        dayIndex: 2,
        notes: "Biển An Bàng",
        items: [{ placeKey: "place_3", order: 0, startTime: "09:00", notes: "Khoảng 2 giờ." }],
      },
    ],
  },
  dropped: [{ dayIndex: 2, name: "Quán Không Tên", reason: "NOT_FOUND" }],
  emptyDays: [],
  interestCoverage: { food: 1, history: 1, beach: 1 },
  generatedAt: "2026-10-25T08:00:00.000Z",
};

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
  // Wave A A-D12 (WA-A4): the create-account form asks for the password twice.
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.goto(await verificationLink(email));
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(page.getByText("Email verified. Sign in to continue.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Where to next/ })).toBeVisible();
}

test("a traveller drafts a trip with AI, reviews it and creates a private Trip from it", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext();
  await context.route(MAP_TILE_REQUESTS, (route) => route.abort());
  const page = await context.newPage();

  const draftRequests: unknown[] = [];
  await page.route(
    (url) => url.pathname === "/api/v1/plan-drafts",
    async (route) => {
      draftRequests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(draft),
      });
    },
  );

  // Wave A: destination suggestions are stubbed too, so the browser test never needs Photon.
  const suggestQueries: string[] = [];
  await page.route(
    (url) => url.pathname === "/api/v1/destinations/suggest",
    async (route) => {
      const query = new URL(route.request().url()).searchParams.get("q") ?? "";
      suggestQueries.push(query);
      const results = query.toLowerCase().startsWith("kyo") ? [kyoto] : [hoiAn];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results } satisfies DestinationSuggestResponseDto),
      });
    },
  );

  await registerVerifyAndLogin(page, "AI-01 Planner", "ai01-planner@example.com");

  await page.goto("/trips/new");
  await page.getByRole("link", { name: "Plan with AI" }).click();
  await expect(page).toHaveURL("/trips/new/draft");
  await expect(page.getByRole("heading", { level: 1, name: "Plan with AI" })).toBeVisible();
  await expect(page.getByText(PRIVACY_NOTICE)).toBeVisible();

  // Free text counts as domestic (A-D6); picking a foreign suggestion switches the ranges.
  const budgetRange = page.getByRole("group", { name: "Budget" }).locator("p");
  await expect(budgetRange).toHaveText(DOMESTIC_MEDIUM);
  const destination = page.getByRole("combobox", { name: "Destination" });
  await destination.fill("Kyo");
  await page.getByRole("option", { name: /Kyoto/ }).click();
  await expect(destination).toHaveValue("Kyoto");
  await expect(budgetRange).toHaveText(ABROAD_MEDIUM);

  await destination.fill("Hội An");
  await page.getByRole("option", { name: /Hội An/ }).click();
  await expect(destination).toHaveValue("Hội An");
  await expect(budgetRange).toHaveText(DOMESTIC_MEDIUM);
  expect(suggestQueries).toEqual(["Kyo", "Hội An"]);

  await page.getByRole("button", { name: "Fewer days" }).click();
  await expect(page.getByLabel("Days", { exact: true })).toHaveValue("2");
  for (const interest of ["Food", "History", "Beaches"]) {
    await page.getByText(interest, { exact: true }).click();
  }
  await page.getByText("Relaxed", { exact: true }).click();
  await page.getByLabel(/^Note/).fill("No seafood");
  await page.getByRole("button", { name: "Draft my trip" }).click();

  await expect(page.getByRole("heading", { level: 1, name: draft.title })).toBeVisible();
  expect(draftRequests).toEqual([
    {
      destination: "Hội An",
      days: 2,
      interests: ["food", "history", "beach"],
      pace: "relaxed",
      budget: "moderate",
      group: "friends",
      note: "No seafood",
      destinationPlace: {
        name: hoiAn.name,
        countryCode: "VN",
        latitude: hoiAn.latitude,
        longitude: hoiAn.longitude,
        extent: hoiAn.extent,
        kind: hoiAn.kind,
      },
      language: "en",
    },
  ]);
  await expect(page.getByText("AI draft — check opening hours before you go")).toBeVisible();
  await expect(page.getByText("1 suggested place couldn't be placed on the map.")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Suggested, but not on the map" }).getByRole("definition"),
  ).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Day 2" })).toBeVisible();

  expect(draftRequests).toHaveLength(1);

  await page.getByRole("button", { name: "Create trip" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a trip from this draft" });
  await expect(dialog.getByText(draft.destination)).toBeVisible();
  await dialog.getByLabel("Trip name").fill("Hội An with friends");
  await dialog.getByLabel("Departure date").fill("2028-05-01");
  await dialog.getByLabel("Currency").selectOption("USD");

  const [createResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/plan-drafts/trips" &&
        response.request().method() === "POST",
    ),
    dialog.getByRole("button", { name: "Create private trip" }).click(),
  ]);
  expect(createResponse.status()).toBe(201);
  const trip = (await createResponse.json()) as TripResponse;
  expect(trip).toMatchObject({
    name: "Hội An with friends",
    destination: draft.destination,
    startDate: "2028-05-01",
    endDate: "2028-05-02",
    currency: "USD",
    planMode: "EDIT",
    currentUserRole: "OWNER",
    attribution: null,
  });

  await expect(page).toHaveURL(`/trips/${trip.id}/plan`);
  await expect(page.getByRole("status").getByText("Connected", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  const itinerary = page.getByRole("region", { name: "Collaborative plan" });
  await expect(itinerary.getByRole("button", { name: "Remove Chùa Cầu from day 1" })).toBeVisible();
  await expect(
    itinerary.getByRole("button", { name: "Remove Bánh mì Phượng from day 1" }),
  ).toBeVisible();
  // The Plan shows one day at a time (UI-02 day picker).
  await itinerary
    .getByRole("group", { name: "Choose a day" })
    .getByRole("button", { name: /^Day 2/ })
    .click();
  await expect(
    itinerary.getByRole("button", { name: "Remove Biển An Bàng from day 2" }),
  ).toBeVisible();

  const placesResponse = await page.request.get(`/api/v1/trips/${trip.id}/places`);
  expect(placesResponse.status()).toBe(200);
  const places = (await placesResponse.json()) as PlaceResponse[];
  expect(places.map((place) => place.name).sort()).toEqual(
    ["Bánh mì Phượng", "Biển An Bàng", "Chùa Cầu"].sort(),
  );

  // Nothing is kept: opening Plan with AI again shows an empty form, not the earlier draft.
  await page.goto("/trips/new/draft");
  await expect(page.getByLabel("Destination")).toHaveValue("");
  await expect(page.getByRole("heading", { level: 1, name: draft.title })).toHaveCount(0);

  await context.close();
});
