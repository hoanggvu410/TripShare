import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettleUp } from "@/modules/expenses/ui/settle-up";
import type { SettlementDto } from "@/modules/expenses/domain/dto";

const fetchMock = vi.fn<typeof fetch>();

const names = { "user-1": "Linh", "user-2": "Mai", "user-3": "An" };

const settlement: SettlementDto = {
  currency: "VND",
  balances: [
    { userId: "user-1", balance: "-90000" },
    { userId: "user-2", balance: "170000" },
    { userId: "user-3", balance: "-80000" },
  ],
  transfers: [
    { fromUserId: "user-1", toUserId: "user-2", amount: "120000" },
    { fromUserId: "user-3", toUserId: "user-2", amount: "50000" },
  ],
  payments: [
    {
      id: "payment/1",
      fromUserId: "user-3",
      toUserId: "user-1",
      amount: "30000",
      original: null,
      createdBy: "user-3",
      createdAt: "2026-10-19T08:30:00.000Z",
    },
  ],
  reduction: { directCount: 4, simplifiedCount: 3 },
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function errorResponse(status: number, code: string, message: string) {
  return jsonResponse({ error: { code, message } }, status);
}

function renderSettleUp(overrides: Partial<ComponentProps<typeof SettleUp>> = {}) {
  const onChanged = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const view = render(
    <SettleUp
      tripId="trip 1"
      currentUserId="user-1"
      currency="VND"
      names={names}
      settlement={settlement}
      onChanged={onChanged}
      {...overrides}
    />,
  );
  return { ...view, onChanged };
}

const linhPaysMai = /^Mark Linh pays Mai 120,000\s₫ as paid$/;
const anPaysMai = /^Mark An pays Mai 50,000\s₫ as paid$/;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SettleUp", () => {
  it("lets the receiver remind each member who owes them, and shows refusals", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        errorResponse(429, "REMINDER_TOO_SOON", "You already reminded this member today."),
      );
    renderSettleUp({ currentUserId: "user-2" });

    expect(screen.getAllByRole("button", { name: /^Remind / })).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /^Remind Linh to pay 120,000/ }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/trip%201/settlement/reminders",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ fromUserId: "user-1" }) }),
    );
    expect(await screen.findByText("Reminder sent to Linh.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Remind An to pay/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You already reminded this member today.",
    );
  });

  it("shows no reminder to the member who owes", () => {
    renderSettleUp();
    expect(screen.queryByRole("button", { name: /^Remind / })).not.toBeInTheDocument();
  });

  it("enables the tick only for the payer or the receiver of each transfer", () => {
    renderSettleUp();

    expect(screen.getByRole("checkbox", { name: linhPaysMai })).toBeEnabled();
    const other = screen.getByRole("checkbox", { name: anPaysMai });
    expect(other).toBeDisabled();
    expect(other).not.toBeChecked();
    expect(other).toHaveAccessibleDescription("Only An or Mai can mark this");
  });

  it("gives the receiver an enabled tick and a bystander no enabled control at all", () => {
    const { unmount } = renderSettleUp({ currentUserId: "user-2" });
    expect(screen.getByRole("checkbox", { name: linhPaysMai })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: anPaysMai })).toBeEnabled();
    unmount();

    renderSettleUp({ currentUserId: "user-4" });
    screen.getAllByRole("checkbox").forEach((checkbox) => expect(checkbox).toBeDisabled());
    expect(screen.queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument();
  });

  it("posts exactly the displayed transfer, shows it as pending, then refreshes", async () => {
    const user = userEvent.setup();
    let resolve!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((done) => (resolve = done)));
    const { onChanged } = renderSettleUp();

    const checkbox = screen.getByRole("checkbox", { name: linhPaysMai });
    await user.click(checkbox);

    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip%201/settlement/payments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fromUserId: "user-1", toUserId: "user-2", amount: "120000" }),
    });
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeDisabled();
    expect(checkbox.closest("li")).toHaveAttribute("aria-busy", "true");

    resolve(jsonResponse({ id: "payment-2" }, 201));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(checkbox).not.toBeChecked());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("rolls the tick back and shows an alert when the request fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(500, "INTERNAL_ERROR", "Something went wrong."));
    const { onChanged } = renderSettleUp();

    const checkbox = screen.getByRole("checkbox", { name: linhPaysMai });
    await user.click(checkbox);

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toBeEnabled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("rolls back on a network failure", async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderSettleUp();

    const checkbox = screen.getByRole("checkbox", { name: linhPaysMai });
    await user.click(checkbox);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not mark the transfer as paid. Try again.",
    );
    expect(checkbox).not.toBeChecked();
  });

  it("refetches and explains when the settlement changed (409)", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      errorResponse(409, "SETTLEMENT_CHANGED", "The suggested transfers have changed."),
    );
    const { onChanged } = renderSettleUp();

    await user.click(screen.getByRole("checkbox", { name: linhPaysMai }));

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Balances changed. Please check the transfers again.",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lists payments with who marked them and offers Undo only to the two parties", () => {
    const { unmount } = renderSettleUp({ currentUserId: "user-2" });
    const paid = screen.getByRole("region", { name: "Paid" });
    expect(paid).toHaveTextContent(/An paid Linh/);
    expect(paid).toHaveTextContent(/30,000\s₫/);
    expect(paid).toHaveTextContent("Marked by An");
    expect(within(paid).getByText(/19 Oct 2026/)).toHaveAttribute(
      "dateTime",
      "2026-10-19T08:30:00.000Z",
    );
    expect(within(paid).queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument();
    unmount();

    renderSettleUp({ currentUserId: "user-1" });
    expect(
      within(screen.getByRole("region", { name: "Paid" })).getByRole("button", {
        name: /^Undo An paid Linh 30,000\s₫$/,
      }),
    ).toBeEnabled();
  });

  it("deletes the payment on Undo and refreshes", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { onChanged } = renderSettleUp({ currentUserId: "user-3" });

    await user.click(screen.getByRole("button", { name: /^Undo An paid Linh/ }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/trip%201/settlement/payments/payment%2F1",
      { method: "DELETE" },
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("keeps the payment and shows an alert when Undo fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      errorResponse(403, "FORBIDDEN", "Only the payer or the receiver can mark this transfer."),
    );
    const { onChanged } = renderSettleUp({ currentUserId: "user-3" });

    const undo = screen.getByRole("button", { name: /^Undo An paid Linh/ });
    await user.click(undo);

    const paid = screen.getByRole("region", { name: "Paid" });
    expect(await within(paid).findByRole("alert")).toHaveTextContent(
      "Only the payer or the receiver can mark this transfer.",
    );
    expect(undo).toBeEnabled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("refreshes when the payment was already removed", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      errorResponse(404, "SETTLEMENT_PAYMENT_NOT_FOUND", "Settlement payment not found."),
    );
    const { onChanged } = renderSettleUp({ currentUserId: "user-3" });

    await user.click(screen.getByRole("button", { name: /^Undo An paid Linh/ }));

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status")).toHaveTextContent("This payment was already removed.");
  });

  it("shows the reduction line only when simplifying removed debts", () => {
    const { unmount } = renderSettleUp();
    expect(screen.getByText("Simplified from 4 direct debts to 3 transfers")).toBeVisible();
    unmount();

    const { unmount: unmountEqual } = renderSettleUp({
      settlement: { ...settlement, reduction: { directCount: 2, simplifiedCount: 2 } },
    });
    expect(screen.queryByText(/^Simplified from/)).not.toBeInTheDocument();
    unmountEqual();

    renderSettleUp({
      settlement: { ...settlement, reduction: { directCount: 1, simplifiedCount: 2 } },
    });
    expect(screen.queryByText(/^Simplified from/)).not.toBeInTheDocument();
  });

  it("says everyone is settled up once every transfer is paid", () => {
    renderSettleUp({ settlement: { ...settlement, transfers: [] } });

    expect(screen.getByText("All paid up")).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Tick a transfer/)).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Paid" })).toBeVisible();
  });

  it("hides the Paid block when nothing has been paid", () => {
    renderSettleUp({ settlement: { ...settlement, payments: [] } });

    expect(screen.queryByRole("region", { name: "Paid" })).not.toBeInTheDocument();
    expect(screen.getByText("Tick a transfer once paid.")).toBeVisible();
  });
});

describe("Settle up summary", () => {
  it("copies who pays whom for the group chat", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderSettleUp({ tripName: "Đà Lạt" });

    await user.click(screen.getByRole("button", { name: "Copy summary" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = writeText.mock.calls[0][0] as string;
    expect(text.split("\n").slice(0, 3)).toEqual([
      "Who pays whom · Đà Lạt",
      expect.stringMatching(/^• Linh → Mai: 120,000\s₫$/),
      expect.stringMatching(/^• An → Mai: 50,000\s₫$/),
    ]);
    expect(await screen.findByText("Summary copied. Paste it into the group chat.")).toBeVisible();
  });

  it("is not offered when nobody owes anything", () => {
    renderSettleUp({ settlement: { ...settlement, transfers: [] } });
    expect(screen.queryByRole("button", { name: "Copy summary" })).toBeNull();
  });

  it("records a transfer paid in another currency, suggesting the amount from today's rate", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ from: "USD", to: "VND", rate: "25000", updatedAt: null }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }));
    const { onChanged } = renderSettleUp();

    await user.click(
      screen.getByRole("button", { name: /^Linh paid Mai 120,000\s₫ in another currency$/ }),
    );
    const form = screen.getByRole("form", { name: /^Paid 120,000\s₫ in another currency$/ });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/trip%201/exchange-rate?from=USD",
      expect.anything(),
    );
    const amount = within(form).getByLabelText("Amount paid (USD)");
    await waitFor(() => expect(amount).toHaveValue("4.80"));
    expect(within(form).getByText(/1 USD = 25000 VND/)).toBeVisible();

    await user.clear(amount);
    await user.type(amount, "5");
    await user.click(within(form).getByRole("button", { name: "Mark as paid" }));

    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/trips/trip%201/settlement/payments",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          fromUserId: "user-1",
          toUserId: "user-2",
          amount: "120000",
          original: { amount: "5", currency: "USD" },
        }),
      }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("lets the amount be typed when the rate is unavailable, and checks it", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(errorResponse(503, "EXCHANGE_RATE_UNAVAILABLE", "No rate"));
    renderSettleUp();

    await user.click(
      screen.getByRole("button", { name: /^Linh paid Mai 120,000\s₫ in another currency$/ }),
    );
    const form = screen.getByRole("form");
    expect(
      await within(form).findByText("Could not get today's rate. Type the amount that was paid."),
    ).toBeVisible();
    await user.type(within(form).getByLabelText("Amount paid (USD)"), "4.555");
    await user.click(within(form).getByRole("button", { name: "Mark as paid" }));
    expect(within(form).getByRole("alert")).toHaveTextContent(/no more decimals/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("shows what a payment was paid in", () => {
    renderSettleUp({
      settlement: {
        ...settlement,
        payments: [{ ...settlement.payments[0], original: { amount: "1.2", currency: "USD" } }],
      },
    });
    expect(screen.getByText(/\(paid as 1\.2\sUSD\)/)).toBeVisible();
  });

  it("does not offer another currency to someone outside the transfer", () => {
    renderSettleUp();
    expect(
      screen.queryByRole("button", { name: /^An paid Mai 50,000\s₫ in another currency$/ }),
    ).toBeNull();
  });
});
