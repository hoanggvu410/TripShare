import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClonePlanDialog } from "@/components/community/clone-plan-dialog";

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

    expect(screen.getByRole("link", { name: "Clone this Plan" })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Fplans%2Fplan%252Fwith%2520slash",
    );
  });

  it("opens an accessible configuration dialog with source facts and defaults", async () => {
    const user = userEvent.setup();
    render(<ClonePlanDialog {...props} />);

    await user.click(screen.getByRole("button", { name: "Clone this Plan" }));

    const dialog = screen.getByRole("dialog", { name: "Create your private Trip" });
    expect(within(dialog).getByText("Kyoto, Japan")).toBeVisible();
    expect(within(dialog).getByText("4 days")).toBeVisible();
    expect(within(dialog).getByLabelText("Trip name")).toHaveValue(props.title);
    expect(within(dialog).getByLabelText("Start date")).toBeRequired();
    expect(within(dialog).getByLabelText("Currency")).toHaveValue("VND");
    expect(within(dialog).getByLabelText("Currency")).toHaveAttribute("pattern", "[A-Za-z]{3}");
  });

  it("submits only the frozen fields and redirects to the new private Trip", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "new-trip" }, 201));
    render(<ClonePlanDialog {...props} />);

    await user.click(screen.getByRole("button", { name: "Clone this Plan" }));
    await user.clear(screen.getByLabelText("Trip name"));
    await user.type(screen.getByLabelText("Trip name"), "  My Kyoto spring  ");
    await user.type(screen.getByLabelText("Start date"), "2027-04-10");
    await user.clear(screen.getByLabelText("Currency"));
    await user.type(screen.getByLabelText("Currency"), "cad");
    await user.click(screen.getByRole("button", { name: "Create private Trip" }));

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

    await user.click(screen.getByRole("button", { name: "Clone this Plan" }));
    await user.type(screen.getByLabelText("Start date"), "2027-04-10");
    await user.click(screen.getByRole("button", { name: "Create private Trip" }));

    expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Creating Trip…" })).toBeDisabled();
    expect(screen.getByLabelText("Trip name")).toBeDisabled();
    expect(screen.getByLabelText("Start date")).toBeDisabled();
    expect(screen.getByLabelText("Currency")).toBeDisabled();

    resolveRequest(
      jsonResponse(
        { error: { code: "PUBLIC_PLAN_NOT_FOUND", message: "Plan is unavailable." } },
        404,
      ),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Plan is unavailable.");
    expect(screen.getByRole("button", { name: "Create private Trip" })).toBeEnabled();
    expect(pushMock).not.toHaveBeenCalled();
  });
});
