import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PlanDraftPreview } from "@/modules/community/ui/draft/plan-draft-preview";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";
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

  it("warns about unplaced places, empty days and uncovered interests", () => {
    setup();

    const warnings = screen.getByRole("region", { name: "Check before you create" });
    expect(
      within(warnings).getByText("2 suggested places couldn't be placed on the map."),
    ).toBeVisible();
    expect(
      within(warnings).getByRole("link", { name: "See them after the itinerary" }),
    ).toHaveAttribute("href", "#plan-draft-unplaced");
    // The names are listed once, after the itinerary (plan 35 F-D6).
    expect(within(warnings).queryByText(/Rừng dừa Bảy Mẫu/)).not.toBeInTheDocument();
    expect(within(warnings).getByText("Day 2 has no stops left.")).toBeVisible();
    expect(within(warnings).getByText("No stops for Beaches.")).toBeVisible();
    expect(
      screen.getByText("No stops left on this day. Add places after you create the trip."),
    ).toBeVisible();
  });

  it("lists the places the map could not place after the itinerary, by day, with the reason (plan 35 F-D6)", () => {
    setup({
      ...planDraftFixture,
      dropped: [
        { dayIndex: 2, name: "Rừng dừa Bảy Mẫu", reason: "TOO_FAR" },
        { dayIndex: 1, name: "Nhà cổ Tấn Ký", reason: "NOT_FOUND" },
        { dayIndex: 2, name: "Quán Không Tên", reason: "NOT_FOUND" },
      ],
    });

    const unplaced = screen.getByRole("region", { name: "Suggested, but not on the map" });
    expect(unplaced).toHaveAttribute("id", "plan-draft-unplaced");
    expect(
      within(unplaced).getByText(/Add them yourself after you create the trip\./),
    ).toBeVisible();
    const days = within(unplaced).getAllByRole("term");
    expect(days.map((day) => day.textContent)).toEqual(["Day 1", "Day 2"]);
    expect(
      within(unplaced)
        .getAllByRole("definition")
        .map((place) => place.textContent),
    ).toEqual([
      "Nhà cổ Tấn Ký — not found on the map",
      `Rừng dừa Bảy Mẫu — too far from ${planDraftFixture.destination}`,
      "Quán Không Tên — not found on the map",
    ]);
    // After the day boards, before the attribution line.
    const itinerary = screen.getByRole("heading", { name: "Day 2" });
    const credit = screen.getByText(/© OpenStreetMap contributors/);
    expect(itinerary.compareDocumentPosition(unplaced)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(unplaced.compareDocumentPosition(credit)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      within(screen.getByRole("region", { name: "Check before you create" })).getByText(
        "3 suggested places couldn't be placed on the map.",
      ),
    ).toBeVisible();
  });

  it('says "it" for a single unplaced place', () => {
    setup({
      ...planDraftFixture,
      dropped: [{ dayIndex: 1, name: "Nhà cổ Tấn Ký", reason: "NOT_FOUND" }],
    });
    expect(screen.getByText("1 suggested place couldn't be placed on the map.")).toBeVisible();
    expect(screen.getByRole("link", { name: "See it after the itinerary" })).toBeVisible();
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
    expect(
      screen.queryByRole("region", { name: "Suggested, but not on the map" }),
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

describe("PlanDraftPreview in Vietnamese (Wave J)", () => {
  it("translates the facts, warnings, snapshot chrome and unplaced list; AI content stays", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <PlanDraftPreview draft={planDraftFixture} onRegenerate={vi.fn()} onEditRequest={vi.fn()} />
      </LocaleProvider>,
    );

    expect(screen.getByText("Bản nháp AI — kiểm tra giờ mở cửa trước khi đi")).toBeVisible();
    const facts = screen.getByRole("list", { name: "Thông tin bản nháp" });
    expect(within(facts).getByText("2 ngày")).toBeVisible();
    expect(within(facts).getByText("3 điểm dừng")).toBeVisible();
    expect(screen.getByRole("button", { name: "Tạo chuyến đi" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Tạo lại" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sửa yêu cầu" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Ngày 1" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Ghi chú chuyến đi" })).toBeVisible();
    expect(screen.getByText("Phố cổ và sông Hoài")).toBeVisible();
    expect(findEnglishLeft(container, [draftMessages, detailMessages])).toEqual([]);
  });
});
