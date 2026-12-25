import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  TripWorkspaceTabs,
  TripWorkspaceTopBar,
} from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-shell";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/trips/trip-1",
}));

const trip = {
  name: "Đà Nẵng Coastal Week",
  destination: "Đà Nẵng & Hội An, Việt Nam",
  description: null,
  startDate: "2026-06-10",
  endDate: "2026-06-12",
  currency: "VND",
  planMode: "EDIT" as const,
};

describe("TripWorkspaceTopBar", () => {
  it("shows the owner badge and Manage & share for the owner", () => {
    render(<TripWorkspaceTopBar tripId="trip-1" trip={{ ...trip, currentUserRole: "OWNER" }} />);

    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/trips");
    expect(screen.getByText("Trip owner")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Manage & share/ })).toBeInTheDocument();
  });

  it("shows the member badge and no management for a member", () => {
    render(<TripWorkspaceTopBar tripId="trip-1" trip={{ ...trip, currentUserRole: "MEMBER" }} />);

    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(screen.queryByText("Trip owner")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Manage & share/ })).not.toBeInTheDocument();
  });
});

describe("TripWorkspaceTabs", () => {
  it("shows place, expense and member counts on every tab", () => {
    for (const active of ["overview", "plan", "expenses", "members"] as const) {
      const { unmount } = render(
        <TripWorkspaceTabs
          tripId="trip-1"
          counts={{ placeCount: 6, expenseCount: 5, memberCount: 3 }}
          active={active}
        />,
      );

      expect(screen.getByRole("link", { name: /Plan\s*6/ })).toHaveAttribute(
        "href",
        "/trips/trip-1/plan",
      );
      expect(screen.getByRole("link", { name: /Expenses\s*5/ })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Members\s*3/ })).toBeInTheDocument();
      unmount();
    }
  });

  it("omits the expense count when the currency is unsupported", () => {
    render(
      <TripWorkspaceTabs
        tripId="trip-1"
        counts={{ placeCount: 2, memberCount: 1 }}
        active="overview"
      />,
    );

    expect(screen.getByRole("link", { name: /^Expenses$/ })).toBeInTheDocument();
  });
});
