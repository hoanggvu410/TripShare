import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { requireCurrentUser } = vi.hoisted(() => ({ requireCurrentUser: vi.fn() }));

vi.mock("@/modules/identity/session", () => ({ requireCurrentUser }));
vi.mock("@/modules/identity/ui/account-controls", () => ({
  SignOutButton: () => null,
  ThemeControl: () => null,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/profile" }));

import ProfilePage from "@/app/profile/page";

describe("ProfilePage", () => {
  it("reads the account name once next to its avatar", async () => {
    requireCurrentUser.mockResolvedValue({
      id: "user-1",
      name: "Linh",
      email: "linh@example.com",
      image: null,
    });

    render(await ProfilePage());

    const main = screen.getByRole("main");
    expect(within(main).getByText("Linh", { selector: "p" })).toBeVisible();
    expect(within(main).getByTitle("Linh")).toHaveAttribute("aria-hidden", "true");
  });
});
