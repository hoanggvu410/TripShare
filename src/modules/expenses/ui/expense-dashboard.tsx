"use client";

import * as React from "react";
import { Plus, ReceiptText } from "lucide-react";

import { expenseCategoryIcon } from "@/modules/expenses/ui/category-icon";
import { ExpenseItem } from "@/modules/expenses/ui/expense-item";
import { SettleUp } from "@/modules/expenses/ui/settle-up";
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
import {
  currencyFractionDigits,
  currencyLabel,
  formatAmount,
  formatMoney,
} from "@/shared/money/format-money";
import { cn } from "@/shared/utils";

// Category bar colors are theme tokens (UI-02).
const categoryTones = ["bg-primary-fill", "bg-crab", "bg-yellow", "bg-muted-foreground"];

// Quick picks for the free-text category (UI-02); "Other" opens the text field.
const CATEGORY_PRESETS = ["Food", "Stay", "Transport", "Activities", "Shopping"];
const SPLIT_MODES: Array<[ExpenseDto["splitType"], string]> = [
  ["EQUAL", "Split equally"],
  ["PERCENTAGE", "By percentage"],
  ["CUSTOM", "By amount"],
];
const chipClass =
  "min-h-10 rounded-full px-4 text-[0.9375rem] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const chipOn = "bg-foreground text-background";
const chipOff = "bg-surface-muted text-foreground hover:bg-surface-raised";

export interface ExpenseMemberOption {
  userId: string;
  name: string;
}

export interface ExpenseDashboardProps extends React.HTMLAttributes<HTMLElement> {
  tripId: string;
  currentUserId: string;
  /** Plan 37 H-D4: the OWNER may edit or delete an Expense whose creator has left. */
  isOwner: boolean;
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

/** Same order as the expenses API: expenseDate, then createdAt, then id, newest first. */
function sortExpenses(list: ExpenseDto[]): ExpenseDto[] {
  const key = (expense: ExpenseDto) =>
    [Date.parse(expense.expenseDate), Date.parse(expense.createdAt)] as const;
  return [...list].sort((a, b) => {
    const [aDate, aCreated] = key(a);
    const [bDate, bCreated] = key(b);
    if (aDate !== bDate) return bDate - aDate;
    if (aCreated !== bCreated) return bCreated - aCreated;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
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

/**
 * Plan 37 H-D5 / V1 M1: people an Expense references (payer or split) who are no longer members.
 * They exist for that edit only; `names` already carries "{name} (left)" or "Former member".
 */
function formerMembersOf(
  expense: ExpenseDto | null,
  members: ExpenseMemberOption[],
  names: Record<string, string>,
): ExpenseMemberOption[] {
  if (!expense) return [];
  const currentIds = new Set(members.map((member) => member.userId));
  const ids = [expense.paidBy, ...expense.splits.map((split) => split.userId)];
  return [...new Set(ids)]
    .filter((id) => !currentIds.has(id))
    .map((userId) => ({ userId, name: names[userId] ?? "Former member" }));
}

function editDraft(expense: ExpenseDto): Draft {
  return {
    paidBy: expense.paidBy,
    amount: expense.amount,
    description: expense.description,
    category: expense.category ?? "",
    splitType: expense.splitType,
    expenseDate: localDateTime(new Date(expense.expenseDate)),
    participants: expense.splits.map((split) => split.userId),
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

/** Plan 37 H-D4: the creator, or the OWNER once the creator is no longer a member. */
export function canEditExpense(
  createdBy: string,
  currentUserId: string,
  isOwner: boolean,
  members: ExpenseMemberOption[],
): boolean {
  return (
    createdBy === currentUserId ||
    (isOwner && !members.some((member) => member.userId === createdBy))
  );
}

export function ExpenseDashboard({
  tripId,
  currentUserId,
  isOwner,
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
  const [otherCategory, setOtherCategory] = React.useState(false);
  const isPresetCategory = CATEGORY_PRESETS.some(
    (preset) => preset.toLowerCase() === draft.category.toLowerCase(),
  );
  const showOtherCategory = otherCategory || (draft.category !== "" && !isPresetCategory);
  const draftAmount = Number(draft.amount);
  const precision = currencyFractionDigits(currency);
  const sharers = draft.participants.length;
  const equalShare =
    sharers && Number.isFinite(draftAmount) && draftAmount > 0
      ? formatMoney((draftAmount / sharers).toFixed(precision), currency)
      : "–";
  const splitSum = draft.participants.reduce((sum, id) => sum + (Number(draft.values[id]) || 0), 0);
  const splitSummary =
    sharers === 0
      ? { label: "Pick at least one person", value: "–" }
      : draft.splitType === "EQUAL"
        ? { label: `${plural(sharers, "person", "people")} · each pays`, value: equalShare }
        : draft.splitType === "PERCENTAGE"
          ? {
              label: splitSum === 100 ? "Percentages add up" : "Percentages must add up to 100%",
              value: `${splitSum}%`,
            }
          : {
              label:
                Number.isFinite(draftAmount) && Math.abs(splitSum - draftAmount) < 10 ** -precision
                  ? "Amounts add up"
                  : `Amounts must add up to ${draft.amount || "0"}`,
              value: formatMoney(splitSum.toFixed(precision), currency),
            };
  const [busy, setBusy] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pageError, setPageError] = React.useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const base = `/api/v1/trips/${encodeURIComponent(tripId)}`;
  const formerMembers = formerMembersOf(editing, members, names);
  const formerPayer = formerMembers.find((member) => member.userId === editing?.paidBy);
  const participantRows = [...members, ...formerMembers];
  const canEdit = (expense: ExpenseDto) =>
    canEditExpense(expense.createdBy, currentUserId, isOwner, members);

  // Shared Button takes no ref, so focus return finds the buttons by id.
  const addButtonId = React.useId();
  const emptyAddId = React.useId();
  const openedFromEmpty = React.useRef(false);
  const openAdd = () => {
    setOtherCategory(false);
    setEditing(null);
    setDraft(freshDraft(members, currentUserId));
    setError(null);
    setOpen(true);
  };
  const openEdit = (expense: ExpenseDto) => {
    if (!canEdit(expense)) return;
    setOtherCategory(false);
    setEditing(expense);
    setDraft(editDraft(expense));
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
      // Show the saved expense at once; balances follow when the refresh returns.
      const saved = (await response.json()) as ExpenseDto;
      setExpenses((current) =>
        sortExpenses([saved, ...current.filter((expense) => expense.id !== saved.id)]),
      );
      setOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the expense.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!editing || !canEdit(editing)) return;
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
      <h2
        id="expenses-heading"
        className="font-display text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl"
      >
        Shared expenses
      </h2>

      <dl className="mt-6 grid grid-cols-2 rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] lg:grid-cols-3">
        <div className="col-span-2 px-5 py-4 shadow-[inset_0_-1px_0_var(--border)] lg:col-span-1 lg:px-6 lg:py-5 lg:shadow-none">
          <dt className="text-sm font-semibold text-muted-foreground">Group total</dt>
          <dd className="mt-1.5 font-condensed text-[1.875rem] font-extrabold leading-none lg:text-[2.5rem]">
            {formatMoney(total, currency)}
          </dd>
          <dd className="mt-1.5 text-[0.8125rem] text-muted-foreground">
            {plural(expenses.length, "expense")} recorded
          </dd>
          {/* Plan 38 I-D11: the main action sits with the total it changes; no floating
              button, the AI launcher owns the bottom-right corner. The --primary edge is
              the fill colour in light theme and lifts the fill off the dark cell (3:1). */}
          <dd className="mt-4">
            <Button
              id={addButtonId}
              size="lg"
              className="w-full shadow-[inset_0_0_0_1.5px_var(--primary)] sm:w-auto"
              onClick={openAdd}
            >
              <Plus aria-hidden="true" /> Add expense
            </Button>
          </dd>
        </div>
        <div className="px-5 py-4 lg:px-6 lg:py-5 lg:shadow-[inset_1px_0_0_var(--border)]">
          <dt className="text-sm font-semibold text-muted-foreground">Your share</dt>
          <dd className="mt-1.5 font-condensed text-[1.875rem] font-extrabold leading-none lg:text-[2.5rem]">
            {formatMoney(myShare, currency)}
          </dd>
        </div>
        <div className="px-5 py-4 shadow-[inset_1px_0_0_var(--border)] lg:px-6 lg:py-5">
          <dt className="text-sm font-semibold text-muted-foreground">
            {myBalance.startsWith("-") ? "You owe" : "You are owed"}
          </dt>
          <dd
            className={cn(
              "mt-1.5 font-condensed text-[1.875rem] font-extrabold leading-none lg:text-[2.5rem]",
              myBalance.startsWith("-") ? "text-stamp" : "text-primary",
            )}
          >
            {formatMoney(myBalance.startsWith("-") ? myBalance.slice(1) : myBalance, currency)}
          </dd>
          {myBalance === "0" || myBalance === "0.00" ? (
            <dd className="mt-1.5 text-[0.8125rem] text-muted-foreground">Everything is settled</dd>
          ) : null}
        </div>
      </dl>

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

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(20rem,5fr)]">
        <aside
          className="grid content-start gap-6 lg:col-start-2 lg:row-start-1"
          aria-label="Balances and suggested transfers"
        >
          <SettleUp
            tripId={tripId}
            currentUserId={currentUserId}
            currency={currency}
            names={names}
            settlement={settlement}
            onChanged={refresh}
          />
          <Card padding="none" className="overflow-hidden">
            <section aria-labelledby="group-balances-heading">
              <div className="flex items-center justify-between p-5 pb-3">
                <h3
                  id="group-balances-heading"
                  className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
                >
                  Group balances
                </h3>
                <span className="text-sm text-muted-foreground">
                  {plural(settlement.balances.length, "person", "people")}
                </span>
              </div>
              <ul className="divide-y divide-border">
                {settlement.balances.map(({ userId, balance }) => (
                  <li key={userId} className="flex items-center gap-3 px-5 py-3.5">
                    <Avatar
                      name={names[userId] ?? "Former member"}
                      seed={userId}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 font-bold">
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
                          "font-condensed text-[1.375rem] font-extrabold leading-tight",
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
              <h3
                id="spending-category-heading"
                className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
              >
                Spending by category
              </h3>
              {categoryTotals.length ? (
                <>
                  <div
                    className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-muted"
                    aria-hidden="true"
                  >
                    {categoryTotals.map(({ category, percent }, index) => (
                      <span
                        key={category}
                        className={categoryTones[index % categoryTones.length]}
                        style={{ width: `${percent}%` }}
                      />
                    ))}
                  </div>
                  <ul className="mt-4 grid gap-x-5 gap-y-2.5 text-sm text-secondary-foreground sm:grid-cols-2">
                    {categoryTotals.map(({ category, amount }, index) => (
                      <li key={category} className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2.5 shrink-0 rounded-full",
                            categoryTones[index % categoryTones.length],
                          )}
                        />
                        <span className="truncate">{category}</span>
                        <span className="ml-auto font-condensed text-lg font-extrabold text-foreground">
                          {formatMoney(amount, currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">No categories yet</p>
              )}
            </section>
          </Card>
        </aside>
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <div className="mb-4">
            <h3 className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]">
              Expenses
            </h3>
            <div
              role="group"
              aria-label="Filter by category"
              className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
            >
              {[
                { value: "all", label: `All (${expenses.length})` },
                ...categories.map((category) => ({ value: category, label: category })),
              ].map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={categoryFilter === value}
                  onClick={() => setCategoryFilter(value)}
                  className={cn(
                    "min-h-10 shrink-0 rounded-full px-4 text-[0.9375rem] font-bold transition-[background-color,color,transform] hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transform-none",
                    categoryFilter === value
                      ? "bg-foreground text-background"
                      : "bg-surface-muted text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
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
                  canEdit={canEdit(expense)}
                  onMenu={canEdit(expense) ? () => openEdit(expense) : undefined}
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
              {expenses.length ? (
                <p className="mt-2 max-w-sm text-sm text-muted-foreground">Try another category.</p>
              ) : (
                <Button
                  id={emptyAddId}
                  variant="secondary"
                  className="mt-5"
                  onClick={() => {
                    openedFromEmpty.current = true;
                    openAdd();
                  }}
                >
                  <Plus aria-hidden="true" /> Add the first expense
                </Button>
              )}
            </Card>
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto"
          onCloseAutoFocus={(event) => {
            // The empty-state button is gone once the first expense is saved.
            if (openedFromEmpty.current && !document.getElementById(emptyAddId)) {
              event.preventDefault();
              document.getElementById(addButtonId)?.focus();
            }
            openedFromEmpty.current = false;
          }}
        >
          <DialogHeader>
            <DialogTitle>{editing ? "Edit expense" : "Add expense"}</DialogTitle>
            <DialogDescription>Who paid and how to split it.</DialogDescription>
          </DialogHeader>
          <form id="expense-form" onSubmit={save} className="grid gap-4">
            <label className="grid gap-1.5 text-sm font-semibold">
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
              <label className="grid gap-1.5 text-sm font-semibold">
                Amount ({currencyLabel(currency)})
                <Input
                  required
                  inputMode="decimal"
                  className="h-16 font-condensed text-[2.125rem] font-extrabold"
                  value={draft.amount}
                  onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
                />
              </label>
              <div className="grid gap-1.5 text-sm font-semibold">
                <label htmlFor="expense-paid-by">Paid by</label>
                <select
                  id="expense-paid-by"
                  className="h-16 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] font-semibold focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-soft"
                  value={draft.paidBy}
                  onChange={(event) => setDraft({ ...draft, paidBy: event.target.value })}
                >
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.userId === currentUserId ? `${member.name} (you)` : member.name}
                    </option>
                  ))}
                  {formerPayer ? (
                    <option value={formerPayer.userId}>{formerPayer.name}</option>
                  ) : null}
                </select>
              </div>
            </div>
            <label className="grid gap-1.5 text-sm font-semibold">
              Date and time
              <Input
                required
                type="datetime-local"
                value={draft.expenseDate}
                onChange={(event) => setDraft({ ...draft, expenseDate: event.target.value })}
              />
            </label>
            <div className="grid gap-2">
              <span id="expense-category-label" className="text-sm font-semibold">
                Category <span className="font-medium text-muted-foreground">(optional)</span>
              </span>
              <div
                role="group"
                aria-labelledby="expense-category-label"
                className="flex flex-wrap gap-2"
              >
                {CATEGORY_PRESETS.map((preset) => {
                  const selected = draft.category.toLowerCase() === preset.toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setOtherCategory(false);
                        setDraft({ ...draft, category: selected ? "" : preset });
                      }}
                      className={cn(chipClass, selected ? chipOn : chipOff)}
                    >
                      {preset}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={showOtherCategory}
                  onClick={() => {
                    setOtherCategory(!showOtherCategory);
                    setDraft({ ...draft, category: "" });
                  }}
                  className={cn(chipClass, showOtherCategory ? chipOn : chipOff)}
                >
                  Other
                </button>
              </div>
              {showOtherCategory ? (
                <Input
                  aria-label="Other category"
                  placeholder="Name the category"
                  value={draft.category}
                  maxLength={100}
                  onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                />
              ) : null}
            </div>
            <div className="grid gap-2">
              <span id="expense-split-method-label" className="text-sm font-semibold">
                Split method
              </span>
              <div
                role="radiogroup"
                aria-labelledby="expense-split-method-label"
                className="inline-flex w-fit flex-wrap gap-1 rounded-control bg-surface-muted p-1"
              >
                {SPLIT_MODES.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={draft.splitType === value}
                    onClick={() => setDraft({ ...draft, splitType: value })}
                    className={cn(
                      "min-h-10 rounded-[0.625rem] px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      draft.splitType === value
                        ? "bg-surface text-foreground shadow-xs"
                        : "text-secondary-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {/* A fieldset defaults to min-width: min-content and an implicit grid column to auto;
                both defeat `truncate` on long names such as "{name} (left)" and push the rows past
                the dialog at 390 px. grid-cols-1 is minmax(0, 1fr). */}
            <fieldset className="grid min-w-0 grid-cols-1">
              <legend className="mb-1 text-sm font-semibold">People sharing this expense</legend>
              {participantRows.map((member) => {
                const selected = draft.participants.includes(member.userId);
                return (
                  <div
                    key={member.userId}
                    className="flex min-h-14 items-center gap-3 shadow-[0_1px_0_var(--border)] last:shadow-none"
                  >
                    <label className="flex min-w-0 flex-1 items-center gap-3 text-[0.9375rem] font-bold">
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
                      <Avatar
                        name={member.name}
                        seed={member.userId}
                        size="sm"
                        aria-hidden="true"
                      />
                      <span className="truncate">{member.name}</span>
                    </label>
                    {selected && draft.splitType !== "EQUAL" ? (
                      <Input
                        aria-label={`${draft.splitType === "PERCENTAGE" ? "Percentage" : "Amount"} for ${member.name}`}
                        className="h-10 w-32 text-right"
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
                    ) : (
                      <span
                        className={cn(
                          "font-condensed text-xl font-extrabold",
                          selected ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {selected ? equalShare : "Not sharing"}
                      </span>
                    )}
                  </div>
                );
              })}
            </fieldset>
            <p
              aria-live="polite"
              className="flex items-center justify-between gap-3 rounded-[0.875rem] bg-surface-muted px-4 py-3 text-sm font-semibold"
            >
              <span>{splitSummary.label}</span>
              <span className="font-condensed text-xl font-extrabold">{splitSummary.value}</span>
            </p>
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
            <Button variant="ghost" type="button" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="expense-form" size="lg" disabled={busy}>
              {busy ? "Saving…" : editing ? "Save changes" : "Save expense"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
