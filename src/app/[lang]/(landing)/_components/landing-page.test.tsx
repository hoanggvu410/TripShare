import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  LANDING_CREDITS,
  LANDING_DESTINATIONS,
} from "@/app/[lang]/(landing)/_components/landing-data";
import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { resetViewerSession } from "@/modules/identity/ui/viewer";

describe("LandingPage", () => {
  it("has one h1 and sends sign-in and sign-up to the auth routes the popup intercepts", () => {
    render(<LandingPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Where to next, together?" }),
    ).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Sign in" })) {
      expect(link).toHaveAttribute("href", "/login");
    }
    for (const link of screen.getAllByRole("link", { name: "Start a trip" })) {
      expect(link).toHaveAttribute("href", "/register");
    }
    for (const heading of ["Day one, on one board.", "One receipt for the whole trip."]) {
      expect(screen.getByRole("heading", { level: 2, name: heading })).toBeInTheDocument();
    }
  });

  it("switches the ticket and the departure board to the picked destination", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);
    const board = screen.getByRole("region", { name: "Day one, on one board." });
    const [first, second] = LANDING_DESTINATIONS;

    expect(screen.getByRole("button", { name: first.name })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(board).getByText(first.stops[0].place)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: second.name }));
    expect(screen.getByRole("button", { name: second.name })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // The ticket photo follows the pick (the first destination has no postcard of its own).
    expect(screen.queryByRole("img", { name: first.alt })).not.toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: second.alt }).length).toBeGreaterThan(0);
    expect(within(board).getByText(second.stops[0].place)).toBeInTheDocument();
    expect(within(board).queryByText(first.stops[0].place)).not.toBeInTheDocument();
  });

  it("keeps crew and nights inside their limits", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);
    const fewer = screen.getByRole("button", { name: "One fewer friend" });
    await user.click(fewer);
    await user.click(fewer);
    expect(fewer).toBeDisabled();
    expect(screen.getByText(/· 2 friends ·/)).toBeInTheDocument();

    const nightsDown = screen.getByRole("button", { name: "One fewer night" });
    await user.click(nightsDown);
    await user.click(nightsDown);
    expect(nightsDown).toBeDisabled();
    expect(screen.getByText(/· 1 night$/)).toBeInTheDocument();
  });

  it("credits every landing picture with its licence", () => {
    render(<LandingPage />);
    for (const credit of LANDING_CREDITS) {
      expect(screen.getByRole("link", { name: `“${credit.title}”` })).toHaveAttribute(
        "href",
        credit.source,
      );
    }
  });
});

describe("LandingPage for a signed-in visitor (plan 36 G-D5)", () => {
  it("shows My Trips from the hint cookie, before the session answers", () => {
    document.cookie = "ts_signed_in=1; Path=/";
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    try {
      render(<LandingPage />);
      expect(screen.getAllByRole("link", { name: "My Trips" })[0]).toHaveAttribute(
        "href",
        "/trips",
      );
      for (const link of screen.getAllByRole("link", { name: "Go to My Trips" })) {
        expect(link).toHaveAttribute("href", "/trips");
      }
      expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    } finally {
      document.cookie = "ts_signed_in=; Path=/; Max-Age=0";
      vi.unstubAllGlobals();
      resetViewerSession();
    }
  });
});
