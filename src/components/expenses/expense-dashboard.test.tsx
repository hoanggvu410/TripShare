import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { AddExpenseDialog, ExpenseFilters } from "@/components/expenses/expense-dashboard";

describe("Expense dashboard", () => {
  it("opens the frontend-only add expense form with an explicit disabled save state", async () => {
    const user = userEvent.setup();
    render(<AddExpenseDialog currency="VND" memberCount={5} />);

    await user.click(screen.getByRole("button", { name: "Add Expense" }));

    expect(screen.getByRole("dialog", { name: "Add an expense" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save expense" })).toBeDisabled();
    expect(screen.getByDisplayValue("Equally · 5 people")).toBeDisabled();
  });

  it("exposes the active category filter without relying on color alone", () => {
    render(
      <ExpenseFilters
        activeFilter="transit"
        options={[
          { value: "all", label: "All", count: 5, href: "/expenses" },
          { value: "transit", label: "Transit", count: 2, href: "/expenses?category=transit" },
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: /Transit/ })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: /All/ })).not.toHaveAttribute("aria-current");
  });
});
