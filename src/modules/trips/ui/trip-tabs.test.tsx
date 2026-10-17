import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TripTabs } from "@/modules/trips/ui/trip-tabs";
import { createCoreTripNavigation } from "@/modules/trips/ui/trip-navigation";

const items = [
  { value: "overview", label: "Overview", href: "/trips/1" },
  { value: "plan", label: "Plan", href: "/trips/1/plan", count: 3 },
];

describe("TripTabs", () => {
  it("announces the current route link", () => {
    render(<TripTabs items={items} activeValue="plan" />);

    expect(screen.getByRole("link", { name: /plan/i })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });

  it("exposes the completed M5 Expenses tab with its route", () => {
    const coreItems = createCoreTripNavigation({
      routeBase: "/trips/1",
      planCount: 3,
      memberCount: 5,
    });

    expect(coreItems.map((item) => item.label)).toEqual([
      "Overview",
      "Plan",
      "Expenses",
      "Members",
    ]);
    expect(coreItems.find((item) => item.label === "Expenses")?.href).toBe("/trips/1/expenses");
  });
});
