import { expect, test } from "@playwright/test";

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
  const signUp = page.getByRole("dialog", { name: "Plan your next trip" });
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
