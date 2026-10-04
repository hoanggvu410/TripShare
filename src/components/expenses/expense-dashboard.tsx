"use client";

import * as React from "react";
import { ArrowRight, ArrowRightLeft, Plus, ReceiptText, Scale } from "lucide-react";

import { ExpenseItem } from "@/components/expenses/expense-item";
import { SummaryCard } from "@/components/trips/summary-card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ExpenseDto, SettlementDto } from "@/domain/expense/dto";
import { cn } from "@/lib/utils";

export interface ExpenseMemberOption {
  userId: string;
  name: string;
}

export interface ExpenseDashboardProps extends React.HTMLAttributes<HTMLElement> {
  tripId: string;
  currentUserId: string;
  currency: string;
  members: ExpenseMemberOption[];
  names: Record<string, string>;
  initialExpenses: ExpenseDto[];
  initialSettlement: SettlementDto;
}

type SplitMode = ExpenseDto["splitType"];
interface Draft {
  paidBy: string;
  amount: string;
  description: string;
  category: string;
  splitType: SplitMode;
  expenseDate: string;
  participants: string[];
  values: Record<string, string>;
}

function localDateTime(value: Date): string {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function freshDraft(members: ExpenseMemberOption[], currentUserId: string): Draft {
  return {
    paidBy: members.some((member) => member.userId === currentUserId)
      ? currentUserId
      : (members[0]?.userId ?? ""),
    amount: "",
    description: "",
    category: "",
    splitType: "EQUAL",
    expenseDate: localDateTime(new Date()),
    participants: members.map((member) => member.userId),
    values: {},
  };
}

function editDraft(expense: ExpenseDto, members: ExpenseMemberOption[]): Draft {
  const currentIds = new Set(members.map((member) => member.userId));
  return {
    paidBy: expense.paidBy,
    amount: expense.amount,
    description: expense.description,
    category: expense.category ?? "",
    splitType: expense.splitType,
    expenseDate: localDateTime(new Date(expense.expenseDate)),
    participants: expense.splits.map((split) => split.userId).filter((id) => currentIds.has(id)),
    values: Object.fromEntries(
      expense.splits.map((split) => [
        split.userId,
        expense.splitType === "PERCENTAGE"
          ? String(split.percentage ?? "")
          : expense.splitType === "CUSTOM"
            ? split.amount
            : "",
      ]),
    ),
  };
}

function formatAmount(amount: string): string {
  const negative = amount.startsWith("-");
  const [whole, fraction] = (negative ? amount.slice(1) : amount).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
}

function canonicalToMinor(amount: string, currency: string): bigint {
  const precision = currency === "VND" || currency === "JPY" ? 0 : 2;
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole) * 10n ** BigInt(precision) + BigInt(fraction.padEnd(precision, "0") || "0");
}

function addCanonicalAmounts(amounts: string[], currency: string): string {
  const precision = currency === "VND" || currency === "JPY" ? 0 : 2;
  const total = amounts.reduce((sum, amount) => sum + canonicalToMinor(amount, currency), 0n);
  const digits = total.toString().padStart(precision + 1, "0");
  return precision === 0 ? digits : `${digits.slice(0, -precision)}.${digits.slice(-precision)}`;
}

async function readApiError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? `Request failed (${response.status}).`;
}

export function ExpenseDashboard({
  tripId,
  currentUserId,
  currency,
  members,
  names,
  initialExpenses,
  initialSettlement,
  className,
  ...props
}: ExpenseDashboardProps) {
  const [expenses, setExpenses] = React.useState(initialExpenses);
  const [settlement, setSettlement] = React.useState(initialSettlement);
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ExpenseDto | null>(null);
  const [draft, setDraft] = React.useState(() => freshDraft(members, currentUserId));
  const [busy, setBusy] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pageError, setPageError] = React.useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const base = `/api/v1/trips/${encodeURIComponent(tripId)}`;

  const openAdd = () => {
    setEditing(null);
    setDraft(freshDraft(members, currentUserId));
    setError(null);
    setOpen(true);
  };
  const openEdit = (expense: ExpenseDto) => {
    if (expense.createdBy !== currentUserId) return;
    setEditing(expense);
    setDraft(editDraft(expense, members));
    setError(null);
    setOpen(true);
  };
  const refresh = async () => {
    setRefreshing(true);
    try {
      const [expenseResponse, settlementResponse] = await Promise.all([
        fetch(`${base}/expenses`, { cache: "no-store" }),
        fetch(`${base}/settlement`, { cache: "no-store" }),
      ]);
      if (!expenseResponse.ok) throw new Error(await readApiError(expenseResponse));
      if (!settlementResponse.ok) throw new Error(await readApiError(settlementResponse));
      setExpenses((await expenseResponse.json()) as ExpenseDto[]);
      setSettlement((await settlementResponse.json()) as SettlementDto);
      setPageError(null);
    } catch (cause) {
      setPageError(cause instanceof Error ? cause.message : "Could not refresh expenses.");
    } finally {
      setRefreshing(false);
    }
  };
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (draft.participants.length === 0) {
      setError("Choose at least one participant.");
      return;
    }
    setBusy(true);
    try {
      const splits = draft.participants.map((userId) =>
        draft.splitType === "PERCENTAGE"
          ? { userId, percentage: Number(draft.values[userId] ?? "") }
          : draft.splitType === "CUSTOM"
            ? { userId, amount: draft.values[userId] ?? "" }
            : { userId },
      );
      const response = await fetch(
        editing ? `${base}/expenses/${encodeURIComponent(editing.id)}` : `${base}/expenses`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            paidBy: draft.paidBy,
            amount: draft.amount,
            description: draft.description,
            category: draft.category || null,
            splitType: draft.splitType,
            expenseDate: new Date(draft.expenseDate).toISOString(),
            splits,
          }),
        },
      );
      if (!response.ok) throw new Error(await readApiError(response));
      setOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save expense.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!editing || editing.createdBy !== currentUserId) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${base}/expenses/${encodeURIComponent(editing.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error(await readApiError(response));
      setOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete expense.");
    } finally {
      setBusy(false);
    }
  };
  const categories = [
    ...new Set(
      expenses.map((expense) => expense.category).filter((item): item is string => Boolean(item)),
    ),
  ].sort();
  const visible =
    categoryFilter === "all"
      ? expenses
      : expenses.filter((expense) => expense.category === categoryFilter);
  const myBalance =
    settlement.balances.find((balance) => balance.userId === currentUserId)?.balance ?? "0";
  const total = addCanonicalAmounts(
    expenses.map((expense) => expense.amount),
    currency,
  );
  const totalMinor = canonicalToMinor(total, currency);
  const categoryTotals = categories.map((category) => {
    const amount = addCanonicalAmounts(
      expenses.filter((expense) => expense.category === category).map((expense) => expense.amount),
      currency,
    );
    const minor = canonicalToMinor(amount, currency);
    return {
      category,
      amount,
      percent: totalMinor === 0n ? 0 : Number((minor * 10_000n) / totalMinor) / 100,
    };
  });

  return (
    <section className={cn("mt-7", className)} aria-label="Expense dashboard" {...props}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
        <SummaryCard
          label="Total spent"
          icon={ReceiptText}
          tone="primary"
          value={`${formatAmount(total)} ${currency}`}
          helper={`Across ${expenses.length} shared expenses`}
        />
        <SummaryCard
          label="Your balance"
          icon={Scale}
          tone="primary"
          value={`${formatAmount(myBalance)} ${currency}`}
          helper={myBalance.startsWith("-") ? "You owe overall" : "Your net balance"}
        />
        <SummaryCard
          label="Suggested transfers"
          icon={ArrowRightLeft}
          tone="yellow"
          value={settlement.transfers.length}
          helper="Calculated live from current balances"
        />
        <Button size="lg" className="w-full self-center xl:w-auto" onClick={openAdd}>
          <Plus aria-hidden="true" /> Add Expense
        </Button>
      </div>

      {pageError ? (
        <p
          role="alert"
          className="mt-5 rounded-control border border-coral bg-coral-soft p-3 text-sm"
        >
          {pageError}{" "}
          <Button variant="ghost" size="sm" onClick={refresh}>
            Retry
          </Button>
        </p>
      ) : null}
      {refreshing ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          Refreshing expenses…
        </p>
      ) : null}

      <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,7fr)_minmax(20rem,5fr)]">
        <div className="min-w-0">
          <Card padding="sm" className="flex flex-wrap items-center gap-2">
            <label htmlFor="expense-category-filter" className="text-sm font-semibold">
              Category
            </label>
            <select
              id="expense-category-filter"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              className="min-h-9 rounded-control border border-border bg-surface px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="all">All expenses ({expenses.length})</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            <Badge variant="outline" className="ml-auto">
              All members
            </Badge>
          </Card>
          <div className="mb-4 mt-5 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight">Expenses</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Shared costs recorded for this trip.
              </p>
            </div>
            <Badge variant="neutral">{visible.length} shown</Badge>
          </div>
          {visible.length ? (
            <Card padding="none" className="overflow-hidden">
              {visible.map((expense) => (
                <ExpenseItem
                  key={expense.id}
                  title={expense.description}
                  category={expense.category ?? undefined}
                  date={new Date(expense.expenseDate).toLocaleDateString("en-US", {
                    timeZone: "UTC",
                  })}
                  paidBy={names[expense.paidBy] ?? "Former member"}
                  amount={formatAmount(expense.amount)}
                  currency={currency}
                  splitSummary={`Split ${expense.splitType.toLowerCase()} · ${expense.splits.length} people`}
                  canEdit={expense.createdBy === currentUserId}
                  onMenu={expense.createdBy === currentUserId ? () => openEdit(expense) : undefined}
                />
              ))}
            </Card>
          ) : (
            <Card
              variant="dashed"
              className="flex min-h-64 flex-col items-center justify-center text-center"
            >
              <ReceiptText className="size-8 text-muted-foreground" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-bold">
                {expenses.length ? "No matching expenses" : "No expenses yet"}
              </h3>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                {expenses.length
                  ? "Choose another category."
                  : "Add the first shared cost for this trip."}
              </p>
            </Card>
          )}
        </div>
        <aside className="grid content-start gap-5" aria-label="Settlement and balance details">
          <Card padding="none" className="overflow-hidden">
            <section aria-labelledby="suggested-transfers-heading">
              <div className="p-5 pb-3">
                <div className="flex items-center justify-between">
                  <h2 id="suggested-transfers-heading" className="text-xl font-bold">
                    Suggested transfers
                  </h2>
                  <Badge variant="yellow">{settlement.transfers.length}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Simplified settlement based on live net balances.
                </p>
              </div>
              <ul className="divide-y divide-border px-3 pb-3">
                {settlement.transfers.map((transfer, index) => (
                  <li
                    key={`${transfer.fromUserId}-${transfer.toUserId}-${index}`}
                    className="my-2 flex items-center gap-3 rounded-card border border-border bg-surface-muted/55 p-3"
                  >
                    <Avatar name={names[transfer.fromUserId] ?? "Former member"} />
                    <div className="min-w-0 flex-1 text-sm font-semibold">
                      {names[transfer.fromUserId] ?? "Former member"}{" "}
                      <ArrowRight
                        className="inline size-4 text-muted-foreground"
                        aria-hidden="true"
                      />{" "}
                      {names[transfer.toUserId] ?? "Former member"}
                    </div>
                    <p className="text-sm font-bold tabular-nums">
                      {formatAmount(transfer.amount)} {currency}
                    </p>
                  </li>
                ))}
                {settlement.transfers.length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">No transfers needed.</li>
                ) : null}
              </ul>
            </section>
          </Card>
          <Card padding="none" className="overflow-hidden">
            <section aria-labelledby="group-balances-heading">
              <div className="flex items-center justify-between p-5 pb-3">
                <h2 id="group-balances-heading" className="text-xl font-bold">
                  Group balances
                </h2>
                <span className="text-sm text-muted-foreground">
                  {settlement.balances.length} people
                </span>
              </div>
              <ul className="divide-y divide-border">
                {settlement.balances.map(({ userId, balance }) => (
                  <li
                    key={userId}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted/65"
                  >
                    <Avatar name={names[userId] ?? "Former member"} />
                    <div className="min-w-0 flex-1 text-sm font-semibold">
                      {names[userId] ?? "Former member"}
                      {userId === currentUserId ? (
                        <Badge variant="primary" className="ml-2">
                          You
                        </Badge>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p
                        className={cn(
                          "text-sm font-bold tabular-nums",
                          balance.startsWith("-")
                            ? "text-coral"
                            : balance === "0" || balance === "0.00"
                              ? "text-muted-foreground"
                              : "text-primary",
                        )}
                      >
                        {formatAmount(balance)} {currency}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {balance.startsWith("-")
                          ? "owes"
                          : balance === "0" || balance === "0.00"
                            ? "settled"
                            : "gets back"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </Card>
          <Card>
            <section aria-labelledby="spending-category-heading">
              <h2 id="spending-category-heading" className="text-lg font-bold">
                Spending by category
              </h2>
              {categoryTotals.length ? (
                <>
                  <div
                    className="mt-5 flex h-3 overflow-hidden rounded-full bg-surface-muted"
                    aria-hidden="true"
                  >
                    {categoryTotals.map(({ category, percent }, index) => (
                      <span
                        key={category}
                        className={
                          ["bg-primary", "bg-coral", "bg-yellow", "bg-muted-foreground"][index % 4]
                        }
                        style={{ width: `${percent}%` }}
                      />
                    ))}
                  </div>
                  <ul className="mt-4 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                    {categoryTotals.map(({ category, amount }) => (
                      <li key={category}>
                        {category}: {formatAmount(amount)} {currency}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">No categorized spending yet.</p>
              )}
            </section>
          </Card>
        </aside>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit expense" : "Add an expense"}</DialogTitle>
            <DialogDescription>
              Record a shared cost and choose exactly how to split it.
            </DialogDescription>
          </DialogHeader>
          <form id="expense-form" onSubmit={save} className="grid gap-4">
            <label className="grid gap-1 text-sm font-semibold">
              Description
              <Input
                required
                maxLength={2000}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-semibold">
                Amount ({currency})
                <Input
                  required
                  inputMode="decimal"
                  value={draft.amount}
                  onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                Date and time
                <Input
                  required
                  type="datetime-local"
                  value={draft.expenseDate}
                  onChange={(event) => setDraft({ ...draft, expenseDate: event.target.value })}
                />
              </label>
            </div>
            <label className="grid gap-1 text-sm font-semibold">
              Category (optional)
              <Input
                value={draft.category}
                maxLength={100}
                onChange={(event) => setDraft({ ...draft, category: event.target.value })}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-semibold">
                Paid by
                <select
                  className="min-h-10 rounded-control border border-border bg-surface px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={draft.paidBy}
                  onChange={(event) => setDraft({ ...draft, paidBy: event.target.value })}
                >
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                Split type
                <select
                  className="min-h-10 rounded-control border border-border bg-surface px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={draft.splitType}
                  onChange={(event) =>
                    setDraft({ ...draft, splitType: event.target.value as SplitMode })
                  }
                >
                  <option value="EQUAL">Equal</option>
                  <option value="PERCENTAGE">Percentage</option>
                  <option value="CUSTOM">Custom amount</option>
                </select>
              </label>
            </div>
            <fieldset className="grid gap-2 rounded-card border border-border p-3">
              <legend className="px-1 text-sm font-semibold">Participants, in split order</legend>
              {members.map((member) => {
                const selected = draft.participants.includes(member.userId);
                return (
                  <div key={member.userId} className="flex items-center gap-2">
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          setDraft({
                            ...draft,
                            participants: selected
                              ? draft.participants.filter((id) => id !== member.userId)
                              : [...draft.participants, member.userId],
                          })
                        }
                        className="accent-primary"
                      />
                      {member.name}
                    </label>
                    {selected && draft.splitType !== "EQUAL" ? (
                      <Input
                        aria-label={`${member.name} ${draft.splitType === "PERCENTAGE" ? "percentage" : "amount"}`}
                        className="w-28"
                        required
                        inputMode="decimal"
                        placeholder={draft.splitType === "PERCENTAGE" ? "%" : currency}
                        value={draft.values[member.userId] ?? ""}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            values: { ...draft.values, [member.userId]: event.target.value },
                          })
                        }
                      />
                    ) : null}
                  </div>
                );
              })}
            </fieldset>
            {error ? (
              <p role="alert" className="text-sm text-coral">
                {error}
              </p>
            ) : null}
          </form>
          <DialogFooter>
            {editing ? (
              <Button variant="destructive" type="button" onClick={remove} disabled={busy}>
                Delete expense
              </Button>
            ) : null}
            <Button
              variant="secondary"
              type="button"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="submit" form="expense-form" disabled={busy}>
              {busy ? "Saving…" : editing ? "Save changes" : "Save expense"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
