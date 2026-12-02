import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClonePlanDialog } from "@/modules/community/ui/detail/clone-plan-dialog";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const { pushMock, refreshMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

const fetchMock = vi.fn<typeof fetch>();
const props = {
  publicPlanId: "plan/with slash",
  title: "Four quiet days in Kyoto",
  destination: "Kyoto, Japan",
  durationDays: 4,
  isAuthenticated: true,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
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

describe("ClonePlanDialog", () => {
  it("uses the approved internal login callback for anonymous readers", () => {
    render(<ClonePlanDialog {...props} isAuthenticated={false} />);

    expect(screen.getByRole("link", { name: "Use this itinerary" })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Fplans%2Fplan%252Fwith%2520slash",
    );
  });

  it("opens an accessible configuration dialog with source facts and defaults", async () => {
    const user = userEvent.setup();
    render(<ClonePlanDialog {...props} />);

    await user.click(screen.getByRole("button", { name: "Use this itinerary" }));

    const dialog = screen.getByRole("dialog", { name: "Create a trip from this itinerary" });
    expect(within(dialog).getByText("Kyoto, Japan")).toBeVisible();
    expect(within(dialog).getByText("4 days")).toBeVisible();
    expect(within(dialog).getByLabelText("Trip name")).toHaveValue(props.title);
    expect(within(dialog).getByLabelText("Departure date")).toBeRequired();
    expect(within(dialog).getByLabelText("Currency")).toHaveValue("VND");
    expect(within(dialog).getByLabelText("Currency")).toHaveAttribute("pattern", "[A-Za-z]{3}");
  });

  it("submits only the frozen fields and redirects to the new private Trip", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "new-trip" }, 201));
    render(<ClonePlanDialog {...props} />);

    await user.click(screen.getByRole("button", { name: "Use this itinerary" }));
    await user.clear(screen.getByLabelText("Trip name"));
    await user.type(screen.getByLabelText("Trip name"), "  My Kyoto spring  ");
    await user.type(screen.getByLabelText("Departure date"), "2027-04-10");
    await user.clear(screen.getByLabelText("Currency"));
    await user.type(screen.getByLabelText("Currency"), "cad");
    await user.click(screen.getByRole("button", { name: "Create private trip" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/trips/new-trip"));
    expect(refreshMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/public-plans/plan%2Fwith%20slash/clone", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        startDate: "2027-04-10",
        name: "My Kyoto spring",
        currency: "cad",
      }),
    });
  });

  it("disables the dialog while pending and surfaces a real API error for retry", async () => {
    const user = userEvent.setup();
    let resolveRequest!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        }),
    );
    render(<ClonePlanDialog {...props} />);

    await user.click(screen.getByRole("button", { name: "Use this itinerary" }));
    await user.type(screen.getByLabelText("Departure date"), "2027-04-10");
    await user.click(screen.getByRole("button", { name: "Create private trip" }));

    expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Creating trip…" })).toBeDisabled();
    expect(screen.getByLabelText("Trip name")).toBeDisabled();
    expect(screen.getByLabelText("Departure date")).toBeDisabled();
    expect(screen.getByLabelText("Currency")).toBeDisabled();

    resolveRequest(
      jsonResponse(
        { error: { code: "PUBLIC_PLAN_NOT_FOUND", message: "Plan is unavailable." } },
        404,
      ),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Plan is unavailable.");
    expect(screen.getByRole("button", { name: "Create private trip" })).toBeEnabled();
    expect(pushMock).not.toHaveBeenCalled();
  });
});

describe("ClonePlanDialog in Vietnamese (Wave J)", () => {
  it("translates the dialog and the known API error codes", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "RATE_LIMITED", message: "Too many requests." } }, 429),
    );
    render(
      <LocaleProvider locale="vi">
        <ClonePlanDialog {...props} />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Dùng lịch trình này" }));
    const dialog = screen.getByRole("dialog", { name: "Tạo chuyến đi từ lịch trình này" });
    expect(within(dialog).getByText("4 ngày")).toBeVisible();
    expect(within(dialog).getByLabelText("Tên chuyến đi")).toHaveValue(props.title);
    expect(within(dialog).getByLabelText("Tiền tệ")).toHaveValue("VND");
    await user.type(within(dialog).getByLabelText("Ngày khởi hành"), "2027-05-01");
    await user.click(within(dialog).getByRole("button", { name: "Tạo chuyến đi riêng" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Bạn thao tác quá nhanh. Đợi một lát rồi thử lại.",
    );
    expect(within(dialog).getByRole("button", { name: "Hủy" })).toBeVisible();
    expect(findEnglishLeft(dialog, [detailMessages], ["Too many requests."])).toEqual([]);
  });

  it("keeps the server message for a code without a translation", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "SOMETHING_NEW", message: "Server says no." } }, 500),
    );
    render(
      <LocaleProvider locale="vi">
        <ClonePlanDialog {...props} />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Dùng lịch trình này" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText("Ngày khởi hành"), "2027-05-01");
    await user.click(within(dialog).getByRole("button", { name: "Tạo chuyến đi riêng" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Server says no.");
  });
});
