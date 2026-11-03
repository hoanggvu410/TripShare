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

const MAP_URL =
  "https://www.openstreetmap.org/?mlat=15.880000&mlon=108.330000#map=17/15.880000/108.330000";

// The real AI is never called in E2E (the app env points at a closed port): the browser request is
// answered here with a stream shaped like the server's.
async function stubAssistant(page: Page, onRequest: (body: unknown) => void) {
  await page.route("**/api/v1/assistant/chat", async (route) => {
    onRequest(route.request().postDataJSON());
    const events = [
      { type: "delta", text: "Try cao lầu, then visit [[Chợ Hội An|Hội An, Vietnam]]." },
      {
        type: "places",
        places: [
          {
            name: "Chợ Hội An",
            address: "Trần Phú, Hội An",
            latitude: 15.88,
            longitude: 108.33,
            category: "market",
            mapUrl: MAP_URL,
          },
        ],
      },
      { type: "done" },
    ];
    await route.fulfill({
      status: 200,
      contentType: "application/x-ndjson; charset=utf-8",
      body: events.map((event) => `${JSON.stringify(event)}\n`).join(""),
    });
  });
}

test("a guest is sent to sign in; a traveler asks the assistant on Explore and My Trips", async ({
  browser,
}) => {
  // Never below the CI default (120 s in playwright.config.ts).
  test.setTimeout(240_000);
  const guestContext = await browser.newContext();
  const guestPage = await guestContext.newPage();
  await guestPage.goto("/discover");
  await guestPage.getByRole("link", { name: "Ask TripShare" }).click();
  await expect(guestPage).toHaveURL(/\/login\?callbackUrl=%2Fdiscover/);
  await guestContext.close();

  const context = await browser.newContext();
  const page = await context.newPage();
  const requests: unknown[] = [];
  await stubAssistant(page, (body) => requests.push(body));
  await registerVerifyAndLogin(page, "WC Traveler", "wc-traveler@example.com");

  await page.goto("/discover");
  await page.getByRole("button", { name: "Ask TripShare" }).click();
  const dialog = page.getByRole("dialog", { name: "TripShare assistant" });
  await expect(
    dialog.getByText("AI can make mistakes. Check opening hours and prices before you go."),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "What should I eat in Hội An?" }).click();
  await expect(dialog.getByText("Try cao lầu, then visit Chợ Hội An.")).toBeVisible();
  const places = dialog.getByRole("list", { name: "Places mentioned" });
  await expect(places.getByText("Chợ Hội An")).toBeVisible();
  await expect(places.getByRole("link", { name: "Open Chợ Hội An on the map" })).toHaveAttribute(
    "href",
    MAP_URL,
  );
  expect(requests).toEqual([
    { messages: [{ role: "user", content: "What should I eat in Hội An?" }] },
  ]);

  // A follow-up question carries the earlier turns.
  await dialog.getByRole("textbox", { name: "Message" }).fill("And for breakfast?");
  await dialog.getByRole("textbox", { name: "Message" }).press("Enter");
  await expect(dialog.getByText("And for breakfast?")).toBeVisible();
  await expect.poll(() => requests.length).toBe(2);
  expect((requests[1] as { messages: unknown[] }).messages).toHaveLength(3);

  // New chat starts empty; closing and reopening does too.
  await dialog.getByRole("button", { name: "New chat" }).click();
  await expect(dialog.getByText("Try cao lầu, then visit Chợ Hội An.")).toHaveCount(0);
  await expect(dialog.getByRole("list", { name: "Suggested questions" })).toBeVisible();
  await dialog.getByRole("button", { name: "What should I eat in Hội An?" }).click();
  await expect(dialog.getByText("Try cao lầu, then visit Chợ Hội An.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close panel" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Ask TripShare" }).click();
  await expect(page.getByRole("dialog", { name: "TripShare assistant" })).toBeVisible();
  await expect(page.getByText("Try cao lầu, then visit Chợ Hội An.")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "TripShare assistant" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Ask TripShare" })).toBeFocused();

  // The window floats: the page underneath stays usable while the chat is open.
  await page.getByRole("button", { name: "Ask TripShare" }).click();
  await expect(page.getByRole("dialog", { name: "TripShare assistant" })).toBeVisible();
  await page.getByRole("link", { name: "My Trips" }).first().click();
  await expect(page).toHaveURL(/\/trips$/);

  // My Trips has it too.
  await expect(page.getByRole("button", { name: "Ask TripShare" })).toBeVisible();

  await context.close();
});

test("a traveler picks a trip and adds a suggested place to it", async ({ browser }) => {
  // Never below the CI default (120 s in playwright.config.ts).
  test.setTimeout(240_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests: Array<{ tripId?: string }> = [];
  await stubAssistant(page, (body) => requests.push(body as { tripId?: string }));
  await registerVerifyAndLogin(page, "WC Planner", "wc-planner@example.com");

  await page.getByRole("link", { name: "New Trip" }).first().click();
  await page.getByLabel("Trip name").fill("Hoi An Weekend");
  await page.getByLabel("Destination").fill("Hoi An");
  await page.getByLabel("Start date").fill("2026-12-12");
  await page.getByLabel("End date").fill("2026-12-14");
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(page.getByRole("heading", { name: "Hoi An Weekend" }).first()).toBeVisible();
  const tripId = new URL(page.url()).pathname.split("/")[2];

  await page.goto("/trips");
  await page.getByRole("button", { name: "Ask TripShare" }).click();
  const dialog = page.getByRole("dialog", { name: "TripShare assistant" });
  await dialog.getByRole("combobox", { name: "Trip" }).selectOption(tripId);
  await expect(
    dialog.getByText("The assistant will read this trip's places, days and notes."),
  ).toBeVisible();

  await dialog.getByRole("textbox", { name: "Message" }).fill("Where should we eat?");
  await dialog.getByRole("textbox", { name: "Message" }).press("Enter");
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].tripId).toBe(tripId);

  const add = dialog.getByRole("button", { name: "Add Chợ Hội An to Hoi An Weekend" });
  const [added] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/v1/trips/${tripId}/places` &&
        response.request().method() === "POST",
    ),
    add.click(),
  ]);
  expect(added.status()).toBe(201);
  await expect(dialog.getByText("Added", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open plan" })).toHaveAttribute(
    "href",
    `/trips/${tripId}/plan`,
  );

  const places = (await (
    await page.request.get(`/api/v1/trips/${tripId}/places`)
  ).json()) as Array<{
    name: string;
  }>;
  expect(places.map((place) => place.name)).toEqual(["Chợ Hội An"]);

  // Changing the trip starts a new conversation.
  await dialog.getByRole("combobox", { name: "Trip" }).selectOption("");
  await expect(dialog.getByText("Try cao lầu, then visit Chợ Hội An.")).toHaveCount(0);
  await expect(dialog.getByRole("list", { name: "Suggested questions" })).toBeVisible();

  await context.close();
});
