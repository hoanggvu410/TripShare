import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Brand } from "@/shared/layout/brand";

describe("Brand", () => {
  it("labels the signed-in brand link by its My Trips destination", () => {
    render(<Brand />);
    expect(screen.getByRole("link", { name: "TripShare — My Trips" })).toHaveAttribute(
      "href",
      "/trips",
    );
  });

  it("labels the auth-page brand link as the home page", () => {
    render(<Brand href="/" />);
    expect(screen.getByRole("link", { name: "TripShare home" })).toHaveAttribute("href", "/");
  });

  it("draws a decorative wordmark colored by theme tokens", () => {
    render(<Brand />);
    const wordmark = screen.getByTestId("brand-wordmark");
    expect(wordmark).toHaveAttribute("aria-hidden", "true");
    expect(wordmark.querySelectorAll("path")).toHaveLength(9);
    const [trip, share] = Array.from(wordmark.querySelectorAll("g"));
    expect(trip).toHaveClass("fill-primary");
    expect(trip.children).toHaveLength(4);
    expect(share).toHaveClass("fill-[var(--accent-coral)]");
    expect(share.children).toHaveLength(5);
    expect(wordmark.innerHTML).not.toMatch(/#2563eb|#ff5c35/i);
  });

  it("omits the wordmark in compact mode", () => {
    render(<Brand compact />);
    expect(screen.queryByTestId("brand-wordmark")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "TripShare — My Trips" })).toBeInTheDocument();
  });
});
