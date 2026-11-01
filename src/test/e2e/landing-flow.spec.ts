import { expect, test, type Page } from "@playwright/test";

// UI-02: visitors get the landing page; Sign in / Start a trip open as a popup over it (soft
// navigation into the (landing) @modal slot). A typed or redirected /login renders the landing
// page with the same popup open, and closing it lands on /.

test("landing opens sign-in and sign-up as a popup, also for a typed /login", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Where to next, together?" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Hội An" }).click();
  await expect(
    page.getByRole("region", { name: "Day one, on one board." }).getByText("Lantern boat ride"),
  ).toBeVisible();

  // Open with the keyboard: closing must hand focus back to this link (plan 28 §6).
  const headerSignIn = page.getByRole("banner").getByRole("link", { name: "Sign in" });
  await headerSignIn.focus();
  await page.keyboard.press("Enter");
  const signIn = page.getByRole("dialog", { name: "Welcome back" });
  await expect(signIn).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  // The landing stays underneath the popup.
  await expect(
    // The popup hides the page behind it from assistive tech, so include hidden nodes.
    page.getByRole("heading", {
      level: 1,
      name: "Where to next, together?",
      includeHidden: true,
    }),
  ).toBeAttached();

  await signIn.getByRole("link", { name: "Create account" }).click();
  const signUp = page.getByRole("dialog", { name: "Create account" });
  await expect(signUp).toBeVisible();
  await expect(page).toHaveURL(/\/register\?callbackUrl=/);

  await page.keyboard.press("Escape");
  await expect(signUp).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  // Switching to Create account swapped popups; focus still returns to the original opener.
  await expect(headerSignIn).toBeFocused();

  await page.goto("/login");
  await expect(page.getByRole("dialog", { name: "Welcome back" })).toBeVisible();
  await expect(
    // The popup hides the page behind it from assistive tech, so include hidden nodes.
    page.getByRole("heading", {
      level: 1,
      name: "Where to next, together?",
      includeHidden: true,
    }),
  ).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // A typed /login had no opener; focus lands on the landing page's Sign in, not on <body>.
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeFocused();

  expect(errors).toEqual([]);
});

// WA-F1: sign-in and create account are the same card. One fixed frame, the photo never resizes
// or moves, and nothing scrolls (only the form column may, on a screen too short for the form).

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FrameMeasurement {
  dialog: Box;
  photo: Box | null;
  dialogScrolls: boolean;
  formColumnScrolls: boolean;
}

async function measureFrame(page: Page): Promise<FrameMeasurement> {
  return page.getByRole("dialog").evaluate((dialog) => {
    const round = (value: number) => Math.round(value * 10) / 10;
    const box = (element: Element): Box => {
      const rect = element.getBoundingClientRect();
      return {
        x: round(rect.x),
        y: round(rect.y),
        width: round(rect.width),
        height: round(rect.height),
      };
    };
    const ticket = dialog.firstElementChild;
    const photo = dialog.querySelector("aside");
    // The photo column is display: none below lg; its box is then all zeros.
    const photoBox = photo && photo.getBoundingClientRect().width > 0 ? box(photo) : null;
    const formColumn = ticket?.lastElementChild;
    return {
      dialog: box(dialog),
      photo: photoBox,
      dialogScrolls: dialog.scrollHeight > dialog.clientHeight,
      formColumnScrolls: formColumn ? formColumn.scrollHeight > formColumn.clientHeight : true,
    };
  });
}

// Create account has one field per row, so it needs about 830px of window height to fit the
// frame without scrolling the form column; the tall viewport is what a normal laptop offers.
for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`sign-in and create account share one frame, without scrolling, at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/login");
    const dialog = page.getByRole("dialog", { name: "Welcome back" });
    await expect(dialog.getByLabel("Password", { exact: true })).toBeVisible();
    const signIn = await measureFrame(page);

    await dialog.getByRole("link", { name: "Create account" }).click();
    const signUp = page.getByRole("dialog", { name: "Create account" });
    await expect(signUp.getByLabel("Confirm password")).toBeVisible();
    // Every field and the button are on screen without scrolling.
    await expect(signUp.getByLabel("Your name")).toBeInViewport();
    await expect(signUp.getByLabel("Confirm password")).toBeInViewport();
    await expect(signUp.getByRole("button", { name: "Create account" })).toBeInViewport();
    const createAccount = await measureFrame(page);

    for (const measured of [signIn, createAccount]) {
      expect(measured.dialogScrolls).toBe(false);
      expect(measured.formColumnScrolls).toBe(false);
    }
    // Same popup box and same photo box (size and position) in both modes.
    expect(createAccount.dialog).toEqual(signIn.dialog);
    expect(createAccount.photo).toEqual(signIn.photo);
    if (viewport.width >= 1024) expect(signIn.photo).not.toBeNull();

    // And back: the frame does not change on the way back either.
    await signUp.getByRole("link", { name: "Sign in" }).click();
    await expect(page.getByRole("dialog", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    expect(await measureFrame(page)).toEqual(signIn);
  });
}
