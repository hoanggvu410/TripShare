import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { preparePhoto } = vi.hoisted(() => ({ preparePhoto: vi.fn() }));
vi.mock("@/modules/trips/ui/photos/prepare-photo", () => ({ preparePhoto }));

import { ExpenseDashboard, canEditExpense } from "@/modules/expenses/ui/expense-dashboard";
import type { ExpenseDto, SettlementDto } from "@/modules/expenses/domain/dto";

const props = {
  tripId: "trip-1",
  currentUserId: "user-1",
  isOwner: false,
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Expense dashboard", () => {
  it("opens a real create form with payer, participants and split modes", async () => {
    const user = userEvent.setup();
    render(<ExpenseDashboard {...props} />);

    await user.click(screen.getByRole("button", { name: "Add expense" }));

    expect(screen.getByRole("dialog", { name: "Add expense" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save expense" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Linh" })).toBeChecked();
    // M9-F1: the select is named by its label only, not by every option's text.
    expect(screen.getByRole("combobox", { name: "Paid by" })).toHaveAccessibleName("Paid by");
    // UI-02: the split method is a radio group; the category is quick-pick chips.
    const split = screen.getByRole("radiogroup", { name: "Split method" });
    expect(within(split).getByRole("radio", { name: "Split equally" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.click(within(split).getByRole("radio", { name: "By percentage" }));
    expect(within(split).getByRole("radio", { name: "By percentage" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const category = screen.getByRole("group", { name: /Category/ });
    await user.click(within(category).getByRole("button", { name: "Food" }));
    expect(within(category).getByRole("button", { name: "Food" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(within(category).getByRole("button", { name: "Other" }));
    expect(screen.getByRole("textbox", { name: "Other category" })).toHaveValue("");
  });

  it("fills description, amount, date and category from a scanned receipt", async () => {
    const user = userEvent.setup();
    preparePhoto.mockResolvedValue({
      blob: new Blob(["x"], { type: "image/webp" }),
      contentType: "image/webp",
      width: 1,
      height: 1,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            amount: "85000",
            receiptCurrency: "VND",
            currencyMatches: true,
            description: "Cộng Cà Phê",
            date: "2026-12-12",
            category: "Food",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );
    render(<ExpenseDashboard {...props} />);
    await user.click(screen.getByRole("button", { name: "Add expense" }));
    const dialog = screen.getByRole("dialog", { name: "Add expense" });
    const time = (within(dialog).getByLabelText("Date and time") as HTMLInputElement).value.slice(
      10,
    );
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(["raw"], "receipt.jpg", { type: "image/jpeg" }));

    await waitFor(() =>
      expect(within(dialog).getByRole("textbox", { name: "Expense" })).toHaveValue("Cộng Cà Phê"),
    );
    expect(within(dialog).getByRole("textbox", { name: /Amount/ })).toHaveValue("85000");
    expect(within(dialog).getByLabelText("Date and time")).toHaveValue(`2026-12-12${time}`);
    const category = within(dialog).getByRole("group", { name: /Category/ });
    expect(within(category).getByRole("button", { name: "Food" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("exports the expenses as a CSV file named after the trip", async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:csv");
    // jsdom has no object URLs. They stay defined: the link revokes its URL a second later.
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(
      <ExpenseDashboard
        {...props}
        tripName="Đà Lạt cuối tuần"
        initialExpenses={[
          {
            id: "e1",
            tripId: "trip-1",
            paidBy: "user-1",
            createdBy: "user-1",
            amount: "120000",
            description: "=Bánh căn",
            category: "Food",
            splitType: "EQUAL",
            original: null,
            expenseDate: "2026-12-12T02:00:00.000Z",
            createdAt: "2026-12-12T02:00:00.000Z",
            splits: [{ userId: "user-1", amount: "120000", percentage: null }],
          },
        ]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(click).toHaveBeenCalledTimes(1);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe("da-lat-cuoi-tuan.csv");
    const text = await createObjectURL.mock.calls[0][0].text();
    const [header, row] = text.replace("\uFEFF", "").split("\r\n");
    expect(header).toBe(
      "Date,Description,Category,Paid by,Amount,Currency,Split,Original amount,Original currency,Exchange rate,Share: Linh",
    );
    expect(row).toMatch(
      /^2026-12-1\d \d\d:\d\d,'=Bánh căn,Food,Linh,120000,VND,Split equally,,,,120000$/,
    );
    click.mockRestore();
  });

  it("offers no export without expenses", () => {
    render(<ExpenseDashboard {...props} />);
    expect(screen.queryByRole("button", { name: "Export CSV" })).toBeNull();
  });

  it("shows a real empty state and category control", () => {
    render(<ExpenseDashboard {...props} />);
    expect(screen.getByText("No expenses yet")).toBeVisible();
    const filters = screen.getByRole("group", { name: "Filter by category" });
    expect(within(filters).getByRole("button", { name: /^All/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("All settled")).toBeVisible();
    expect(screen.getByText("0 expenses recorded")).toBeVisible();
    expect(screen.getByText("1 person")).toBeVisible();
  });

  it("puts Add expense inside the Group total cell (plan 38 I-D11)", () => {
    render(<ExpenseDashboard {...props} />);
    const cell = screen.getByText("Group total").parentElement!;
    expect(within(cell).getByRole("button", { name: "Add expense" })).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Add expense" })).toHaveLength(1);
  });

  it("opens the same dialog from the empty state and returns focus to Add expense after saving", async () => {
    const user = userEvent.setup();
    const saved: ExpenseDto = {
      id: "expense-1",
      tripId: "trip-1",
      paidBy: "user-1",
      createdBy: "user-1",
      amount: "101",
      description: "Dinner",
      category: null,
      splitType: "EQUAL",
      original: null,
      expenseDate: "2026-11-12T12:00:00.000Z",
      createdAt: "2026-11-12T12:00:00.000Z",
      splits: [{ userId: "user-1", amount: "101", percentage: null }],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_input, init) => {
        if (init?.method === "POST") return Response.json(saved, { status: 201 });
        return new Promise<Response>(() => {});
      }),
    );
    render(<ExpenseDashboard {...props} />);

    await user.click(screen.getByRole("button", { name: "Add the first expense" }));
    const dialog = screen.getByRole("dialog", { name: "Add expense" });
    await user.type(within(dialog).getByRole("textbox", { name: /^Expense$/ }), "Dinner");
    await user.type(within(dialog).getByLabelText("Amount (₫)"), "101");
    await user.click(within(dialog).getByRole("button", { name: "Save expense" }));

    expect(await screen.findByText("Dinner", { exact: true })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add the first expense" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Add expense" })).toHaveFocus());
  });

  it("reaches Add expense first by keyboard and opens the dialog with Enter", async () => {
    const user = userEvent.setup();
    render(<ExpenseDashboard {...props} />);
    await user.keyboard("{Tab}");
    expect(screen.getByRole("button", { name: "Add expense" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Add expense" })).toBeVisible();
  });

  it("shows real Vietnamese balances, suggested transfers and split details without expense edit actions", async () => {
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
        original: null,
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

  it("refreshes balances, transfers and the Paid list in place after a tick", async () => {
    const user = userEvent.setup();
    const before: SettlementDto = {
      currency: "VND",
      balances: [
        { userId: "user-1", balance: "-50" },
        { userId: "user-2", balance: "50" },
      ],
      transfers: [{ fromUserId: "user-1", toUserId: "user-2", amount: "50" }],
      payments: [],
      reduction: { directCount: 1, simplifiedCount: 1 },
    };
    const payment = {
      id: "payment-1",
      fromUserId: "user-1",
      toUserId: "user-2",
      amount: "50",
      original: null,
      createdBy: "user-1",
      createdAt: "2027-03-24T12:00:00.000Z",
    };
    const after: SettlementDto = {
      ...before,
      balances: [
        { userId: "user-1", balance: "0" },
        { userId: "user-2", balance: "0" },
      ],
      transfers: [],
      payments: [payment],
    };
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (init?.method === "POST") return Response.json(payment, { status: 201 });
      if (url.endsWith("/expenses")) return Response.json([]);
      if (url.endsWith("/settlement")) return Response.json(after);
      return new Response(null, { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <ExpenseDashboard
        {...props}
        members={[...props.members, { userId: "user-2", name: "Mai" }]}
        names={{ "user-1": "Linh", "user-2": "Mai" }}
        initialSettlement={before}
      />,
    );
    expect(screen.getByText("You owe")).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: /^Mark Linh pays Mai 50\s₫ as paid$/ }));

    expect(await screen.findByText("All paid up")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/settlement", {
      cache: "no-store",
    });
    const balances = screen.getByRole("region", { name: "Group balances" });
    await waitFor(() => expect(within(balances).getAllByText("Settled")).toHaveLength(2));
    expect(screen.getByRole("region", { name: "Paid" })).toHaveTextContent(/Linh paid Mai/);
    expect(screen.getByText("You are owed")).toBeVisible();
    expect(screen.getByText("Everything is settled")).toBeVisible();
  });

  it("shows a saved expense at once, before the refresh returns", async () => {
    const user = userEvent.setup();
    const saved: ExpenseDto = {
      id: "expense-1",
      tripId: "trip-1",
      paidBy: "user-1",
      createdBy: "user-1",
      amount: "101",
      description: "Dinner",
      category: null,
      splitType: "EQUAL",
      original: null,
      expenseDate: "2026-11-12T12:00:00.000Z",
      createdAt: "2026-11-12T12:00:00.000Z",
      splits: [{ userId: "user-1", amount: "101", percentage: null }],
    };
    // The refresh never answers, as when a cold dev server is still compiling the route.
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      if (init?.method === "POST") return Response.json(saved, { status: 201 });
      return new Promise<Response>(() => {});
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<ExpenseDashboard {...props} />);

    await user.click(screen.getByRole("button", { name: "Add expense" }));
    const dialog = screen.getByRole("dialog", { name: "Add expense" });
    await user.type(within(dialog).getByRole("textbox", { name: /^Expense$/ }), "Dinner");
    await user.type(within(dialog).getByLabelText("Amount (₫)"), "101");
    await user.click(within(dialog).getByRole("button", { name: "Save expense" }));

    expect(await screen.findByText("Dinner", { exact: true })).toBeVisible();
    expect(screen.getByText("Updating expenses…")).toBeVisible();
  });

  describe("who may edit an expense (plan 37 H-D4)", () => {
    const members = [
      { userId: "user-1", name: "Linh" },
      { userId: "user-2", name: "Mai" },
    ];

    it.each([
      ["the creator", "user-1", false, true],
      ["the owner, for a current member's expense", "user-2", true, false],
      ["the owner, once the creator has left", "user-3", true, true],
      ["a member, once the creator has left", "user-3", false, false],
      ["a member, for another member's expense", "user-2", false, false],
    ] as const)("%s", (_label, createdBy, isOwner, expected) => {
      expect(canEditExpense(createdBy, "user-1", isOwner, members)).toBe(expected);
    });

    const orphan: ExpenseDto = {
      id: "expense-9",
      tripId: "trip-1",
      paidBy: "user-3",
      createdBy: "user-3",
      amount: "300000",
      description: "Taxi",
      category: null,
      splitType: "EQUAL",
      original: null,
      expenseDate: "2026-11-12T12:00:00.000Z",
      createdAt: "2026-11-12T12:00:00.000Z",
      splits: [
        { userId: "user-1", amount: "150000", percentage: null },
        { userId: "user-3", amount: "150000", percentage: null },
      ],
    };
    const ownedByMai: ExpenseDto = {
      ...orphan,
      id: "expense-8",
      paidBy: "user-2",
      createdBy: "user-2",
      description: "Ferry",
    };
    const orphanProps = {
      ...props,
      members,
      names: { "user-1": "Linh", "user-2": "Mai", "user-3": "Bao (left)" },
      initialExpenses: [orphan, ownedByMai],
    };

    it("gives the owner the menu for an orphaned expense only, and deletes it", async () => {
      const user = userEvent.setup();
      const fetchMock = vi.fn<typeof fetch>(async (_input, init) =>
        init?.method === "DELETE"
          ? new Response(null, { status: 204 })
          : new Promise<Response>(() => {}),
      );
      vi.stubGlobal("fetch", fetchMock);
      render(<ExpenseDashboard {...orphanProps} isOwner />);

      expect(screen.queryByRole("button", { name: /Edit expense Ferry/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Edit expense Taxi/ }));
      await user.click(screen.getByRole("button", { name: "Delete expense" }));
      expect(fetchMock).not.toHaveBeenCalled();
      const confirm = screen.getByRole("button", { name: "Yes, delete it" });
      expect(confirm).toHaveAccessibleDescription(
        "Delete this expense? Everyone's balances will change.",
      );
      // Closing the form forgets the first press.
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await user.click(screen.getByRole("button", { name: /Edit expense Taxi/ }));
      await user.click(screen.getByRole("button", { name: "Delete expense" }));
      await user.click(screen.getByRole("button", { name: "Yes, delete it" }));

      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip-1/expenses/expense-9", {
          method: "DELETE",
        }),
      );
    });

    describe("former members in the edit form (V1 M1)", () => {
      const sentBody = (fetchMock: ReturnType<typeof vi.fn<typeof fetch>>) => {
        const call = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
        return JSON.parse(String(call?.[1]?.body)) as {
          paidBy: string;
          description: string;
          splits: Array<{ userId: string; amount?: string; percentage?: number }>;
        };
      };
      const stub = () => {
        const fetchMock = vi.fn<typeof fetch>(async (_input, init) =>
          init?.method === "PATCH"
            ? Response.json(orphan, { status: 200 })
            : new Promise<Response>(() => {}),
        );
        vi.stubGlobal("fetch", fetchMock);
        return fetchMock;
      };
      const openTaxi = async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole("button", { name: /Edit expense Taxi/ }));
        return screen.getByRole("dialog", { name: "Edit expense" });
      };

      it("lists the former participant checked and the former payer selected; an unchanged save keeps the split", async () => {
        const user = userEvent.setup();
        const fetchMock = stub();
        render(<ExpenseDashboard {...orphanProps} isOwner />);
        const dialog = await openTaxi(user);
        expect(within(dialog).getByRole("checkbox", { name: /Bao \(left\)/ })).toBeChecked();
        expect(within(dialog).getByRole("combobox", { name: "Paid by" })).toHaveValue("user-3");
        expect(within(dialog).getAllByText(/Bao \(left\)/)).toHaveLength(3);
        await user.type(within(dialog).getByRole("textbox", { name: /^Expense$/ }), "!");
        await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const body = sentBody(fetchMock);
        expect(body.paidBy).toBe("user-3");
        expect(body.description).toBe("Taxi!");
        expect(body.splits).toEqual([{ userId: "user-1" }, { userId: "user-3" }]);
      });

      it.each([
        ["PERCENTAGE", { percentage: 50 }],
        ["CUSTOM", { amount: "150000" }],
      ] as const)("keeps the former member's %s value", async (splitType, extra) => {
        const user = userEvent.setup();
        const fetchMock = stub();
        const custom: ExpenseDto = {
          ...orphan,
          splitType,
          splits: [
            {
              userId: "user-1",
              amount: "150000",
              percentage: splitType === "PERCENTAGE" ? 50 : null,
            },
            {
              userId: "user-3",
              amount: "150000",
              percentage: splitType === "PERCENTAGE" ? 50 : null,
            },
          ],
        };
        render(<ExpenseDashboard {...orphanProps} initialExpenses={[custom]} isOwner />);
        const dialog = await openTaxi(user);
        const label = splitType === "PERCENTAGE" ? "Percentage" : "Amount";
        expect(within(dialog).getByLabelText(`${label} for Bao (left)`)).toHaveValue(
          String(Object.values(extra)[0]),
        );
        await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(sentBody(fetchMock).splits).toContainEqual({ userId: "user-3", ...extra });
      });

      it("removes the former member when unchecked, and allows re-checking", async () => {
        const user = userEvent.setup();
        const fetchMock = stub();
        render(<ExpenseDashboard {...orphanProps} isOwner />);
        const dialog = await openTaxi(user);
        const box = within(dialog).getByRole("checkbox", { name: /Bao \(left\)/ });
        await user.click(box);
        expect(box).not.toBeChecked();
        await user.click(box);
        expect(box).toBeChecked();
        await user.click(box);
        await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(sentBody(fetchMock).splits).toEqual([{ userId: "user-1" }]);
      });

      it("does not offer the former member in a new expense or an unrelated edit", async () => {
        const user = userEvent.setup();
        render(
          <ExpenseDashboard
            {...orphanProps}
            initialExpenses={[
              orphan,
              {
                ...ownedByMai,
                createdBy: "user-1",
                splits: [
                  { userId: "user-1", amount: "150000", percentage: null },
                  { userId: "user-2", amount: "150000", percentage: null },
                ],
              },
            ]}
            isOwner
          />,
        );
        await user.click(screen.getByRole("button", { name: "Add expense" }));
        let dialog = screen.getByRole("dialog", { name: "Add expense" });
        expect(within(dialog).queryByRole("checkbox", { name: /Bao/ })).not.toBeInTheDocument();
        expect(within(dialog).queryByRole("option", { name: /Bao/ })).not.toBeInTheDocument();
        await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
        await user.click(screen.getByRole("button", { name: /Edit expense Ferry/ }));
        dialog = screen.getByRole("dialog", { name: "Edit expense" });
        expect(within(dialog).queryByRole("checkbox", { name: /Bao/ })).not.toBeInTheDocument();
        expect(within(dialog).queryByRole("option", { name: /Bao/ })).not.toBeInTheDocument();
      });
    });

    it("gives a member no menu for an orphaned expense", () => {
      render(<ExpenseDashboard {...orphanProps} />);
      expect(screen.getByText("Taxi")).toBeVisible();
      expect(screen.queryByRole("button", { name: /Edit expense/ })).not.toBeInTheDocument();
    });
  });
});
