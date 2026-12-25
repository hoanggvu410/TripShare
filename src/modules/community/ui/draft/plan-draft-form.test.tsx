import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlanDraftForm } from "@/modules/community/ui/draft/plan-draft-form";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";
import { planDraftRequestFixture } from "@/modules/community/ui/draft/plan-draft.fixture";
import type { DestinationSuggestionDto } from "@/modules/planning/domain/dto";

// Fixtures in the frozen DestinationSuggestionDto shape (wave A O1).
const kyoto: DestinationSuggestionDto = {
  name: "Kyoto",
  label: "Kyoto · Kyoto Prefecture, Japan",
  countryCode: "JP",
  latitude: 35.0116,
  longitude: 135.7681,
  extent: { west: 135.55, south: 34.87, east: 135.88, north: 35.32 },
  kind: "city",
};
const haGiang: DestinationSuggestionDto = {
  name: "Hà Giang",
  label: "Hà Giang · Tuyên Quang, Việt Nam",
  countryCode: "VN",
  latitude: 22.8233,
  longitude: 104.9836,
  extent: null,
  kind: "region",
};

let suggestions: DestinationSuggestionDto[] = [];
const fetchMock = vi.fn(
  async () =>
    new Response(JSON.stringify({ results: suggestions }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
);

beforeEach(() => {
  suggestions = [];
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Accessible names and descriptions collapse the no-break space before ₫, so match any space.
function loose(text: string): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&").replace(/ /g, "\\s");
  return new RegExp(`^${escaped}$`);
}
const DOMESTIC_MEDIUM = loose(
  "In Vietnam: 500,000–2,000,000 ₫/person/day · estimate, flights excluded",
);
const ABROAD_MEDIUM = loose(
  "Abroad: 1,500,000–4,000,000 ₫/person/day · estimate, flights excluded",
);

// Plan 29 D9, typed out here so a copy change in the component fails this test.
const D9 =
  "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note.";

function setup(props: Partial<React.ComponentProps<typeof PlanDraftForm>> = {}) {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<PlanDraftForm onSubmit={onSubmit} {...props} />);
  return { user, onSubmit };
}

describe("PlanDraftForm", () => {
  it("shows the D9 notice verbatim directly under the note field and links it", () => {
    setup();

    const note = screen.getByLabelText(/^Note/);
    const notice = screen.getByText(D9);
    expect(note.tagName).toBe("TEXTAREA");
    expect(note.nextElementSibling).toBe(notice);
    expect(note.getAttribute("aria-describedby")?.split(" ")).toContain(notice.id);
  });

  it("submits the parsed request with defaults", async () => {
    const { user, onSubmit } = setup();

    await user.type(screen.getByLabelText("Destination"), "  Đà Lạt ");
    await user.click(screen.getByRole("checkbox", { name: "Cafés" }));
    await user.click(screen.getByRole("checkbox", { name: "Nature" }));
    await user.click(screen.getByRole("radio", { name: /Packed/ }));
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));

    expect(onSubmit).toHaveBeenCalledWith({
      destination: "Đà Lạt",
      days: 3,
      interests: ["cafe", "nature"],
      pace: "packed",
      budget: "moderate",
      group: "friends",
      note: undefined,
      language: "en",
    });
  });

  it("requires a destination and at least one interest, and focuses the first problem", async () => {
    const { user, onSubmit } = setup();

    await user.click(screen.getByRole("button", { name: "Draft my trip" }));

    expect(onSubmit).not.toHaveBeenCalled();
    const destination = screen.getByLabelText("Destination");
    expect(destination).toHaveAttribute("aria-invalid", "true");
    expect(destination).toHaveFocus();
    expect(screen.getByText("Enter a destination of 2 to 120 characters.")).toBeVisible();
    expect(screen.getByText("Choose 1 to 5 interests.")).toBeVisible();
  });

  it("keeps days between 1 and 7", async () => {
    const { user, onSubmit } = setup({ initialRequest: planDraftRequestFixture });
    const days = screen.getByLabelText("Days");

    await user.clear(days);
    await user.type(days, "8");
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Choose 1 to 7 days.")).toBeVisible();
    expect(days).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Fewer days" }));
    expect(days).toHaveValue(7);
    expect(screen.getByRole("button", { name: "More days" })).toBeDisabled();
    expect(screen.queryByText("Choose 1 to 7 days.")).not.toBeInTheDocument();

    await user.clear(days);
    await user.type(days, "1");
    expect(screen.getByRole("button", { name: "Fewer days" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ days: 1 }));
  });

  it("allows at most five interests", async () => {
    const { user } = setup();

    for (const name of ["Food", "Cafés", "Nature", "Beaches", "History"]) {
      await user.click(screen.getByRole("checkbox", { name }));
    }

    expect(screen.getByText(/5 of 5 chosen/)).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Culture" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Food" })).toBeEnabled();
    await user.click(screen.getByRole("checkbox", { name: "Food" }));
    expect(screen.getByRole("checkbox", { name: "Culture" })).toBeEnabled();
  });

  it("rejects a note over 200 characters and shows the count", async () => {
    const { user, onSubmit } = setup({ initialRequest: planDraftRequestFixture });
    const note = screen.getByLabelText(/^Note/);

    await user.click(note);
    await user.paste("a".repeat(201));
    expect(screen.getByText("201/200")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(note).toHaveAttribute("aria-invalid", "true");
    expect(note).toHaveFocus();
    expect(screen.getByText("Keep the note to 200 characters or fewer.")).toBeVisible();

    await user.keyboard("{Backspace}");
    await user.click(screen.getByRole("button", { name: "Draft my trip" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ note: "a".repeat(200) }));
  });

  it("marks the destination from a 422 and clears it once edited", async () => {
    const { user } = setup({
      initialRequest: planDraftRequestFixture,
      destinationError: "We couldn't find this place on the map.",
      autoFocus: true,
    });
    const destination = screen.getByLabelText("Destination");

    expect(destination).toHaveValue("Hội An");
    expect(destination).toHaveAttribute("aria-invalid", "true");
    expect(destination).toHaveFocus();
    expect(destination).toHaveAccessibleDescription("We couldn't find this place on the map.");

    await user.type(destination, "!");
    expect(destination).not.toHaveAttribute("aria-invalid");
  });

  it("restores every answer from a previous request", () => {
    setup({ initialRequest: { ...planDraftRequestFixture, note: "No seafood" } });

    expect(screen.getByLabelText("Destination")).toHaveValue("Hội An");
    expect(screen.getByLabelText("Days")).toHaveValue(2);
    expect(screen.getByRole("checkbox", { name: "Food" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Beaches" })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Balanced/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Medium/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Friends" })).toBeChecked();
    expect(screen.getByLabelText(/^Note/)).toHaveValue("No seafood");
  });

  it("shows a request-level notice with a sign-in link and focuses it", () => {
    setup({
      notice: { message: "Your session has ended.", signIn: true, signInHref: "/login?x=1" },
      autoFocus: true,
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Your session has ended.");
    expect(alert).toHaveFocus();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login?x=1");
  });

  it("links to the manual form, or back to the draft when one exists", async () => {
    const { unmount } = render(<PlanDraftForm onSubmit={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Plan it myself" })).toHaveAttribute(
      "href",
      "/trips/new",
    );
    unmount();

    const onBackToDraft = vi.fn();
    const user = userEvent.setup();
    render(<PlanDraftForm onSubmit={vi.fn()} onBackToDraft={onBackToDraft} />);
    await user.click(screen.getByRole("button", { name: "Back to your draft" }));
    expect(onBackToDraft).toHaveBeenCalledOnce();
  });

  it("puts the form and its heading before the request ticket on every screen size", () => {
    setup();

    const heading = screen.getByRole("heading", { level: 1, name: "Plan with AI" });
    const ticket = screen.getByRole("complementary", { name: "Request preview" });
    expect(heading.compareDocumentPosition(ticket) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No CSS reordering lifts the ticket above the form below lg.
    expect(ticket.className).not.toMatch(/(^|\s)order-/);
  });

  it("keeps segment labels on one line", () => {
    setup();

    expect(screen.getByText("Low budget", { selector: "label span" })).toHaveClass(
      "whitespace-nowrap",
    );
  });

  it("labels the budget levels with their domestic ranges by default (A-D2, A-D6)", () => {
    setup();

    const budget = screen.getByRole("group", { name: "Budget" });
    expect(screen.getByRole("radio", { name: loose("Low budget Under 500K ₫") })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: loose("Medium 500K–2M ₫") })).toBeChecked();
    expect(screen.getByRole("radio", { name: loose("Premium Over 2M ₫") })).not.toBeChecked();
    expect(budget).toHaveAccessibleDescription(DOMESTIC_MEDIUM);
  });

  it("switches the budget ranges to abroad after picking a foreign suggestion, and back on edit", async () => {
    suggestions = [kyoto];
    const { user } = setup();
    const destination = screen.getByRole("combobox", { name: "Destination" });
    const budget = screen.getByRole("group", { name: "Budget" });

    await user.type(destination, "Kyo");
    await user.click(await screen.findByRole("option", { name: /Kyoto/ }));
    expect(destination).toHaveValue("Kyoto");
    expect(budget).toHaveAccessibleDescription(ABROAD_MEDIUM);
    expect(screen.getByRole("radio", { name: loose("Premium Over 4M ₫") })).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: /^Low budget/ }));
    expect(budget).toHaveAccessibleDescription(
      loose("Abroad: Under 1,500,000 ₫/person/day · estimate, flights excluded"),
    );

    // Editing the text drops the pick, so the destination counts as domestic again.
    await user.type(destination, " city");
    expect(budget).toHaveAccessibleDescription(
      loose("In Vietnam: Under 500,000 ₫/person/day · estimate, flights excluded"),
    );
  });

  it("sends destinationPlace only after a pick and drops it once the text is edited", async () => {
    suggestions = [haGiang];
    const { user, onSubmit } = setup({ initialRequest: planDraftRequestFixture });
    const destination = screen.getByRole("combobox", { name: "Destination" });
    const submit = screen.getByRole("button", { name: "Draft my trip" });

    // Free text: no destinationPlace.
    await user.click(submit);
    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ destinationPlace: expect.anything() }),
    );

    await user.clear(destination);
    await user.type(destination, "Hà Gi");
    await screen.findByRole("option", { name: /Hà Giang/ });
    await user.keyboard("{ArrowDown}{Enter}");
    expect(destination).toHaveValue("Hà Giang");
    await user.click(submit);
    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        destination: "Hà Giang",
        destinationPlace: {
          name: "Hà Giang",
          countryCode: "VN",
          latitude: 22.8233,
          longitude: 104.9836,
          extent: null,
          kind: "region",
        },
      }),
    );

    await user.type(destination, "!");
    await user.click(submit);
    const last = onSubmit.mock.lastCall?.[0] as Record<string, unknown>;
    expect(last.destination).toBe("Hà Giang!");
    expect(last).not.toHaveProperty("destinationPlace");
  });

  it("keeps a picked place from a previous request, with its budget scope", () => {
    setup({
      initialRequest: {
        ...planDraftRequestFixture,
        destination: "Kyoto",
        destinationPlace: {
          name: "Kyoto",
          countryCode: "JP",
          latitude: 35.0116,
          longitude: 135.7681,
          extent: null,
          kind: "city",
        },
      },
    });

    expect(screen.getByRole("group", { name: "Budget" })).toHaveAccessibleDescription(
      ABROAD_MEDIUM,
    );
  });
});

describe("PlanDraftForm in Vietnamese (Wave J)", () => {
  it("translates labels, options, the privacy notice and field errors", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <LocaleProvider locale="vi">
        <PlanDraftForm onSubmit={vi.fn()} />
      </LocaleProvider>,
    );

    expect(screen.getByRole("heading", { name: "Lên lịch trình với AI" })).toBeVisible();
    expect(screen.getByLabelText("Điểm đến")).toHaveAttribute("placeholder", "Ví dụ: Đà Lạt");
    expect(screen.getByRole("button", { name: "Bớt một ngày" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Ẩm thực" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Nhịp độ" })).toBeVisible();
    expect(screen.getByRole("radio", { name: /^Cân bằng/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Vừa phải/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Bạn bè" })).toBeChecked();
    expect(
      screen.getByText(
        loose("Trong nước: 500.000–2.000.000 ₫/người/ngày · ước tính, chưa gồm vé máy bay"),
      ),
    ).toBeVisible();
    expect(screen.getByText(/Google Gemini, gói miễn phí/)).toBeVisible();
    expect(screen.getByText("Một nơi mới")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tạo bản nháp" }));
    expect(screen.getByText("Nhập điểm đến dài từ 2 đến 120 ký tự.")).toBeVisible();
    expect(screen.getByText("Chọn từ 1 đến 5 sở thích.")).toBeVisible();
    expect(findEnglishLeft(container, [draftMessages])).toEqual([]);
  });
});
