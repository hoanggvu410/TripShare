import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthModal } from "@/app/[lang]/(landing)/_components/auth-modal";

const back = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back }),
}));

describe("AuthModal", () => {
  beforeEach(() => back.mockReset());

  it("is a labelled dialog that holds the form", () => {
    render(
      <AuthModal title="Welcome back" description="Sign in to continue.">
        <form aria-label="Sign in form" />
      </AuthModal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Welcome back" });
    expect(dialog).toHaveAccessibleDescription("Sign in to continue.");
    expect(screen.getByRole("form", { name: "Sign in form" })).toBeInTheDocument();
  });

  it("keeps the description for assistive tech only: no visible subtitle", () => {
    render(
      <AuthModal title="Create account" description="Create a TripShare account.">
        <p>Form</p>
      </AuthModal>,
    );
    const description = screen.getByText("Create a TripShare account.");
    expect(description).toHaveClass("sr-only");
    expect(screen.getByRole("dialog", { name: "Create account" })).toHaveAccessibleDescription(
      "Create a TripShare account.",
    );
  });

  it("does not scroll the dialog: the fixed frame holds the photo and only the form scrolls", () => {
    render(
      <AuthModal title="Welcome back" description="Sign in to continue.">
        <p>Form</p>
      </AuthModal>,
    );
    const dialog = screen.getByRole("dialog", { name: "Welcome back" });
    expect(dialog).not.toHaveClass("overflow-y-auto");
    expect(dialog.className).not.toContain("max-h-");
    // The ticket inside has an explicit height, the same for sign-in and create account.
    expect(dialog.firstElementChild?.className).toContain("h-[min(");
  });

  it.each([
    [
      "the close button",
      async () => userEvent.click(screen.getByRole("button", { name: "Close dialog" })),
    ],
    ["Escape", async () => userEvent.keyboard("{Escape}")],
  ])("goes back to the landing page on %s", async (_, close) => {
    render(
      <AuthModal title="Welcome back" description="Sign in to continue.">
        <p>Form</p>
      </AuthModal>,
    );
    await close();
    expect(back).toHaveBeenCalledTimes(1);
  });
});
