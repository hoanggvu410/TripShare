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
});
