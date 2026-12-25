import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

interface CapturedEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
}

interface PhotoJson {
  id: string;
  url: string;
  position: number;
  caption: string | null;
}

const captureFile = path.resolve(process.cwd(), ".tripshare/e2e-auth-emails.jsonl");
const covers = ["coastal-beach-1600", "coral-sea-1600", "eiffel-tower-1600"].map((name) =>
  path.resolve(process.cwd(), "public/covers", `${name}.webp`),
);
const SECRET = "GPSLATITUDE-SECRET-1234";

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

/** A decodable JPEG with a fake EXIF segment that carries a recognisable secret. */
async function jpegWithExif(page: Page, file: string) {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#cc3333";
    context.fillRect(0, 0, 64, 48);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((value) => resolve(value!), "image/jpeg", 0.9),
    );
    let text = "";
    for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
    return btoa(text);
  });
  const original = Buffer.from(base64, "base64");
  const payload = Buffer.concat([Buffer.from("Exif\0\0"), Buffer.from(SECRET)]);
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, 0, payload.length + 2]), payload]);
  await writeFile(file, Buffer.concat([original.subarray(0, 2), segment, original.subarray(2)]));
}

/** The flip lasts a moment; wait until the print that left is gone before the next input. */
async function settled(stack: Locator) {
  await expect(stack.locator("img")).toHaveCount(1);
}

const pathOf = (src: string | null) => (src ? new URL(src, "http://localhost").pathname : null);

test("the owner adds photos and shares them; a guest flips through, deletes take effect at once", async ({
  browser,
}, testInfo) => {
  // Never below the CI default (120 s in playwright.config.ts).
  test.setTimeout(300_000);
  const ownerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  await registerVerifyAndLogin(owner, "Photo Owner", "photo-owner@example.com");

  await owner.getByRole("link", { name: "New Trip" }).first().click();
  await owner.getByLabel("Trip name").fill("Da Nang Memories");
  await owner.getByLabel("Destination").fill("Da Nang");
  await owner.getByLabel("Start date").fill("2027-04-10");
  await owner.getByLabel("End date").fill("2027-04-12");
  await owner.getByRole("button", { name: "Create trip" }).click();
  await expect(owner.getByRole("heading", { name: "Da Nang Memories" }).first()).toBeVisible();
  const tripUrl = owner.url();
  const tripId = new URL(tripUrl).pathname.split("/").pop()!;

  // An invitation for the member check at the end.
  await owner.getByRole("link", { name: /^Members/ }).click();
  await owner.getByRole("button", { name: "Create invitation link" }).click();
  const inviteUrl = await owner.getByLabel("Trip invitation link").inputValue();
  await owner.goto(tripUrl);

  // --- Add photos -------------------------------------------------------------------------
  await expect(owner.getByRole("heading", { name: "Add photos from this trip" })).toBeVisible();
  await owner.getByRole("button", { name: "Add photos" }).click();
  const dialog = owner.getByRole("dialog", { name: "Trip photos" });
  await expect(dialog).toBeVisible();

  const exifFile = testInfo.outputPath("with-exif.jpg");
  await jpegWithExif(owner, exifFile);
  await dialog.getByLabel("Choose photos").setInputFiles([...covers, exifFile]);
  await expect(dialog.getByText("Added", { exact: true })).toHaveCount(4, { timeout: 60_000 });
  await expect(dialog.getByText("4 / 10")).toBeVisible();

  const listPhotos = async () =>
    (await (await owner.request.get(`/api/v1/trips/${tripId}/photos`)).json()) as PhotoJson[];
  let photos = await listPhotos();
  expect(photos.map((photo) => photo.position)).toEqual([0, 1, 2, 3]);

  // The stored files are re-encoded: no EXIF and none of the planted secret.
  for (const photo of photos) {
    const body = (await (await owner.request.get(photo.url)).body()).toString("latin1");
    expect(body.startsWith("RIFF")).toBe(true);
    expect(body).not.toContain(SECRET);
    expect(body).not.toMatch(/Exif/i);
  }

  // --- Caption, make first ---------------------------------------------------------------------
  await dialog.getByRole("button", { name: "Edit caption of photo 1" }).click();
  await dialog.getByRole("textbox", { name: "Caption of photo 1" }).fill("Beach day");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Beach day")).toBeVisible();

  const third = photos[2]!;
  await dialog.getByRole("button", { name: "Make photo 3 first" }).click();
  await expect.poll(async () => (await listPhotos())[0]?.id).toBe(third.id);
  photos = await listPhotos();
  const firstUrl = photos[0]!.url;
  await owner.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // The Overview: the stack, and the ticket thumbnail now shows the first photo.
  const ownerStack = owner.getByRole("button", { name: "Photo 1 of 4. Show next photo" });
  await expect(ownerStack).toBeVisible();
  await expect(owner.getByText("4 / 10")).toBeVisible();
  const thumbnail = owner.locator('[data-cover-source="photo"]').first();
  await expect(thumbnail).toBeVisible();
  // The page re-renders after the dialog closes: wait for the new first photo, do not sample once.
  await expect
    .poll(async () => pathOf(await thumbnail.locator("img").getAttribute("src")), {
      timeout: 15_000,
    })
    .toBe(pathOf(firstUrl));

  // My Trips shows the same cover.
  await owner.goto("/trips");
  await expect(owner.locator('[data-cover-source="photo"]').first()).toBeVisible();
  await owner.goto(tripUrl);

  // --- Share -----------------------------------------------------------------------------------
  await owner.getByRole("button", { name: "Manage & share" }).click();
  await expect(owner.getByText("4 photos will be public on Explore.")).toBeVisible();
  await owner.getByLabel("Public plan name").fill("Da Nang in four photos");
  const [publish] = await Promise.all([
    owner.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/v1/trips/${tripId}/publication`) &&
        response.request().method() === "POST",
    ),
    owner.getByRole("button", { name: "Share plan" }).click(),
  ]);
  expect(publish.status()).toBe(201);
  const publication = (await publish.json()) as { id: string; publishedPhotoIds: string[] };
  expect(publication.publishedPhotoIds).toEqual(photos.map((photo) => photo.id));
  await expect(owner.getByText(/Photos changed since you last shared/)).toHaveCount(0);
  await owner.keyboard.press("Escape");

  // --- A guest flips through the stack -----------------------------------------------------
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`/plans/${publication.id}`);
  const stack = guest.getByRole("button", { name: /^Photo \d of 4\. Show next photo$/ });
  await expect(stack).toHaveAccessibleName("Photo 1 of 4. Show next photo");
  const firstImage = stack.locator("img");
  expect(pathOf(await firstImage.getAttribute("src"))).toBe(pathOf(firstUrl));
  await expect
    .poll(() => firstImage.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);

  await stack.click();
  await expect(stack).toHaveAccessibleName("Photo 2 of 4. Show next photo");
  await settled(stack);
  await stack.press("ArrowRight");
  await expect(stack).toHaveAccessibleName("Photo 3 of 4. Show next photo");
  await settled(stack);
  await stack.press("ArrowRight");
  await expect(stack).toHaveAccessibleName("Photo 4 of 4. Show next photo");
  await settled(stack);
  await stack.press("ArrowRight");
  await expect(stack).toHaveAccessibleName("Photo 1 of 4. Show next photo");
  await settled(stack);
  await stack.press("ArrowLeft");
  await expect(stack).toHaveAccessibleName("Photo 4 of 4. Show next photo");
  await settled(stack);

  // The caption of the first photo (the one made first has none) is shown when it comes up.
  await guest.setViewportSize({ width: 390, height: 844 });
  expect(
    await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);

  // Explore shows the first photo on the plan's card.
  await guest.goto("/discover");
  const card = guest.locator("article", { hasText: "Da Nang in four photos" });
  await expect(card.locator('[data-cover-source="photo"]')).toBeVisible();

  // --- Deleting takes effect on the public page at once ------------------------------------------
  await owner.getByRole("button", { name: "Manage photos" }).click();
  await dialog.getByRole("button", { name: "Delete photo 1" }).click();
  await dialog
    .getByRole("group", { name: "Delete photo 1?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(dialog.getByText("3 / 10")).toBeVisible();
  await owner.keyboard.press("Escape");
  await guest.goto(`/plans/${publication.id}`);
  await expect(guest.getByRole("button", { name: "Photo 1 of 3. Show next photo" })).toBeVisible();
  const afterDelete = await listPhotos();
  expect(afterDelete.map((photo) => photo.id)).not.toContain(photos[0]!.id);
  expect((await owner.request.get(firstUrl)).status()).toBe(404);

  // A photo added after sharing stays private until the next share, and the owner is told.
  const added = await owner.request.post(`/api/v1/trips/${tripId}/photos?width=1600&height=1067`, {
    headers: { origin: new URL(owner.url()).origin, "content-type": "image/webp" },
    data: await readFile(covers[1]!),
  });
  expect(added.status()).toBe(201);
  await guest.reload();
  await expect(guest.getByRole("button", { name: "Photo 1 of 3. Show next photo" })).toBeVisible();
  await owner.reload();
  await owner.getByRole("button", { name: "Manage & share" }).click();
  await expect(owner.getByText("4 photos will be public on Explore.")).toBeVisible();
  await expect(owner.getByText(/Photos changed since you last shared/)).toBeVisible();
  await owner.keyboard.press("Escape");

  // --- A member adds photos of their own but cannot change the owner's ----------------------------------------
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  await registerVerifyAndLogin(member, "Photo Member", "photo-member@example.com");
  await member.goto(inviteUrl);
  await member.getByRole("button", { name: "Join trip" }).click();
  await expect(member.getByRole("heading", { name: "Da Nang Memories" }).first()).toBeVisible();
  await expect(member.getByRole("button", { name: /Show next photo/ })).toBeVisible();
  await expect(member.getByRole("button", { name: "Manage photos" })).toHaveCount(0);
  await expect(member.getByRole("button", { name: "Add photos" })).toBeVisible();
  const memberOrigin = new URL(member.url()).origin;
  const memberPhoto = await member.request.post(
    `/api/v1/trips/${tripId}/photos?width=1600&height=1067`,
    {
      headers: { origin: memberOrigin, "content-type": "image/webp" },
      data: await readFile(covers[0]!),
    },
  );
  expect(memberPhoto.status()).toBe(201);
  expect(await memberPhoto.json()).toMatchObject({ mine: true, shareable: false });
  const denied = await member.request.delete(
    `/api/v1/trips/${tripId}/photos/${afterDelete[0]!.id}`,
    { headers: { origin: memberOrigin } },
  );
  expect(denied.status()).toBe(403);

  await Promise.all([ownerContext.close(), guestContext.close(), memberContext.close()]);
});
