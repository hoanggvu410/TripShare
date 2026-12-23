import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { preparePhoto } = vi.hoisted(() => ({ preparePhoto: vi.fn() }));
vi.mock("@/modules/trips/ui/photos/prepare-photo", () => ({ preparePhoto }));

import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import { ExpenseDashboard } from "@/modules/expenses/ui/expense-dashboard";

const settlement = {
  currency: "VND",
  balances: [{ userId: "user-1", balance: "0" }],
  transfers: [],
  payments: [],
  reduction: { directCount: 0, simplifiedCount: 0 },
};
const props = {
  tripId: "trip-1",
  currentUserId: "user-1",
  isOwner: false,
  currency: "VND",
  members: [{ userId: "user-1", name: "Linh" }],
  names: { "user-1": "Linh" },
  initialExpenses: [],
  initialSettlement: settlement,
};

const saved: ExpenseDto = {
  id: "e1",
  tripId: "trip-1",
  paidBy: "user-1",
  createdBy: "user-1",
  amount: "326030",
  description: "Ramen",
  category: null,
  splitType: "EQUAL",
  expenseDate: "2026-12-22T03:00:00.000Z",
  createdAt: "2026-12-22T03:00:00.000Z",
  splits: [{ userId: "user-1", amount: "326030", percentage: null }],
  original: { amount: "12.50", currency: "USD", rate: "26082.43318" },
};

/** Tạo phản hồi JSON giả. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Paid in another currency (plan 41 L17)", () => {
  it("fetches today's rate, converts the amount and saves the original", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/exchange-rate"))
        return json({
          from: "USD",
          to: "VND",
          rate: "26082.43318",
          updatedAt: "2026-12-22T00:02:31.000Z",
        });
      if (init?.method === "POST") return json(saved, 201);
      if (url.endsWith("/settlement")) return json(settlement);
      return json([saved]);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ExpenseDashboard {...props} />);
    await user.click(screen.getByRole("button", { name: "Add expense" }));
    const dialog = screen.getByRole("dialog", { name: "Add expense" });
    await user.type(within(dialog).getByRole("textbox", { name: "Expense" }), "Ramen");
    await user.click(within(dialog).getByRole("checkbox", { name: "Paid in another currency" }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/trip-1/exchange-rate?from=USD",
      expect.anything(),
    );
    const rate = within(dialog).getByRole("textbox", { name: "Exchange rate (1 USD in VND)" });
    await waitFor(() => expect(rate).toHaveValue("26082.43318"));
    expect(
      within(dialog).getByRole("link", { name: "Rate from ExchangeRate-API" }),
    ).toHaveAttribute("rel", "noopener noreferrer");
    await user.type(within(dialog).getByRole("textbox", { name: "Amount paid (USD)" }), "12.50");

    expect(within(dialog).getByText("Counted as 326,030 ₫ in the trip currency")).toBeVisible();
    const amount = within(dialog).getByRole("textbox", { name: "Amount (₫)" });
    expect(amount).toHaveValue("326030");
    expect(amount).toHaveAttribute("readonly");

    await user.click(within(dialog).getByRole("button", { name: "Save expense" }));
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
      amount: "326030",
      original: { amount: "12.50", currency: "USD", rate: "26082.43318" },
    });
    await waitFor(() =>
      expect(screen.getByText("Paid 12.50 USD · 1 USD = 26,082 ₫")).toBeVisible(),
    );
  });

  it("lets the member type the rate when it cannot be fetched", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({ error: { code: "EXCHANGE_RATE_UNAVAILABLE", message: "No rate." } }, 503),
      ),
    );
    render(<ExpenseDashboard {...props} />);
    await user.click(screen.getByRole("button", { name: "Add expense" }));
    const dialog = screen.getByRole("dialog", { name: "Add expense" });
    await user.click(within(dialog).getByRole("checkbox", { name: "Paid in another currency" }));
    await waitFor(() =>
      expect(within(dialog).getByText("Could not get the rate. Enter it yourself.")).toBeVisible(),
    );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Currency paid in" }),
      "THB",
    );
    await user.type(within(dialog).getByRole("textbox", { name: "Amount paid (THB)" }), "100");
    await user.type(
      within(dialog).getByRole("textbox", { name: "Exchange rate (1 THB in VND)" }),
      "763.5",
    );
    expect(within(dialog).getByText("Counted as 76,350 ₫ in the trip currency")).toBeVisible();
  });

  it("turns it on from a receipt in another currency", async () => {
    const user = userEvent.setup();
    preparePhoto.mockResolvedValue({
      blob: new Blob(["x"], { type: "image/webp" }),
      contentType: "image/webp",
      width: 1,
      height: 1,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("/exchange-rate")
          ? json({ from: "JPY", to: "VND", rate: "161.686261", updatedAt: null })
          : json({
              amount: "1200",
              receiptCurrency: "JPY",
              currencyMatches: false,
              description: "Ichiran",
              date: null,
              category: "Food",
            }),
      ),
    );
    render(<ExpenseDashboard {...props} />);
    await user.click(screen.getByRole("button", { name: "Add expense" }));
    const dialog = screen.getByRole("dialog", { name: "Add expense" });
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(["raw"], "receipt.jpg", { type: "image/jpeg" }));

    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: "Amount paid (JPY)" })).toHaveValue(
        "1200",
      ),
    );
    await waitFor(() =>
      expect(within(dialog).getByText("Counted as 194,024 ₫ in the trip currency")).toBeVisible(),
    );
    expect(screen.getByRole("status")).toHaveTextContent("The receipt shows 1,200 JPY.");
  });
});
