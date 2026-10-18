import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ExpenseDashboard } from "@/modules/expenses/ui/expense-dashboard";
import type { ExpenseDto, SettlementDto } from "@/modules/expenses/domain/dto";

const props = {
  tripId: "trip-1",
  currentUserId: "user-1",
  currency: "VND",
  members: [{ userId: "user-1", name: "Linh" }],
  names: { "user-1": "Linh" },
  initialExpenses: [],
  initialSettlement: {
    currency: "VND",
    balances: [{ userId: "user-1", balance: "0" }],
    transfers: [],
    payments: [],
    reduction: { directCount: 0, simplifiedCount: 0 },
  },
};

describe("Expense dashboard", () => {
  it("opens a real create form with payer, participants and split modes", async () => {
    const user = userEvent.setup();
    render(<ExpenseDashboard {...props} />);

    await user.click(screen.getByRole("button", { name: "Add expense" }));

    expect(screen.getByRole("dialog", { name: "Add expense" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save expense" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Linh" })).toBeChecked();
    expect(screen.getByRole("option", { name: "By percentage" })).toBeInTheDocument();
  });

  it("shows a real empty state and category control", () => {
    render(<ExpenseDashboard {...props} />);
    expect(screen.getByText("No expenses yet")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("all");
    expect(screen.getByText("No transfers are needed right now.")).toBeVisible();
    expect(screen.getByText("0 expenses recorded")).toBeVisible();
    expect(screen.getByText("1 person")).toBeVisible();
  });

  it("shows real Vietnamese balances, suggested transfers and split details without payment actions", async () => {
    const user = userEvent.setup();
    const initialExpenses: ExpenseDto[] = [
      {
        id: "expense-1",
        tripId: "trip-1",
        paidBy: "user-2",
        createdBy: "user-2",
        amount: "12480000",
        description: "Tiền homestay",
        category: "Lưu trú",
        splitType: "EQUAL",
        expenseDate: "2027-03-24T10:00:00.000Z",
        createdAt: "2027-03-24T10:00:00.000Z",
        splits: [
          { userId: "user-1", amount: "6240000", percentage: null },
          { userId: "user-2", amount: "6240000", percentage: null },
        ],
      },
    ];
    const initialSettlement: SettlementDto = {
      currency: "VND",
      balances: [
        { userId: "user-1", balance: "-6240000" },
        { userId: "user-2", balance: "6240000" },
      ],
      transfers: [{ fromUserId: "user-1", toUserId: "user-2", amount: "6240000" }],
      payments: [],
      reduction: { directCount: 0, simplifiedCount: 0 },
    };
    render(
      <ExpenseDashboard
        {...props}
        members={[...props.members, { userId: "user-2", name: "Mai" }]}
        names={{ "user-1": "Linh", "user-2": "Mai" }}
        initialExpenses={initialExpenses}
        initialSettlement={initialSettlement}
      />,
    );

    expect(screen.getByText("Tiền homestay")).toBeVisible();
    expect(screen.getByText("24 Mar 2027", { exact: false })).toBeVisible();
    expect(screen.getAllByText(/12,480,000\s*₫/).length).toBeGreaterThan(0);
    expect(screen.getByText("You owe")).toBeVisible();
    expect(screen.getByText("1 expense recorded")).toBeVisible();
    expect(screen.getByText("2 people")).toBeVisible();
    expect(screen.getByText(/Split equally · 2 people/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Received" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Edit expense Tiền homestay/ }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByText("View split"));
    expect(screen.getAllByText(/6,240,000\s*₫/).length).toBeGreaterThan(0);

    // Who-owes-whom comes before the expense list in reading order (mobile shows it first).
    const balances = screen.getByRole("complementary", {
      name: "Balances and suggested transfers",
    });
    // Each name next to an avatar is announced once: the avatar copy is hidden.
    const balanceAvatars = balances.querySelectorAll('[title="Mai"], [title="Linh"]');
    expect(balanceAvatars.length).toBeGreaterThan(0);
    balanceAvatars.forEach((avatar) => expect(avatar).toHaveAttribute("aria-hidden", "true"));
    // The arrow is decorative; the transfer reads as a sentence.
    expect(balances).toHaveTextContent(/Linh pays Mai/);
    const firstExpense = screen.getByText("Tiền homestay");
    expect(
      balances.compareDocumentPosition(firstExpense) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
