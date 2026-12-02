import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  AssistantTripPicker,
  type AssistantPickerTrip,
} from "@/modules/community/ui/assistant/assistant-trip-picker";
import { assistantMessages } from "@/modules/community/ui/assistant/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const TRIPS: AssistantPickerTrip[] = [
  { id: "t1", name: "Hội An weekend", destination: "Hội An", role: "OWNER", planMode: "EDIT" },
  { id: "t2", name: "Sa Pa", destination: "Lào Cai", role: "MEMBER", planMode: "VIEW" },
];

describe("AssistantTripPicker", () => {
  it("lists No trip first, then the user's trips", () => {
    render(<AssistantTripPicker trips={TRIPS} loadFailed={false} value="" onChange={vi.fn()} />);

    const select = screen.getByRole("combobox", { name: "Trip" });
    expect(select).toHaveValue("");
    expect(
      Array.from(select.querySelectorAll("option")).map((option) => option.textContent),
    ).toEqual(["No trip (general questions)", "Hội An weekend · Hội An", "Sa Pa · Lào Cai"]);
    expect(screen.queryByText(/will read this trip/)).not.toBeInTheDocument();
  });

  it("reports the choice and shows what the assistant will read", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <AssistantTripPicker trips={TRIPS} loadFailed={false} value="" onChange={onChange} />,
    );

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Trip" }), "t2");
    expect(onChange).toHaveBeenCalledWith("t2");

    rerender(
      <AssistantTripPicker trips={TRIPS} loadFailed={false} value="t2" onChange={onChange} />,
    );
    expect(
      screen.getByText("The assistant will read this trip's places, days and notes."),
    ).toBeVisible();
  });

  it("is hidden while loading and when the user has no trips", () => {
    const { container, rerender } = render(
      <AssistantTripPicker trips={null} loadFailed={false} value="" onChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<AssistantTripPicker trips={[]} loadFailed={false} value="" onChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says so when the list could not be loaded", () => {
    render(<AssistantTripPicker trips={null} loadFailed value="" onChange={vi.fn()} />);

    expect(screen.getByText("Couldn't load your trips.")).toBeVisible();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});

describe("AssistantTripPicker in Vietnamese (Wave J)", () => {
  it("translates the label, the no-trip option and the note", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <AssistantTripPicker trips={TRIPS} loadFailed={false} value="t1" onChange={vi.fn()} />
      </LocaleProvider>,
    );
    const select = screen.getByRole("combobox", { name: "Chuyến đi" });
    expect(select.querySelector("option")?.textContent).toBe(
      "Không chọn chuyến đi (câu hỏi chung)",
    );
    expect(
      screen.getByText("Trợ lý sẽ đọc địa điểm, ngày và ghi chú của chuyến đi này."),
    ).toBeVisible();
    expect(findEnglishLeft(container, [assistantMessages])).toEqual([]);
  });
});
