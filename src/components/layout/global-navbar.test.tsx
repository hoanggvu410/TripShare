import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GlobalNavbar } from "@/components/layout/global-navbar";

const usePathname = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => usePathname(),
}));

describe("GlobalNavbar", () => {
  beforeEach(() => {
    usePathname.mockReturnValue("/trips/japan-spring-2027");
  });

  it("links Dashboard to the current Trip Overview and marks only it active", () => {
    render(<GlobalNavbar dashboardHref="/trips/japan-spring-2027" />);

    for (const link of screen.getAllByRole("link", { name: "Dashboard" })) {
      expect(link).toHaveAttribute("href", "/trips/japan-spring-2027");
      expect(link).toHaveAttribute("aria-current", "page");
    }

    for (const link of screen.getAllByRole("link", { name: "Your Trips" })) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("keeps Your Trips active on the authenticated landing route", () => {
    usePathname.mockReturnValue("/trips");
    render(<GlobalNavbar dashboardHref="/trips/japan-spring-2027" />);

    for (const link of screen.getAllByRole("link", { name: "Your Trips" })) {
      expect(link).toHaveAttribute("aria-current", "page");
    }

    for (const link of screen.getAllByRole("link", { name: "Dashboard" })) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("exposes Discover while keeping deferred navigation items hidden", () => {
    render(<GlobalNavbar dashboardHref="/trips/japan-spring-2027" />);

    for (const link of screen.getAllByRole("link", { name: "Discover" })) {
      expect(link).toHaveAttribute("href", "/discover");
      expect(link).not.toHaveAttribute("aria-current");
    }
    expect(screen.queryByRole("link", { name: "Archive" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Search" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Notifications" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New Trip" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Profile" })).not.toBeInTheDocument();
  });

  it("marks Discover active on desktop and mobile for its route prefix", async () => {
    const user = userEvent.setup();
    usePathname.mockReturnValue("/discover/curated");
    render(<GlobalNavbar />);

    for (const link of screen.getAllByRole("link", { name: "Discover" })) {
      expect(link).toHaveAttribute("aria-current", "page");
    }

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(
      within(screen.getByRole("dialog")).getByRole("link", { name: "Discover" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("preserves milestone-gated actions when explicit routes are supplied", async () => {
    const user = userEvent.setup();
    render(
      <GlobalNavbar
        newTripHref="/trips/new"
        profileHref="/profile"
        user={{ name: "Hoang Nguyen" }}
      />,
    );

    expect(screen.getByRole("link", { name: "New Trip" })).toHaveAttribute("href", "/trips/new");
    expect(screen.getAllByRole("link", { name: /open hoang nguyen's profile/i })).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const mobileMenu = screen.getByRole("dialog");

    expect(within(mobileMenu).getByRole("link", { name: "New Trip" })).toHaveAttribute(
      "href",
      "/trips/new",
    );
    expect(within(mobileMenu).getByRole("link", { name: "Profile" })).toHaveAttribute(
      "href",
      "/profile",
    );
  });
});
