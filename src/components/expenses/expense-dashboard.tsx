import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowRightLeft,
  BedDouble,
  Plus,
  ReceiptText,
  Scale,
  Ticket,
  TrainFront,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

import { ExpenseItem } from "@/components/expenses/expense-item";
import { SummaryCard } from "@/components/trips/summary-card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  expenseCategoryLabels,
  type ExpenseBalanceTone,
  type ExpenseCategory,
  type ExpenseMemberMock,
  type ExpenseRecordMock,
  type TripExpensesMock,
} from "@/mocks/trip-expenses";

const categoryIcons = {
  lodging: BedDouble,
  transit: TrainFront,
  food: UtensilsCrossed,
  tickets: Ticket,
} satisfies Record<ExpenseCategory, LucideIcon>;

const avatarToneClasses = {
  primary: "border-surface bg-primary text-primary-foreground",
  yellow: "border-surface bg-yellow text-foreground",
  coral: "border-surface bg-coral text-white",
  neutral: "border-surface bg-surface-muted text-muted-foreground",
};

const balanceToneClasses: Record<ExpenseBalanceTone, string> = {
  positive: "text-primary",
  negative: "text-coral",
  neutral: "text-muted-foreground",
};

const categoryBarClasses: Record<ExpenseCategory, string> = {
  lodging: "bg-primary",
  transit: "bg-coral",
  food: "bg-yellow",
  tickets: "bg-muted-foreground",
};

export interface ExpenseFilterOption {
  value: "all" | ExpenseCategory;
  label: string;
  count: number;
  href: string;
}

export interface AddExpenseDialogProps extends React.HTMLAttributes<HTMLDivElement> {
  currency: string;
  memberCount: number;
}

export function AddExpenseDialog({
  currency,
  memberCount,
  className,
  ...props
}: AddExpenseDialogProps) {
  return (
    <div className={className} {...props}>
      <Dialog>
        <DialogTrigger asChild>
          <Button size="lg" className="w-full xl:w-auto">
            <Plus aria-hidden="true" />
            Add Expense
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add an expense</DialogTitle>
            <DialogDescription>
              Preview the v1 expense form. Saving is disabled until the expense API is connected.
            </DialogDescription>
          </DialogHeader>

          <form className="grid gap-4" aria-label="Add expense preview">
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor="expense-description">
              Description
              <Input
                id="expense-description"
                name="description"
                placeholder="e.g. Dinner in Gion"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold" htmlFor="expense-amount">
              Amount ({currency})
              <Input id="expense-amount" name="amount" inputMode="decimal" placeholder="0" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold" htmlFor="expense-paid-by">
                Paid by
                <Input id="expense-paid-by" value="Hoang Nguyen" disabled readOnly />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold" htmlFor="expense-split">
                Split
                <Input
                  id="expense-split"
                  value={`Equally · ${memberCount} people`}
                  disabled
                  readOnly
                />
              </label>
            </div>
          </form>

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary" type="button">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              disabled
              title="Backend connection is outside this frontend-only screen"
            >
              Save expense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export interface ExpenseSummaryProps extends React.HTMLAttributes<HTMLElement> {
  data: TripExpensesMock;
}

export function ExpenseSummary({ data, className, ...props }: ExpenseSummaryProps) {
  return (
    <section
      aria-label="Expense summary"
      className={cn(
        "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(3,minmax(0,1fr))_auto]",
        className,
      )}
      {...props}
    >
      <SummaryCard
        label="Total spent"
        icon={ReceiptText}
        tone="primary"
        value={
          <>
            {data.totalSpent}{" "}
            <span className="text-sm font-semibold text-muted-foreground">{data.currency}</span>
          </>
        }
        helper={`Across ${data.expenses.length} shared expenses`}
      />
      <SummaryCard
        label="Your balance"
        icon={Scale}
        tone="primary"
        value={
          <span className="text-primary">
            {data.currentUserBalance} <span className="text-sm font-semibold">{data.currency}</span>
          </span>
        }
        helper={<span className="font-medium text-primary">You are owed overall</span>}
      />
      <SummaryCard
        label="Suggested transfers"
        icon={ArrowRightLeft}
        tone="yellow"
        value={
          <>
            {data.suggestedTransfers.length}{" "}
            <span className="text-sm font-semibold text-muted-foreground">transfers</span>
          </>
        }
        helper="Calculated live from current balances"
        className="sm:col-span-2 xl:col-span-1"
      />
      <AddExpenseDialog
        currency={data.currency}
        memberCount={data.members.length}
        className="flex items-center sm:col-span-2 xl:col-span-1"
      />
    </section>
  );
}

export interface ExpenseFiltersProps extends React.HTMLAttributes<HTMLElement> {
  options: ExpenseFilterOption[];
  activeFilter: ExpenseFilterOption["value"];
}

export function ExpenseFilters({
  options,
  activeFilter,
  className,
  ...props
}: ExpenseFiltersProps) {
  return (
    <Card padding="sm" className={cn("flex items-center justify-between gap-4", className)}>
      <nav aria-label="Filter expenses by category" className="min-w-0 overflow-x-auto" {...props}>
        <div className="flex min-w-max items-center gap-2">
          {options.map((option) => {
            const selected = option.value === activeFilter;
            return (
              <Button
                key={option.value}
                asChild
                size="sm"
                variant={selected ? "primary" : "secondary"}
              >
                <Link href={option.href} aria-current={selected ? "true" : undefined}>
                  {option.label}
                  <span
                    className={cn(
                      "text-[10px]",
                      selected ? "text-primary-foreground/75" : "text-muted-foreground",
                    )}
                  >
                    ({option.count})
                  </span>
                </Link>
              </Button>
            );
          })}
        </div>
      </nav>
      <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">
        All members
      </Badge>
    </Card>
  );
}

export interface ExpenseListProps extends React.HTMLAttributes<HTMLElement> {
  expenses: ExpenseRecordMock[];
  members: ExpenseMemberMock[];
  currentUserId: string;
  currency: string;
}

export function ExpenseList({
  expenses,
  members,
  currentUserId,
  currency,
  className,
  ...props
}: ExpenseListProps) {
  const memberById = new Map(members.map((member) => [member.id, member]));

  return (
    <section className={cn("min-w-0", className)} aria-labelledby="expense-list-heading" {...props}>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 id="expense-list-heading" className="text-xl font-bold tracking-tight">
            Expenses
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Shared costs recorded for this trip.</p>
        </div>
        <Badge variant="neutral">{expenses.length} shown</Badge>
      </div>

      {expenses.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          {expenses.map((expense) => {
            const paidBy = memberById.get(expense.paidByUserId);
            const Icon = categoryIcons[expense.category];
            return (
              <ExpenseItem
                key={expense.id}
                title={expense.title}
                category={expenseCategoryLabels[expense.category]}
                date={expense.date}
                paidBy={paidBy?.name ?? "Former member"}
                amount={expense.amount}
                currency={currency}
                splitSummary={expense.splitSummary}
                balanceLabel={expense.balanceLabel}
                balanceTone={expense.balanceTone}
                icon={Icon}
                canEdit={expense.createdByUserId === currentUserId}
              />
            );
          })}
        </Card>
      ) : (
        <Card
          variant="dashed"
          className="flex min-h-64 flex-col items-center justify-center text-center"
        >
          <ReceiptText className="size-8 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-4 text-lg font-bold">No matching expenses</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
            Choose another category or return to all expenses.
          </p>
        </Card>
      )}
    </section>
  );
}

export interface SuggestedTransfersProps extends React.HTMLAttributes<HTMLElement> {
  data: TripExpensesMock;
}

export function SuggestedTransfers({ data, className, ...props }: SuggestedTransfersProps) {
  const memberById = new Map(data.members.map((member) => [member.id, member]));

  return (
    <Card padding="none" className={cn("overflow-hidden", className)}>
      <section aria-labelledby="suggested-transfers-heading" {...props}>
        <div className="p-5 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="suggested-transfers-heading" className="text-xl font-bold tracking-tight">
              Suggested transfers
            </h2>
            <Badge variant="yellow">{data.suggestedTransfers.length}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Simplified settlement based on live net balances.
          </p>
        </div>
        <ul className="divide-y divide-border px-3 pb-3">
          {data.suggestedTransfers.map((transfer) => {
            const from = memberById.get(transfer.fromUserId);
            const to = memberById.get(transfer.toUserId);
            if (!from || !to) return null;
            return (
              <li
                key={transfer.id}
                className="my-2 flex items-center gap-3 rounded-card border border-border bg-surface-muted/55 p-3"
              >
                <Avatar
                  name={from.name}
                  size="default"
                  className={avatarToneClasses[from.avatarTone]}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    <span>{from.name.split(" ")[0]}</span>
                    <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="text-primary">{to.name.split(" ")[0]}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{transfer.note}</p>
                </div>
                <p className="shrink-0 text-right text-sm font-bold tabular-nums">
                  {transfer.amount}{" "}
                  <span className="text-xs font-medium text-muted-foreground">{data.currency}</span>
                </p>
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}

export interface GroupBalancesProps extends React.HTMLAttributes<HTMLElement> {
  data: TripExpensesMock;
}

export function GroupBalances({ data, className, ...props }: GroupBalancesProps) {
  return (
    <Card padding="none" className={cn("overflow-hidden", className)}>
      <section aria-labelledby="group-balances-heading" {...props}>
        <div className="flex items-center justify-between gap-3 p-5 pb-3">
          <h2 id="group-balances-heading" className="text-xl font-bold tracking-tight">
            Group balances
          </h2>
          <span className="text-sm text-muted-foreground">{data.members.length} members</span>
        </div>
        <ul className="divide-y divide-border">
          {data.members.map((member) => {
            const isCurrentUser = member.id === data.currentUserId;
            return (
              <li
                key={member.id}
                className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-muted/65"
              >
                <Avatar
                  name={member.name}
                  size="default"
                  className={avatarToneClasses[member.avatarTone]}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {member.name}{" "}
                    {isCurrentUser ? (
                      <Badge variant="primary" className="ml-1 px-2 py-0.5">
                        You
                      </Badge>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Paid {member.paidTotal} {data.currency} total
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={cn(
                      "text-sm font-bold tabular-nums",
                      balanceToneClasses[member.balanceTone],
                    )}
                  >
                    {member.balance} {data.currency}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {member.balanceTone === "positive"
                      ? "gets back"
                      : member.balanceTone === "negative"
                        ? "owes"
                        : "settled"}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}

export interface SpendingByCategoryProps extends React.HTMLAttributes<HTMLElement> {
  data: TripExpensesMock;
}

export function SpendingByCategory({ data, className, ...props }: SpendingByCategoryProps) {
  return (
    <Card className={className}>
      <section aria-labelledby="spending-category-heading" {...props}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="spending-category-heading" className="text-lg font-bold tracking-tight">
            Spending by category
          </h2>
          <Badge variant="outline">100% recorded</Badge>
        </div>
        <div
          className="mt-5 flex h-3 overflow-hidden rounded-full bg-surface-muted"
          aria-hidden="true"
        >
          {data.categorySummary.map((item) => (
            <span
              key={item.category}
              className={categoryBarClasses[item.category]}
              style={{ width: `${item.percentage}%` }}
            />
          ))}
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs text-muted-foreground">
          {data.categorySummary.map((item) => (
            <li key={item.category} className="flex items-center gap-2">
              <span
                className={cn("size-2 rounded-full", categoryBarClasses[item.category])}
                aria-hidden="true"
              />
              <span>
                {expenseCategoryLabels[item.category]}: {item.percentage}%
              </span>
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}

export interface ExpenseDashboardProps extends React.HTMLAttributes<HTMLElement> {
  data: TripExpensesMock;
  expenses: ExpenseRecordMock[];
  filterOptions: ExpenseFilterOption[];
  activeFilter: ExpenseFilterOption["value"];
}

export function ExpenseDashboard({
  data,
  expenses,
  filterOptions,
  activeFilter,
  className,
  ...props
}: ExpenseDashboardProps) {
  return (
    <section className={cn("mt-7", className)} aria-label="Expense dashboard" {...props}>
      <ExpenseSummary data={data} />

      <div className="mt-7 grid grid-cols-1 gap-7 xl:grid-cols-[minmax(0,7fr)_minmax(20rem,5fr)]">
        <div className="min-w-0">
          <ExpenseFilters options={filterOptions} activeFilter={activeFilter} />
          <ExpenseList
            expenses={expenses}
            members={data.members}
            currentUserId={data.currentUserId}
            currency={data.currency}
            className="mt-5"
          />
        </div>
        <aside className="grid content-start gap-5" aria-label="Settlement and balance details">
          <SuggestedTransfers data={data} />
          <GroupBalances data={data} />
          <SpendingByCategory data={data} />
        </aside>
      </div>
    </section>
  );
}
