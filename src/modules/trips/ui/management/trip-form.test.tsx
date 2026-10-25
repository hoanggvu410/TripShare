import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CreateTripForm } from "@/modules/trips/ui/management/trip-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

describe("CreateTripForm", () => {
  it("hides Plan with AI unless the page enables it (AI-01)", () => {
    const { unmount } = render(<CreateTripForm />);
    expect(screen.getByRole("heading", { level: 1, name: "Start a trip" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Plan with AI" })).not.toBeInTheDocument();
    unmount();

    render(<CreateTripForm planDraftEnabled />);
    expect(screen.getByRole("link", { name: "Plan with AI" })).toHaveAttribute(
      "href",
      "/trips/new/draft",
    );
  });
});
