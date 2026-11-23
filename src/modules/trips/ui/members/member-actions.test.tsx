import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

import { LeaveTripButton, RemoveMemberButton } from "@/modules/trips/ui/members/member-actions";

const outstanding = (message: string) =>
  Response.json({ error: { code: "OUTSTANDING_BALANCE", message } }, { status: 409 });

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RemoveMemberButton (plan 37 H-D1, H-D6)", () => {
  async function open(balance?: Parameters<typeof RemoveMemberButton>[0]["balance"]) {
    const user = userEvent.setup();
    render(<RemoveMemberButton tripId="trip-1" userId="user-2" name="Mai" balance={balance} />);
    await user.click(screen.getByRole("button", { name: "Remove Mai from the trip" }));
    return { user, dialog: screen.getByRole("dialog", { name: "Remove Mai from the trip?" }) };
  }

  it("without a balance says old links stop working and removes without the flag", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await open();

    expect(dialog).toHaveAccessibleDescription(
      "They lose access right away. Their account stays. They can't rejoin with an old invite link.",
    );
    expect(within(dialog).queryByText(/Settle up/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Remove member" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/members/user-2", {
      method: "DELETE",
    });
  });

  it("warns when the member owes and confirms with Remove anyway", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await open({ amount: "300000", currency: "VND", direction: "owes" });

    expect(dialog).toHaveAccessibleDescription(
      /can't rejoin with an old invite link\.\s*Mai still owes 300,000\s₫\. It stays in Settle up after they leave\./,
    );
    await user.click(within(dialog).getByRole("button", { name: "Remove anyway" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/trips/trip-1/members/user-2?confirmBalance=1",
        { method: "DELETE" },
      ),
    );
  });

  it("warns when the member is owed", async () => {
    const { dialog } = await open({ amount: "12.50", currency: "USD", direction: "owed" });
    expect(dialog).toHaveTextContent(
      /Mai is still owed 12\.50\sUSD\. It stays in Settle up after they leave\./,
    );
    expect(within(dialog).getByRole("button", { name: "Remove anyway" })).toBeEnabled();
  });

  it("on a 409 without a known balance shows the server message, refreshes and confirms next", async () => {
    const message = "This member still owes 300000 VND in this trip.";
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(outstanding(message))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await open();

    await user.click(within(dialog).getByRole("button", { name: "Remove member" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/trips/trip-1/members/user-2", {
      method: "DELETE",
    });

    await user.click(within(dialog).getByRole("button", { name: "Remove anyway" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/trips/trip-1/members/user-2?confirmBalance=1",
      { method: "DELETE" },
    );
  });
});

describe("LeaveTripButton (plan 37 H-D1)", () => {
  async function open(balance?: Parameters<typeof LeaveTripButton>[0]["balance"]) {
    const user = userEvent.setup();
    render(<LeaveTripButton tripId="trip-1" balance={balance} />);
    await user.click(screen.getByRole("button", { name: "Leave trip" }));
    return { user, dialog: screen.getByRole("dialog", { name: "Leave this trip?" }) };
  }

  it("without a balance leaves without the flag and goes to My Trips", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await open();

    expect(dialog).toHaveAccessibleDescription(
      "You lose access right away. An invite link lets you rejoin.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Leave trip" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/trips"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/leave", { method: "POST" });
  });

  it("warns when you owe and confirms with Leave anyway", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await open({ amount: "150000", currency: "VND", direction: "owes" });

    expect(dialog).toHaveTextContent(
      /You still owe 150,000\s₫\. It stays in Settle up after you leave\./,
    );
    await user.click(within(dialog).getByRole("button", { name: "Leave anyway" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/trips"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/leave?confirmBalance=1", {
      method: "POST",
    });
  });

  it("warns when others owe you", async () => {
    const { dialog } = await open({ amount: "1250000", currency: "VND", direction: "owed" });
    expect(dialog).toHaveTextContent(
      /Others still owe you 1,250,000\s₫\. It stays in Settle up after you leave\./,
    );
  });

  it("on a 409 without a known balance shows the server message and confirms next", async () => {
    const message = "You still owe 150000 VND in this trip.";
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(outstanding(message))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await open();

    await user.click(within(dialog).getByRole("button", { name: "Leave trip" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Leave anyway" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/trips"));
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/trips/trip-1/leave?confirmBalance=1", {
      method: "POST",
    });
  });

  it("keeps the plain button for any other error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({ error: { code: "FORBIDDEN", message: "Not allowed." } }, { status: 403 }),
      ),
    );
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: "Leave trip" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Not allowed.");
    expect(within(dialog).getByRole("button", { name: "Leave trip" })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
