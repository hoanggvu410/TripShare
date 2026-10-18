import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

  it("scrolls the tab row with an edge fade instead of a small-screen scrollbar", () => {
    render(<TripTabs items={items} activeValue="plan" />);

    const scroller = screen.getByTestId("trip-tabs-scroller");
    expect(scroller).toHaveClass("overflow-x-auto", "max-sm:[scrollbar-width:none]");
    expect(scroller.className).toContain("[mask-image:linear-gradient(");
    expect(screen.getByRole("navigation", { name: "Trip sections" })).toContainElement(scroller);
  });

  it("scrolls the current tab clear of the fade when it starts past the right edge", () => {
    const rect = (right: number) => ({ right }) as DOMRect;
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.dataset.testid === "trip-tabs-scroller") return rect(343);
        if (this.getAttribute("aria-current") === "page") return rect(420);
        return rect(0);
      });
    // With a 20px root font size the 2rem fade, and so the scroll padding, is 40px wide.
    const computedStyle = window.getComputedStyle.bind(window);
    const styleSpy = vi
      .spyOn(window, "getComputedStyle")
      .mockImplementation((element: Element, pseudoElement?: string | null) =>
        element instanceof HTMLElement && element.dataset.testid === "trip-tabs-scroller"
          ? ({ scrollPaddingRight: "40px" } as CSSStyleDeclaration)
          : computedStyle(element, pseudoElement),
      );
    try {
      render(<TripTabs items={items} activeValue="plan" />);
      expect(screen.getByTestId("trip-tabs-scroller").scrollLeft).toBe(420 + 40 - 343);
    } finally {
      rectSpy.mockRestore();
      styleSpy.mockRestore();
    }
  });

  it("leaves the row alone when the current tab is already visible", () => {
    const rect = (right: number) => ({ right }) as DOMRect;
    const spy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return rect(this.dataset.testid === "trip-tabs-scroller" ? 343 : 120);
      });
    try {
      render(<TripTabs items={items} activeValue="overview" />);
      expect(screen.getByTestId("trip-tabs-scroller").scrollLeft).toBe(0);
    } finally {
      spy.mockRestore();
    }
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
