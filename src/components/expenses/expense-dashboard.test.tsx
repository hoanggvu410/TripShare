import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ExpenseDashboard } from "@/components/expenses/expense-dashboard";

const props = {
  tripId: "trip-1",
  currentUserId: "user-1",
  currency: "VND",
  members: [{ userId: "user-1", name: "Traveler" }],
  names: { "user-1": "Traveler" },
  initialExpenses: [],
  initialSettlement: {
    currency: "VND",
    balances: [{ userId: "user-1", balance: "0" }],
    transfers: [],
  },
};

describe("Expense dashboard", () => {
  it("opens a real create form with payer, participants and split modes", async () => {
    const user = userEvent.setup();
    render(<ExpenseDashboard {...props} />);

    await user.click(screen.getByRole("button", { name: "Add Expense" }));

    expect(screen.getByRole("dialog", { name: "Add an expense" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save expense" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Traveler" })).toBeChecked();
    expect(screen.getByRole("option", { name: "Percentage" })).toBeInTheDocument();
  });

  it("shows a real empty state and category control", () => {
    render(<ExpenseDashboard {...props} />);
    expect(screen.getByText("No expenses yet")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("all");
    expect(screen.getByText("No transfers needed.")).toBeVisible();
  });
});
