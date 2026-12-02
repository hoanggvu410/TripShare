import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CreateTripFromDraftDialog } from "@/modules/community/ui/draft/create-trip-from-draft-dialog";
import { draftMessages } from "@/modules/community/ui/draft/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";
import { planDraftFixture } from "@/modules/community/ui/draft/plan-draft.fixture";

const { pushMock, refreshMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  pushMock.mockReset();
  refreshMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CreateTripFromDraftDialog", () => {
  it("opens with the draft facts and defaults", async () => {
    const user = userEvent.setup();
    render(<CreateTripFromDraftDialog draft={planDraftFixture} />);

    await user.click(screen.getByRole("button", { name: "Create trip" }));

    const dialog = screen.getByRole("dialog", { name: "Create a trip from this draft" });
    expect(within(dialog).getByText(planDraftFixture.destination)).toBeVisible();
    expect(within(dialog).getByText("2 days")).toBeVisible();
    expect(within(dialog).getByLabelText("Trip name")).toHaveValue(planDraftFixture.title);
    expect(within(dialog).getByLabelText("Departure date")).toBeRequired();
    expect(within(dialog).getByLabelText("Currency")).toHaveValue("VND");
  });

  it("posts the draft snapshot with the chosen fields and opens the new Trip's plan", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "trip-42" }, 201));
    render(<CreateTripFromDraftDialog draft={planDraftFixture} onCreated={onCreated} />);

    await user.click(screen.getByRole("button", { name: "Create trip" }));
    await user.clear(screen.getByLabelText("Trip name"));
    await user.type(screen.getByLabelText("Trip name"), "  Hội An with friends ");
    await user.type(screen.getByLabelText("Departure date"), "2027-03-14");
    await user.selectOptions(screen.getByLabelText("Currency"), "USD");
    await user.click(screen.getByRole("button", { name: "Create private trip" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/trips/trip-42/plan"));
    expect(refreshMock).toHaveBeenCalledOnce();
    expect(onCreated).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/plan-drafts/trips");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      title: planDraftFixture.title,
      destination: planDraftFixture.destination,
      snapshot: planDraftFixture.snapshot,
      startDate: "2027-03-14",
      name: "Hội An with friends",
      currency: "USD",
    });
  });

  it("stays open with a plain message when the server refuses", async () => {
    const user = userEvent.setup();
    let resolveRequest!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<CreateTripFromDraftDialog draft={planDraftFixture} />);

    await user.click(screen.getByRole("button", { name: "Create trip" }));
    await user.type(screen.getByLabelText("Departure date"), "2027-03-14");
    await user.click(screen.getByRole("button", { name: "Create private trip" }));

    expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Creating trip…" })).toBeDisabled();
    expect(screen.getByLabelText("Currency")).toBeDisabled();

    resolveRequest(
      jsonResponse({ error: { code: "RATE_LIMITED", message: "Too many requests." } }, 429, {
        "retry-after": "1200",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You've created many trips in a short time. Try again in about 20 minutes.",
    );
    expect(screen.getByRole("button", { name: "Create private trip" })).toBeEnabled();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("explains a rejected snapshot", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { error: { code: "VALIDATION_ERROR", message: "Request validation failed." } },
        400,
      ),
    );
    render(<CreateTripFromDraftDialog draft={planDraftFixture} />);

    await user.click(screen.getByRole("button", { name: "Create trip" }));
    await user.type(screen.getByLabelText("Departure date"), "2027-03-14");
    await user.click(screen.getByRole("button", { name: "Create private trip" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This draft can't be saved as it is.",
    );
  });
});

describe("CreateTripFromDraftDialog in Vietnamese (Wave J)", () => {
  it("translates the dialog, the currency names and an error", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message: "Slow down." } }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "720" },
      }),
    );
    render(
      <LocaleProvider locale="vi">
        <CreateTripFromDraftDialog draft={planDraftFixture} />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Tạo chuyến đi" }));
    const dialog = screen.getByRole("dialog", { name: "Tạo chuyến đi từ bản nháp này" });
    expect(within(dialog).getByText("2 ngày")).toBeVisible();
    expect(within(dialog).getByRole("option", { name: "VND · Đồng Việt Nam" })).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Ngày khởi hành"), "2027-05-01");
    await user.click(within(dialog).getByRole("button", { name: "Tạo chuyến đi riêng" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Bạn đã tạo nhiều chuyến đi trong thời gian ngắn. Hãy thử lại sau khoảng 12 phút.",
    );
    expect(findEnglishLeft(dialog, [draftMessages])).toEqual([]);
  });
});
