import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { requireCurrentUser, listTripsForUser } = vi.hoisted(() => ({
  requireCurrentUser: vi.fn(),
  listTripsForUser: vi.fn(),
}));

vi.mock("@/modules/identity/session", () => ({ requireCurrentUser }));
vi.mock("@/modules/trips/server", () => ({ listTripsForUser }));
vi.mock("@/modules/identity/ui/account-controls", () => ({
  SignOutButton: () => null,
  ThemeControl: () => null,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/profile" }));

import ProfilePage from "@/app/[lang]/profile/page";

describe("ProfilePage", () => {
  it("reads the account name once next to its avatar", async () => {
    requireCurrentUser.mockResolvedValue({
      id: "user-1",
      name: "Linh",
      email: "linh@example.com",
      image: null,
    });
    listTripsForUser.mockResolvedValue([{ id: "trip-1" }, { id: "trip-2" }]);

    render(await ProfilePage({ params: Promise.resolve({ lang: "en" }) }));

    const main = screen.getByRole("main");
    expect(within(main).getByText("Linh", { selector: "p" })).toBeVisible();
    expect(within(main).getByTitle("Linh")).toHaveAttribute("aria-hidden", "true");
    expect(listTripsForUser).toHaveBeenCalledWith("user-1");
    expect(within(main).getByText("trips planned")).toBeVisible();
  });
});
