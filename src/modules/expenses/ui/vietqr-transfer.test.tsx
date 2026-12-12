import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SettlementDto } from "@/modules/expenses/domain/dto";
import { SettleUp } from "@/modules/expenses/ui/settle-up";

const names = { "user-1": "Linh", "user-2": "Mai", "user-3": "An" };

const settlement: SettlementDto = {
  currency: "VND",
  balances: [],
  transfers: [
    { fromUserId: "user-1", toUserId: "user-2", amount: "120000" },
    { fromUserId: "user-3", toUserId: "user-1", amount: "50000" },
  ],
  payments: [],
  reduction: { directCount: 2, simplifiedCount: 2 },
};

/** Trả về Response JSON cho fetch giả. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Vẽ phần Thanh toán với người xem là Linh (user-1). */
function renderSettleUp(currency = "VND") {
  const onChanged = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  render(
    <SettleUp
      tripId="trip-1"
      currentUserId="user-1"
      currency={currency}
      names={names}
      settlement={{ ...settlement, currency }}
      onChanged={onChanged}
    />,
  );
  return { onChanged };
}

afterEach(() => vi.unstubAllGlobals());

describe("VietQR transfer in Settle up", () => {
  it("is offered only on the transfer the viewer owes, and only in VND", () => {
    renderSettleUp();
    expect(
      screen.getAllByRole("button", { name: /by VietQR$/ }).map((button) => button.textContent),
    ).toEqual(["Pay by VietQR"]);
    expect(screen.getByRole("button", { name: /^Pay Mai 120,000\s₫ by VietQR$/ })).toBeVisible();
  });

  it("is not offered in a trip that is not in VND", () => {
    renderSettleUp("USD");
    expect(screen.queryByRole("button", { name: /VietQR/ })).not.toBeInTheDocument();
  });

  it("shows the QR and the payee account, then marks the transfer as paid", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) =>
      String(input).includes("/payee")
        ? json({
            amount: "120000",
            bankAccount: { bankBin: "970436", accountNumber: "0011001234567", accountName: "MAI" },
          })
        : json({}, 201),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { onChanged } = renderSettleUp();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /^Pay Mai 120,000\s₫ by VietQR$/ }));
    const dialog = screen.getByRole("dialog", { name: "Pay Mai by VietQR" });
    expect(
      await within(dialog).findByRole("img", { name: "VietQR code to pay Mai" }),
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/trip-1/settlement/payee?toUserId=user-2",
      { cache: "no-store" },
    );
    expect(within(dialog).getByText("Vietcombank")).toBeVisible();
    expect(within(dialog).getByText("0011001234567")).toBeVisible();
    expect(within(dialog).getByText("TripShare Linh")).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "I have paid" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/trips/trip-1/settlement/payments",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ fromUserId: "user-1", toUserId: "user-2", amount: "120000" }),
      }),
    );
  });

  it("asks the payee to add an account when none is saved", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ amount: "120000", bankAccount: null })),
    );
    renderSettleUp();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Pay Mai 120,000\s₫ by VietQR$/ }));
    const dialog = screen.getByRole("dialog");
    expect(
      await within(dialog).findByText(
        "Mai has not added a payee account yet. Ask them to add one in Profile.",
      ),
    ).toBeVisible();
    expect(within(dialog).queryByRole("img")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "I have paid" })).not.toBeInTheDocument();
  });

  it("shows the server error when the debt is gone", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json(
          {
            error: {
              code: "TRANSFER_NOT_FOUND",
              message: "You do not owe this member in this trip.",
            },
          },
          404,
        ),
      ),
    );
    renderSettleUp();
    await userEvent.setup().click(screen.getByRole("button", { name: /Pay Mai/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You do not owe this member in this trip.",
    );
  });
});
