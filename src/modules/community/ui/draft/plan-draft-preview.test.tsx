import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PlanDraftPreview } from "@/modules/community/ui/draft/plan-draft-preview";
import {
  cleanPlanDraftFixture,
  planDraftFixture,
} from "@/modules/community/ui/draft/plan-draft.fixture";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function setup(draft = planDraftFixture) {
  const onRegenerate = vi.fn();
  const onEditRequest = vi.fn();
  render(
    <PlanDraftPreview draft={draft} onRegenerate={onRegenerate} onEditRequest={onEditRequest} />,
  );
  return { onRegenerate, onEditRequest };
}

describe("PlanDraftPreview", () => {
  it("labels the draft and shows its facts, days and map", () => {
    setup();

    expect(screen.getByText("AI draft — check opening hours before you go")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: planDraftFixture.title })).toBeVisible();
    const facts = screen.getByRole("list", { name: "Draft facts" });
    expect(within(facts).getByText(planDraftFixture.destination)).toBeVisible();
    expect(within(facts).getByText("2 days")).toBeVisible();
    expect(within(facts).getByText("3 stops")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Day 1" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Day 2" })).toBeVisible();
    expect(screen.getByText("08:30")).toHaveAttribute("datetime", "08:30");
    expect(screen.getByText("Phố cổ và sông Hoài")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Trip notes" })).toBeVisible();
    expect(
      within(screen.getByRole("list", { name: "Places on the map" })).getAllByRole("link"),
    ).toHaveLength(3);
  });

  it("lists dropped places with their reason, empty days and uncovered interests", () => {
    setup();

    const warnings = screen.getByRole("region", { name: "Check before you create" });
    expect(
      within(warnings).getByText("Removed 2 places we couldn't find on the map"),
    ).toBeVisible();
    expect(
      within(warnings).getByText(
        `Day 2: Rừng dừa Bảy Mẫu — too far from ${planDraftFixture.destination}`,
      ),
    ).toBeVisible();
    expect(
      within(warnings).getByText("Day 2: Quán Không Tên — not found on the map"),
    ).toBeVisible();
    expect(within(warnings).getByText("Day 2 has no stops left.")).toBeVisible();
    expect(within(warnings).getByText("No stops for Beaches.")).toBeVisible();
    expect(
      screen.getByText("No stops left on this day. Add places after you create the trip."),
    ).toBeVisible();
  });

  it("credits LocationIQ and OpenStreetMap under a draft with places (Wave E)", () => {
    setup();

    expect(screen.getByText(/and OpenStreetMap · © OpenStreetMap contributors/)).toBeVisible();
    const link = screen.getByRole("link", { name: "LocationIQ" });
    expect(link).toHaveAttribute("href", "https://locationiq.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("has no warning section when nothing was removed or missed", () => {
    setup(cleanPlanDraftFixture);

    expect(
      screen.queryByRole("region", { name: "Check before you create" }),
    ).not.toBeInTheDocument();
  });

  it("offers create, generate again and edit request", async () => {
    const user = userEvent.setup();
    const { onRegenerate, onEditRequest } = setup();

    await user.click(screen.getByRole("button", { name: "Generate again" }));
    await user.click(screen.getByRole("button", { name: "Edit request" }));
    expect(onRegenerate).toHaveBeenCalledOnce();
    expect(onEditRequest).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Create trip" })).toBeEnabled();
  });
});
