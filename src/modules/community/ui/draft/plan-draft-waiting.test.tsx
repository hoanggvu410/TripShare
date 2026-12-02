import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { nextProgress, PlanDraftWaiting } from "@/modules/community/ui/draft/plan-draft-waiting";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

function steps() {
  return within(screen.getByRole("list", { name: "Progress" }))
    .getAllByRole("listitem")
    .map((item) => [item.textContent, item.getAttribute("aria-current")]);
}

describe("PlanDraftWaiting progress (plan 36 G4)", () => {
  it("starts on finding the destination", () => {
    render(<PlanDraftWaiting destination="Hội An" days={2} onCancel={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Finding Hội An");
    expect(steps()).toEqual([
      ["Finding Hội An", "step"],
      ["Asking the AI for a plan", null],
      ["Checking places on the map", null],
    ]);
  });

  it("follows the server's events up to the map checks", () => {
    let progress = nextProgress({}, { type: "destination" });
    progress = nextProgress(progress, { type: "ai", stops: 12 });
    progress = nextProgress(progress, { type: "places", checked: 5, total: 12 });
    render(
      <PlanDraftWaiting destination="Hội An" days={2} progress={progress} onCancel={vi.fn()} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Checking places on the map: 5 of 12");
    expect(steps()).toEqual([
      ["Finding Hội An (done)", null],
      ["Asking the AI for a plan (done)", null],
      ["Checking places on the map: 5 of 12", "step"],
    ]);
  });

  it("folds events: the AI step implies the destination, places carry the totals", () => {
    expect(nextProgress({}, { type: "ai", stops: 4 })).toEqual({
      destination: true,
      stops: 4,
      checked: 0,
    });
    expect(nextProgress({}, { type: "places", checked: 4, total: 4 })).toEqual({
      destination: true,
      stops: 4,
      checked: 4,
    });
  });
});

describe("PlanDraftWaiting in Vietnamese (Wave J)", () => {
  it("translates the heading, the steps and Cancel", () => {
    let progress = nextProgress({}, { type: "destination" });
    progress = nextProgress(progress, { type: "ai", stops: 12 });
    progress = nextProgress(progress, { type: "places", checked: 5, total: 12 });
    const { container } = render(
      <LocaleProvider locale="vi">
        <PlanDraftWaiting destination="Hội An" days={2} progress={progress} onCancel={vi.fn()} />
      </LocaleProvider>,
    );
    expect(
      screen.getByRole("heading", { name: "Đang lên lịch trình 2 ngày ở Hội An…" }),
    ).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Đang kiểm tra địa điểm trên bản đồ: 5/12",
    );
    expect(
      within(screen.getByRole("list", { name: "Tiến độ" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Đang tìm Hội An (xong)",
      "Đang nhờ AI lên lịch trình (xong)",
      "Đang kiểm tra địa điểm trên bản đồ: 5/12",
    ]);
    expect(screen.getByRole("button", { name: "Hủy" })).toBeVisible();
    expect(findEnglishLeft(container, [draftMessages])).toEqual([]);
  });
});
