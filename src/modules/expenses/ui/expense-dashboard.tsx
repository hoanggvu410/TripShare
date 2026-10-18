"use client";

import * as React from "react";
import { ArrowRight, ArrowRightLeft, Plus, ReceiptText, Scale } from "lucide-react";

import { expenseCategoryIcon } from "@/modules/expenses/ui/category-icon";
import { ExpenseItem } from "@/modules/expenses/ui/expense-item";
import { SummaryCard } from "@/modules/trips/ui/summary-card";
import { Avatar } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import type { ExpenseDto, SettlementDto } from "@/modules/expenses/domain/dto";
import { LocalTime } from "@/shared/format/local-time";
import { plural } from "@/shared/format/plural";
import { currencyLabel, formatAmount, formatMoney } from "@/shared/money/format-money";
import { cn } from "@/shared/utils";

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
  return body?.error?.message ?? `Could not complete the request (${response.status}).`;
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
      setPageError(cause instanceof Error ? cause.message : "Could not update expenses.");
    } finally {
      setRefreshing(false);
    }
  };
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (draft.participants.length === 0) {
      setError("Select at least one person to share this expense.");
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
      setError(cause instanceof Error ? cause.message : "Could not save the expense.");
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
      setError(cause instanceof Error ? cause.message : "Could not delete the expense.");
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
  const myShare = addCanonicalAmounts(
    expenses.flatMap((expense) =>
      expense.splits.filter((split) => split.userId === currentUserId).map((split) => split.amount),
    ),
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
    <section className={cn("mt-7", className)} aria-labelledby="expenses-heading" {...props}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            TRIP EXPENSES
          </p>
          <h2
            id="expenses-heading"
            className="mt-2 font-display text-3xl font-semibold leading-[1.2] sm:text-4xl"
          >
            Shared expenses
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Track each expense and see who owes whom.
          </p>
        </div>
        <Button size="lg" className="w-full sm:w-auto" onClick={openAdd}>
          <Plus aria-hidden="true" /> Add expense
        </Button>
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-3">
        <SummaryCard
          label="Group total"
          icon={ReceiptText}
          tone="primary"
          value={formatMoney(total, currency)}
          helper={`${plural(expenses.length, "expense")} recorded`}
        />
        <SummaryCard
          label="Your share"
          icon={Scale}
          tone="neutral"
          value={formatMoney(myShare, currency)}
          helper="Your total share across all expenses"
        />
        <SummaryCard
          label={myBalance.startsWith("-") ? "You owe" : "You are owed"}
          icon={ArrowRightLeft}
          tone={myBalance.startsWith("-") ? "coral" : "primary"}
          value={formatMoney(myBalance.startsWith("-") ? myBalance.slice(1) : myBalance, currency)}
          helper={
            myBalance === "0" || myBalance === "0.00"
              ? "Everything is settled"
              : "Based on current balances"
          }
        />
      </div>

      {pageError ? (
        <p
          role="alert"
          className="mt-5 rounded-control border border-coral bg-coral-soft p-3 text-sm"
        >
          {pageError}{" "}
          <Button variant="ghost" size="sm" onClick={refresh}>
            Try again
          </Button>
        </p>
      ) : null}
      {refreshing ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          Updating expenses…
        </p>
      ) : null}

      <div className="mt-8 grid gap-7 xl:grid-cols-[minmax(0,7fr)_minmax(20rem,5fr)]">
        <aside
          className="grid content-start gap-5 xl:col-start-2 xl:row-start-1"
          aria-label="Balances and suggested transfers"
        >
          <Card padding="none" className="overflow-hidden">
            <section aria-labelledby="suggested-transfers-heading">
              <div className="p-5 pb-3">
                <div className="flex items-center justify-between">
                  <h3 id="suggested-transfers-heading" className="text-2xl font-semibold">
                    Suggested transfers
                  </h3>
                  <Badge variant="yellow">{settlement.transfers.length}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Suggested transfers are calculated from current group balances.
                </p>
              </div>
              <ul className="divide-y divide-border px-3 pb-3">
                {settlement.transfers.map((transfer, index) => (
                  <li
                    key={`${transfer.fromUserId}-${transfer.toUserId}-${index}`}
                    className="my-2 flex items-center gap-3 rounded-card border border-border bg-surface-muted/55 p-3"
                  >
                    <Avatar
                      name={names[transfer.fromUserId] ?? "Former member"}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 text-sm font-semibold">
                      {names[transfer.fromUserId] ?? "Former member"}{" "}
                      <ArrowRight
                        className="inline size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="sr-only">pays</span>{" "}
                      {names[transfer.toUserId] ?? "Former member"}
                    </div>
                    <p className="text-sm font-bold tabular-nums">
                      {formatMoney(transfer.amount, currency)}
                    </p>
                  </li>
                ))}
                {settlement.transfers.length === 0 ? (
                  <li className="p-3 text-sm text-muted-foreground">
                    No transfers are needed right now.
                  </li>
                ) : null}
              </ul>
              {settlement.transfers.length > 0 ? (
                <p className="border-t border-border px-5 py-3 text-xs leading-5 text-muted-foreground">
                  These are suggestions, not confirmation that money was sent or received.
                </p>
              ) : null}
            </section>
          </Card>
          <Card padding="none" className="overflow-hidden">
            <section aria-labelledby="group-balances-heading">
              <div className="flex items-center justify-between p-5 pb-3">
                <h3 id="group-balances-heading" className="text-2xl font-semibold">
                  Group balances
                </h3>
                <span className="text-sm text-muted-foreground">
                  {plural(settlement.balances.length, "person", "people")}
                </span>
              </div>
              <ul className="divide-y divide-border">
                {settlement.balances.map(({ userId, balance }) => (
                  <li
                    key={userId}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted/65"
                  >
                    <Avatar name={names[userId] ?? "Former member"} aria-hidden="true" />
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
                            ? "text-foreground"
                            : balance === "0" || balance === "0.00"
                              ? "text-muted-foreground"
                              : "text-primary",
                        )}
                      >
                        {formatMoney(balance, currency)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {balance.startsWith("-")
                          ? "Owes"
                          : balance === "0" || balance === "0.00"
                            ? "Settled"
                            : "Is owed"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </Card>
          <Card>
            <section aria-labelledby="spending-category-heading">
              <h3 id="spending-category-heading" className="text-xl font-semibold">
                Spending by category
              </h3>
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
                  <ul className="mt-4 grid gap-2 text-sm text-muted-foreground tabular-nums sm:grid-cols-2">
                    {categoryTotals.map(({ category, amount }) => (
                      <li key={category}>
                        {category}: {formatMoney(amount, currency)}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  No expenses have been categorized yet.
                </p>
              )}
            </section>
          </Card>
        </aside>
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-2xl font-semibold">Expenses</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Every expense shows who paid and how it was split.
              </p>
            </div>
            <label
              htmlFor="expense-category-filter"
              className="flex items-center gap-2 text-sm font-medium"
            >
              Category
              <select
                id="expense-category-filter"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className="min-h-11 max-w-48 rounded-control border border-border bg-surface px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="all">All ({expenses.length})</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {visible.length ? (
            <Card padding="none" className="overflow-hidden">
              {visible.map((expense) => (
                <ExpenseItem
                  key={expense.id}
                  title={expense.description}
                  category={expense.category ?? undefined}
                  icon={expenseCategoryIcon(expense.category)}
                  date={<LocalTime value={expense.expenseDate} />}
                  paidBy={names[expense.paidBy] ?? "Former member"}
                  amount={formatAmount(expense.amount)}
                  currency={currencyLabel(currency)}
                  splitSummary={`${expense.splitType === "EQUAL" ? "Split equally" : expense.splitType === "PERCENTAGE" ? "By percentage" : "By amount"} · ${plural(expense.splits.length, "person", "people")}`}
                  splitDetails={
                    <ul className="mt-2 grid gap-1.5">
                      {expense.splits.map((split) => (
                        <li key={split.userId} className="flex justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate">
                            {names[split.userId] ?? "Former member"}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums">
                            {formatMoney(split.amount, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  }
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
                {expenses.length ? "No expenses in this category" : "No expenses yet"}
              </h3>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                {expenses.length
                  ? "Choose another category to view expenses."
                  : "Add the first expense so everyone can track spending."}
              </p>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit expense" : "Add expense"}</DialogTitle>
            <DialogDescription>
              Record the expense and choose how to split it among the group.
            </DialogDescription>
          </DialogHeader>
          <form id="expense-form" onSubmit={save} className="grid gap-4">
            <label className="grid gap-1 text-sm font-semibold">
              Expense
              <Input
                required
                maxLength={2000}
                placeholder="For example: Two nights at a homestay"
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-semibold">
                Amount ({currencyLabel(currency)})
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
                Split method
                <select
                  className="min-h-10 rounded-control border border-border bg-surface px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={draft.splitType}
                  onChange={(event) =>
                    setDraft({ ...draft, splitType: event.target.value as SplitMode })
                  }
                >
                  <option value="EQUAL">Split equally</option>
                  <option value="PERCENTAGE">By percentage</option>
                  <option value="CUSTOM">By amount</option>
                </select>
              </label>
            </div>
            <fieldset className="grid gap-2 rounded-card border border-border p-3">
              <legend className="px-1 text-sm font-semibold">People sharing this expense</legend>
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
                        className="size-5 accent-primary"
                      />
                      {member.name}
                    </label>
                    {selected && draft.splitType !== "EQUAL" ? (
                      <Input
                        aria-label={`${draft.splitType === "PERCENTAGE" ? "Percentage" : "Amount"} for ${member.name}`}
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
              <p role="alert" className="text-sm text-foreground">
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
