import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Button } from "@/components/ui/button";

describe("Button", () => {
  it("renders an accessible button and forwards disabled state", () => {
    render(<Button disabled>Save trip</Button>);

    expect(screen.getByRole("button", { name: "Save trip" })).toBeDisabled();
  });

  it("supports semantic visual variants", () => {
    render(<Button variant="accent">New Trip</Button>);

    expect(screen.getByRole("button", { name: "New Trip" })).toHaveClass("bg-yellow");
  });
});
