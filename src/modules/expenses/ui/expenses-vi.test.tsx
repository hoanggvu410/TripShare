import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ExpenseDto, SettlementDto } from "@/modules/expenses/domain/dto";
import { ExpenseDashboard } from "@/modules/expenses/ui/expense-dashboard";
import { ExpenseItem } from "@/modules/expenses/ui/expense-item";
import {
  categoryLabel,
  expenseApiErrorText,
  localizeExpenseNames,
} from "@/modules/expenses/ui/messages";
import { SettleUp } from "@/modules/expenses/ui/settle-up";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

// Plan 39 §4.4: every expenses component in Vietnamese, with no English left in its text or in
// the attributes a screen reader or a sighted reader meets.
const ENGLISH =
  /\b(Add|Expenses?|expenses?|Group|Your|share|You|Paid|paid|Split|split|Save|Cancel|Delete|Category|Food|Stay|Other|Suggested|transfers?|Undo|Marked|All|settled|Settled|person|people|Owes|owed|Edit|View|Tick|Only|Former|left|payment)\b/;

function englishIn(container: HTMLElement) {
  const attributes = [...container.querySelectorAll("[aria-label],[placeholder],[title]")].flatMap(
    (element) =>
      ["aria-label", "placeholder", "title"]
        .map((name) => element.getAttribute(name))
        .filter((value): value is string => Boolean(value)),
  );
  const text = [container.textContent ?? "", ...attributes].join("\n");
  return text.match(ENGLISH)?.[0] ?? null;
}

function vi_(children: ReactNode) {
  return render(<LocaleProvider locale="vi">{children}</LocaleProvider>);
}

const expense: ExpenseDto = {
  id: "expense-1",
  tripId: "trip-1",
  paidBy: "user-1",
  createdBy: "user-1",
  amount: "300000",
  description: "Bún chả",
  category: "Food",
  splitType: "EQUAL",
  original: null,
  expenseDate: "2026-11-12T12:00:00.000Z",
  createdAt: "2026-11-12T12:00:00.000Z",
  splits: [
    { userId: "user-1", amount: "150000", percentage: null },
    { userId: "user-2", amount: "150000", percentage: null },
  ],
};

const settlement: SettlementDto = {
  currency: "VND",
  balances: [
    { userId: "user-1", balance: "150000" },
    { userId: "user-2", balance: "-150000" },
  ],
  transfers: [{ fromUserId: "user-2", toUserId: "user-1", amount: "150000" }],
  payments: [
    {
      id: "payment-1",
      fromUserId: "user-2",
      toUserId: "user-1",
      amount: "1234567",
      original: null,
      createdBy: "user-2",
      createdAt: "2026-10-19T08:30:00.000Z",
    },
  ],
  reduction: { directCount: 3, simplifiedCount: 1 },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("expenses UI in Vietnamese (plan 39 §4.4)", () => {
  it("translates the dashboard, its list and the money format", () => {
    const { container } = vi_(
      <ExpenseDashboard
        tripId="trip-1"
        currentUserId="user-1"
        isOwner={false}
        currency="VND"
        members={[
          { userId: "user-1", name: "Linh" },
          { userId: "user-2", name: "Mai" },
        ]}
        names={{ "user-1": "Linh", "user-2": "Mai" }}
        initialExpenses={[expense]}
        initialSettlement={settlement}
      />,
    );
    expect(screen.getByRole("heading", { name: "Chi tiêu chung" })).toBeVisible();
    expect(screen.getByText("Tổng cả nhóm")).toBeVisible();
    expect(screen.getByText("Phần của bạn")).toBeVisible();
    expect(screen.getByText("Bạn sẽ nhận lại")).toBeVisible();
    expect(screen.getByText("Đã ghi 1 khoản chi")).toBeVisible();
    expect(screen.getByRole("button", { name: "Thêm khoản chi" })).toBeVisible();
    // Category: the stored value stays "Food"; only the label is Vietnamese.
    const filters = screen.getByRole("group", { name: "Lọc theo danh mục" });
    expect(within(filters).getByRole("button", { name: "Tất cả (1)" })).toBeVisible();
    expect(within(filters).getByRole("button", { name: "Ăn uống" })).toBeVisible();
    expect(container).toHaveTextContent("Chia đều · 2 người");
    expect(screen.getByRole("button", { name: "Sửa khoản chi Bún chả" })).toBeVisible();
    expect(screen.getByText("Xem cách chia")).toBeVisible();
    // vi money: dot grouping, non-breaking space before the currency (J1 formatMoney).
    expect(screen.getAllByText(/^300\.000\s₫$/).length).toBeGreaterThan(0);
    expect(englishIn(container)).toBeNull();
  });

  it("translates the Add expense dialog, split modes, categories and summaries", async () => {
    const user = userEvent.setup();
    vi_(
      <ExpenseDashboard
        tripId="trip-1"
        currentUserId="user-1"
        isOwner={false}
        currency="VND"
        members={[
          { userId: "user-1", name: "Linh" },
          { userId: "user-2", name: "Mai" },
        ]}
        names={{ "user-1": "Linh", "user-2": "Mai" }}
        initialExpenses={[]}
        initialSettlement={{ ...settlement, transfers: [], payments: [] }}
      />,
    );
    await user.click(screen.getAllByRole("button", { name: "Thêm khoản chi" })[0]);
    const dialog = screen.getByRole("dialog", { name: "Thêm khoản chi" });
    expect(within(dialog).getByText("Ai trả và chia thế nào.")).toBeVisible();
    expect(within(dialog).getByRole("combobox", { name: "Người trả" })).toBeVisible();
    expect(within(dialog).getByRole("option", { name: "Linh (bạn)" })).toBeInTheDocument();
    const categories = within(dialog).getByRole("group", { name: /Danh mục/ });
    for (const label of ["Ăn uống", "Lưu trú", "Di chuyển", "Hoạt động", "Mua sắm", "Khác"]) {
      expect(within(categories).getByRole("button", { name: label })).toBeVisible();
    }
    const split = within(dialog).getByRole("radiogroup", { name: "Cách chia" });
    await user.click(within(split).getByRole("radio", { name: "Theo phần trăm" }));
    expect(within(dialog).getByRole("textbox", { name: "Phần trăm của Mai" })).toBeVisible();
    expect(within(dialog).getByText("Tổng phần trăm phải bằng 100%")).toBeVisible();
    await user.click(within(split).getByRole("radio", { name: "Chia đều" }));
    expect(within(dialog).getByText("2 người · mỗi người trả")).toBeVisible();
    expect(screen.getByRole("button", { name: "Lưu khoản chi" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Hủy" })).toBeVisible();
    expect(englishIn(dialog)).toBeNull();
  });

  it("shows Vietnamese text for a known API error code", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: { code: "INVALID_SPLIT", message: "Split total does not match Expense amount." },
          }),
          { status: 422, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    vi_(
      <ExpenseDashboard
        tripId="trip-1"
        currentUserId="user-1"
        isOwner={false}
        currency="VND"
        members={[{ userId: "user-1", name: "Linh" }]}
        names={{ "user-1": "Linh" }}
        initialExpenses={[]}
        initialSettlement={{ ...settlement, balances: [], transfers: [], payments: [] }}
      />,
    );
    await user.click(screen.getAllByRole("button", { name: "Thêm khoản chi" })[0]);
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getAllByRole("textbox")[0], "Taxi");
    await user.type(within(dialog).getAllByRole("textbox")[1], "100000");
    await user.click(screen.getByRole("button", { name: "Lưu khoản chi" }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Cách chia chưa hợp lệ. Kiểm tra người cùng chia và số tiền.",
      ),
    );
  });

  it("translates Settle up: transfers, the stamp, paid rows and Undo", () => {
    const { container } = vi_(
      <SettleUp
        tripId="trip-1"
        currentUserId="user-1"
        currency="VND"
        names={{ "user-1": "Linh", "user-2": "Mai" }}
        settlement={settlement}
        onChanged={() => undefined}
      />,
    );
    expect(screen.getByRole("heading", { name: "Gợi ý chuyển tiền" })).toBeVisible();
    expect(screen.getByText("Rút gọn từ 3 khoản nợ trực tiếp còn 1 lần chuyển tiền")).toBeVisible();
    expect(screen.getByText("1 lần chuyển, không phải 3")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /^Đánh dấu Mai đã trả Linh 150\.000\s₫$/ }),
    ).toBeEnabled();
    expect(screen.getByRole("heading", { name: "Đã trả" })).toBeVisible();
    expect(screen.getByText("1 lần trả")).toBeVisible();
    expect(screen.getByText("Mai đã trả Linh")).toBeVisible();
    expect(screen.getByText(/Mai đánh dấu ·/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: /^Hoàn tác: Mai đã trả Linh 1\.234\.567\s₫$/ }),
    ).toHaveTextContent("Hoàn tác");
    expect(englishIn(container)).toBeNull();
  });

  it("translates the hint shown to people who cannot mark a transfer", () => {
    vi_(
      <SettleUp
        tripId="trip-1"
        currentUserId="user-9"
        currency="VND"
        names={{ "user-1": "Linh", "user-2": "Mai" }}
        settlement={{ ...settlement, payments: [] }}
        onChanged={() => undefined}
      />,
    );
    expect(screen.getByText("Chỉ Mai hoặc Linh được đánh dấu khoản này")).toBeVisible();
  });

  it("translates ExpenseItem through its locale prop", () => {
    const { container } = render(
      <ExpenseItem
        locale="vi"
        title="Bún chả"
        date="12 thg 11, 2026"
        paidBy="Linh"
        amount="300.000"
        currency="₫"
        splitDetails={<span>Mai</span>}
        canEdit
        onMenu={() => undefined}
      />,
    );
    expect(container).toHaveTextContent("Linh đã trả");
    expect(screen.getByText("Xem cách chia")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sửa khoản chi Bún chả" })).toBeVisible();
    expect(englishIn(container)).toBeNull();
  });
});

describe("expenses message helpers", () => {
  it("keeps English API messages and stored categories unchanged", () => {
    expect(expenseApiErrorText("en", "INVALID_SPLIT", "Server text.")).toBe("Server text.");
    expect(expenseApiErrorText("vi", "SOMETHING_NEW", "Server text.")).toBe("Server text.");
    expect(expenseApiErrorText("vi", "FORBIDDEN", "Server text.")).toBe(
      "Bạn không có quyền làm việc này.",
    );
    expect(categoryLabel("en", "food")).toBe("food");
    expect(categoryLabel("vi", "food")).toBe("Ăn uống");
    expect(categoryLabel("vi", "Accommodation")).toBe("Lưu trú");
    expect(categoryLabel("vi", "Vé tham quan")).toBe("Vé tham quan");
  });

  it("rebuilds the server's English name labels in Vietnamese only", () => {
    const names = { a: "Linh", b: "Mai (left)", c: "Former member", d: "Traveler" };
    const members = [
      { userId: "a", label: "Linh" },
      { userId: "d", label: null },
    ];
    expect(localizeExpenseNames("en", names, members)).toBe(names);
    expect(localizeExpenseNames("vi", names, members)).toEqual({
      a: "Linh",
      b: "Mai (đã rời)",
      c: "Thành viên cũ",
      d: "Du khách",
    });
  });
});
