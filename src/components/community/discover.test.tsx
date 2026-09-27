import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PublicPlanCard, PublicPlanFilters } from "@/components/community/discover";
import { discoverReferenceDate, publicPlansMock } from "@/mocks/public-plans";

describe("Discover", () => {
  it("renders only public list metadata and the canonical detail link", () => {
    const plan = publicPlansMock.items[0];
    render(<PublicPlanCard plan={plan} referenceDate={discoverReferenceDate} />);

    expect(screen.getByRole("heading", { name: plan.title })).toBeVisible();
    expect(screen.getByText(plan.destination)).toBeVisible();
    expect(screen.getByText(`by ${plan.author.name}`)).toBeVisible();
    expect(screen.getByRole("link", { name: /View Plan/ })).toHaveAttribute(
      "href",
      `/plans/${plan.id}`,
    );
    expect(screen.queryByText(/likes|clones|favorite/i)).not.toBeInTheDocument();
  });

  it("announces selected destination and duration filters", () => {
    render(
      <PublicPlanFilters
        activeDestination="Kyoto, Japan"
        activeDuration="4"
        destinationOptions={[
          { value: "", label: "All plans", count: 8, href: "/discover" },
          {
            value: "Kyoto, Japan",
            label: "Kyoto, Japan",
            count: 1,
            href: "/discover?destination=Kyoto",
          },
        ]}
        durationOptions={[
          { value: "", label: "Any duration", count: 8, href: "/discover" },
          { value: "4", label: "4 days", count: 2, href: "/discover?durationDays=4" },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: /Kyoto, Japan/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("link", { name: "4 days" })).toHaveAttribute("aria-current", "true");
  });
});
