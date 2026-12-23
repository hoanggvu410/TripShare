import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import { BudgetCard, SpendingCharts } from "@/modules/expenses/ui/spending-insights";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

// Tạo khoản chi mẫu.
function expense(amount: string, expenseDate: string, paidBy = "a"): ExpenseDto {
  return {
    id: `${amount}-${expenseDate}`,
    tripId: "t1",
    paidBy,
    createdBy: paidBy,
    amount,
    description: "Lunch",
    category: null,
    splitType: "EQUAL",
    original: null,
    expenseDate,
    createdAt: expenseDate,
    splits: [
      { userId: "a", amount: String(Number(amount) / 2), percentage: null },
      { userId: "b", amount: String(Number(amount) / 2), percentage: null },
    ],
  };
}

const base = {
  tripId: "t1",
  currency: "VND",
  startDate: "2099-05-01",
  endDate: "2099-05-02",
  memberCount: 2,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BudgetCard", () => {
  it("shows what is spent and left, and the average per person per day", () => {
    render(
      <BudgetCard
        {...base}
        isOwner={false}
        expenses={[expense("400000", "2099-05-01T03:00:00Z")]}
        initialBudget={{ amount: "1000000" }}
      />,
    );
    expect(screen.getByRole("meter", { name: "Budget" })).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByText(/left · 40% used/)).toBeInTheDocument();
    // 600,000 left over 2 days and 2 people.
    expect(screen.getByText(/About .*150,000.* per person per day left/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Set budget" })).not.toBeInTheDocument();
  });

  it("marks an overspent budget", () => {
    render(
      <BudgetCard
        {...base}
        isOwner
        expenses={[expense("1200000", "2099-05-01T03:00:00Z")]}
        initialBudget={{ amount: "1000000" }}
      />,
    );
    expect(screen.getByText(/over budget/)).toBeInTheDocument();
    expect(screen.queryByText(/per person per day/)).not.toBeInTheDocument();
  });

  it("lets the owner set a budget", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ amount: "2000000" }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<BudgetCard {...base} isOwner expenses={[]} initialBudget={{ amount: null }} />);
    expect(screen.getByText("Set a budget to see how much is left.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Set budget" }));
    await userEvent.type(screen.getByLabelText("Trip budget (VND)"), "2,000,000");
    await userEvent.click(screen.getByRole("button", { name: "Save budget" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Budget saved."));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/trips/t1/budget",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ amount: "2000000" }) }),
    );
    expect(screen.getByRole("meter", { name: "Budget" })).toBeInTheDocument();
  });

  it("refuses zero without calling the server, in Vietnamese", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <LocaleProvider locale="vi">
        <BudgetCard {...base} isOwner expenses={[]} initialBudget={{ amount: null }} />
      </LocaleProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Đặt ngân sách" }));
    await userEvent.type(screen.getByLabelText("Ngân sách chuyến đi (VND)"), "0");
    await userEvent.click(screen.getByRole("button", { name: "Lưu ngân sách" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Nhập số tiền lớn hơn 0.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("SpendingCharts", () => {
  it("draws one bar per trip day and one row per person", () => {
    render(
      <SpendingCharts
        currency="VND"
        expenses={[
          expense("100000", "2099-05-01T05:00:00Z"),
          expense("300000", "2099-05-02T05:00:00Z", "b"),
        ]}
        startDate="2099-05-01"
        endDate="2099-05-02"
        names={{ a: "An", b: "Bình" }}
        formerMember="Former member"
      />,
    );
    const days = screen.getByRole("list", { name: "Spending by day" });
    expect(days.querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByText("An", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Bình", { selector: "p" })).toBeInTheDocument();
  });

  it("draws nothing without expenses, and says so when none fall on trip days", () => {
    const { container, unmount } = render(
      <SpendingCharts
        currency="VND"
        expenses={[]}
        startDate="2099-05-01"
        endDate="2099-05-02"
        names={{}}
        formerMember="Former member"
      />,
    );
    expect(container).toBeEmptyDOMElement();
    unmount();
    render(
      <SpendingCharts
        currency="VND"
        expenses={[expense("100000", "2099-04-20T05:00:00Z")]}
        startDate="2099-05-01"
        endDate="2099-05-02"
        names={{ a: "An" }}
        formerMember="Former member"
      />,
    );
    expect(screen.getByText("No spending on trip days yet.")).toBeInTheDocument();
  });
});
