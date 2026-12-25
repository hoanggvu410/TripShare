"use client";

import * as React from "react";
import { Download, Plus, ReceiptText } from "lucide-react";

import { expenseCategoryIcon } from "@/modules/expenses/ui/category-icon";
import { ExpenseItem } from "@/modules/expenses/ui/expense-item";
import {
  ForeignAmountFields,
  foreignConvertedAmount,
  newForeignDraft,
  type ForeignDraft,
} from "@/modules/expenses/ui/foreign-amount-fields";
import {
  CATEGORY_PRESETS,
  categoryLabel,
  expenseApiErrorText,
  expenseMessages,
} from "@/modules/expenses/ui/messages";
import { ReceiptScanButton } from "@/modules/expenses/ui/receipt-scan-button";
import { SettleUp } from "@/modules/expenses/ui/settle-up";
import { BudgetCard, SpendingCharts } from "@/modules/expenses/ui/spending-insights";
import type { TripBudgetDto } from "@/modules/expenses/domain/spending-insights";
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
import { buildExpenseCsv } from "@/modules/expenses/domain/expense-csv";
import { displayRate } from "@/modules/expenses/domain/foreign-amount";
import type { ReceiptScanDto } from "@/modules/expenses/domain/receipt-scan";
import { asciiFileName } from "@/shared/format/file-name";
import { LocalTime } from "@/shared/format/local-time";
import { formatAmount, formatMoney } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import type { Locale } from "@/shared/i18n/locales";
import { currencyFractionDigits, currencyLabel } from "@/shared/money/format-money";
import { cn } from "@/shared/utils";

// Category bar colors are theme tokens (UI-02).
const categoryTones = ["bg-primary-fill", "bg-crab", "bg-yellow", "bg-muted-foreground"];

// Quick picks for the free-text category (UI-02, stored values in `CATEGORY_PRESETS`); "Other"
// opens the text field.
const SPLIT_MODES: ExpenseDto["splitType"][] = ["EQUAL", "PERCENTAGE", "CUSTOM"];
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
  /** Names the exported CSV file; "expenses.csv" without it. */
  tripName?: string;
  members: ExpenseMemberOption[];
  names: Record<string, string>;
  initialExpenses: ExpenseDto[];
  initialSettlement: SettlementDto;
  /** Plan 41 L1: the trip budget and dates for the budget card and the daily chart. */
  initialBudget?: TripBudgetDto;
  startDate?: string;
  endDate?: string;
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

/** Đổi ngày giờ sang giá trị cho ô nhập giờ địa phương. */
function localDateTime(value: Date): string {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Same order as the expenses API: expenseDate, then createdAt, then id, newest first. */
/** Sắp xếp khoản chi mới nhất trước. */
function sortExpenses(list: ExpenseDto[]): ExpenseDto[] {
  /** Tạo khóa sắp xếp của khoản chi. */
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

/** Giá trị mặc định cho form khoản chi mới. */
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
/** Lấy những thành viên cũ có trong khoản chi đang sửa. */
function formerMembersOf(
  expense: ExpenseDto | null,
  members: ExpenseMemberOption[],
  names: Record<string, string>,
  formerMember: string,
): ExpenseMemberOption[] {
  if (!expense) return [];
  const currentIds = new Set(members.map((member) => member.userId));
  const ids = [expense.paidBy, ...expense.splits.map((split) => split.userId)];
  return [...new Set(ids)]
    .filter((id) => !currentIds.has(id))
    .map((userId) => ({ userId, name: names[userId] ?? formerMember }));
}

/** Điền form từ khoản chi đang sửa. */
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

/** Đổi chuỗi tiền thành đơn vị nhỏ nhất ở trình duyệt. */
function canonicalToMinor(amount: string, currency: string): bigint {
  const precision = currency === "VND" || currency === "JPY" ? 0 : 2;
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole) * 10n ** BigInt(precision) + BigInt(fraction.padEnd(precision, "0") || "0");
}

/** Cộng các chuỗi số tiền. */
function addCanonicalAmounts(amounts: string[], currency: string): string {
  const precision = currency === "VND" || currency === "JPY" ? 0 : 2;
  const total = amounts.reduce((sum, amount) => sum + canonicalToMinor(amount, currency), 0n);
  const digits = total.toString().padStart(precision + 1, "0");
  return precision === 0 ? digits : `${digits.slice(0, -precision)}.${digits.slice(-precision)}`;
}

/** Đọc thông báo lỗi từ API. */
async function readApiError(response: Response, locale: Locale): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  return expenseApiErrorText(
    locale,
    body?.error?.code,
    body?.error?.message ?? expenseMessages[locale].errors.requestFailed(response.status),
  );
}

/** Plan 37 H-D4: the creator, or the OWNER once the creator is no longer a member. */
/** Kiểm tra được phép sửa khoản chi không. */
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

/** Bảng quản lý chi phí của chuyến đi. */
export function ExpenseDashboard({
  tripId,
  currentUserId,
  isOwner,
  currency,
  tripName,
  members,
  names,
  initialExpenses,
  initialSettlement,
  initialBudget,
  startDate,
  endDate,
  className,
  ...props
}: ExpenseDashboardProps) {
  const locale = useLocale();
  const messages = expenseMessages[locale];
  const t = messages.dashboard;
  const f = messages.form;
  const formerMember = messages.names.formerMember;
  const [expenses, setExpenses] = React.useState(initialExpenses);
  const [settlement, setSettlement] = React.useState(initialSettlement);
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ExpenseDto | null>(null);
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  const [draft, setDraft] = React.useState(() => freshDraft(members, currentUserId));
  // Plan 41 L17: set while "Paid in another currency" is on; the amount is then converted.
  const [foreign, setForeign] = React.useState<ForeignDraft | null>(null);
  const [otherCategory, setOtherCategory] = React.useState(false);
  const isPresetCategory = CATEGORY_PRESETS.some(
    (preset) => preset.toLowerCase() === draft.category.toLowerCase(),
  );
  const showOtherCategory = otherCategory || (draft.category !== "" && !isPresetCategory);
  const precision = currencyFractionDigits(currency);
  const amountText = foreign ? foreignConvertedAmount(foreign, currency) : draft.amount;
  const draftAmount = Number(amountText);
  const sharers = draft.participants.length;
  const equalShare =
    sharers && Number.isFinite(draftAmount) && draftAmount > 0
      ? formatMoney(locale, (draftAmount / sharers).toFixed(precision), currency)
      : "–";
  const splitSum = draft.participants.reduce((sum, id) => sum + (Number(draft.values[id]) || 0), 0);
  const splitSummary =
    sharers === 0
      ? { label: f.pickOne, value: "–" }
      : draft.splitType === "EQUAL"
        ? { label: f.eachPays(sharers), value: equalShare }
        : draft.splitType === "PERCENTAGE"
          ? {
              label: splitSum === 100 ? f.percentagesOk : f.percentagesBad,
              value: `${splitSum}%`,
            }
          : {
              label:
                Number.isFinite(draftAmount) && Math.abs(splitSum - draftAmount) < 10 ** -precision
                  ? f.amountsOk
                  : f.amountsBad(amountText || "0"),
              value: formatMoney(locale, splitSum.toFixed(precision), currency),
            };
  const [busy, setBusy] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pageError, setPageError] = React.useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const base = `/api/v1/trips/${encodeURIComponent(tripId)}`;
  const formerMembers = formerMembersOf(editing, members, names, formerMember);
  const formerPayer = formerMembers.find((member) => member.userId === editing?.paidBy);
  const participantRows = [...members, ...formerMembers];
  /** Tải danh sách khoản chi về dạng file CSV. */
  const exportCsv = () => {
    const csvNames = Object.fromEntries([
      ...members.map((member) => [member.userId, member.name] as const),
      ...Object.entries(names).filter(
        ([userId]) => !members.some((member) => member.userId === userId),
      ),
    ]);
    const csv = buildExpenseCsv({
      expenses,
      names: csvNames,
      currency,
      labels: { ...messages.csv, splitModes: f.splitModes },
      formatDate: (iso) => localDateTime(new Date(iso)).replace("T", " "),
      categoryLabel: (category) => categoryLabel(locale, category),
      unknownName: formerMember,
    });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = asciiFileName(tripName ?? "", "csv", "expenses");
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  /** Điền các ô của khoản chi từ kết quả quét hoá đơn. */
  const applyReceipt = (result: ReceiptScanDto) => {
    setDraft((current) => ({
      ...current,
      ...(result.description ? { description: result.description } : {}),
      ...(result.amount && result.currencyMatches ? { amount: result.amount } : {}),
      ...(result.date ? { expenseDate: `${result.date}${current.expenseDate.slice(10)}` } : {}),
      ...(result.category ? { category: result.category } : {}),
    }));
    if (result.category) setOtherCategory(false);
    // Plan 41 L17: a receipt in another currency fills the foreign amount and fetches the rate.
    if (result.amount && result.receiptCurrency && result.receiptCurrency !== currency)
      setForeign(newForeignDraft(currency, result.receiptCurrency, result.amount));
  };
  /** Kiểm tra người dùng sửa được khoản chi này. */
  const canEdit = (expense: ExpenseDto) =>
    canEditExpense(expense.createdBy, currentUserId, isOwner, members);

  // Shared Button takes no ref, so focus return finds the buttons by id.
  const addButtonId = React.useId();
  const emptyAddId = React.useId();
  const openedFromEmpty = React.useRef(false);
  /** Mở form thêm khoản chi. */
  const openAdd = () => {
    setOtherCategory(false);
    setEditing(null);
    setConfirmingDelete(false);
    setDraft(freshDraft(members, currentUserId));
    setForeign(null);
    setError(null);
    setOpen(true);
  };
  /** Mở form sửa khoản chi. */
  const openEdit = (expense: ExpenseDto) => {
    if (!canEdit(expense)) return;
    setOtherCategory(false);
    setEditing(expense);
    setConfirmingDelete(false);
    setDraft(editDraft(expense));
    setForeign(expense.original ? { ...expense.original, rateState: "manual" } : null);
    setError(null);
    setOpen(true);
  };
  /** Tải lại khoản chi và quyết toán. */
  const refresh = async () => {
    setRefreshing(true);
    try {
      const [expenseResponse, settlementResponse] = await Promise.all([
        // Gọi API GET /api/v1/trips/{tripId}/expenses: lấy khoản chi.
        fetch(`${base}/expenses`, { cache: "no-store" }),
        // Gọi API GET /api/v1/trips/{tripId}/settlement: lấy quyết toán.
        fetch(`${base}/settlement`, { cache: "no-store" }),
      ]);
      if (!expenseResponse.ok) throw new Error(await readApiError(expenseResponse, locale));
      if (!settlementResponse.ok) throw new Error(await readApiError(settlementResponse, locale));
      setExpenses((await expenseResponse.json()) as ExpenseDto[]);
      setSettlement((await settlementResponse.json()) as SettlementDto);
      setPageError(null);
    } catch (cause) {
      setPageError(cause instanceof Error ? cause.message : messages.errors.update);
    } finally {
      setRefreshing(false);
    }
  };
  /** Lưu khoản chi (thêm hoặc sửa). */
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (draft.participants.length === 0) {
      setError(f.selectOne);
      return;
    }
    if (foreign && !amountText) {
      setError(f.convertedInvalid);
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
      // Gọi API POST hoặc PATCH /api/v1/trips/{tripId}/expenses: lưu khoản chi.
      const response = await fetch(
        editing ? `${base}/expenses/${encodeURIComponent(editing.id)}` : `${base}/expenses`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            paidBy: draft.paidBy,
            amount: amountText,
            description: draft.description,
            category: draft.category || null,
            splitType: draft.splitType,
            expenseDate: new Date(draft.expenseDate).toISOString(),
            splits,
            original: foreign
              ? {
                  amount: foreign.amount.trim(),
                  currency: foreign.currency,
                  rate: foreign.rate.trim(),
                }
              : null,
          }),
        },
      );
      if (!response.ok) throw new Error(await readApiError(response, locale));
      // Show the saved expense at once; balances follow when the refresh returns.
      const saved = (await response.json()) as ExpenseDto;
      setExpenses((current) =>
        sortExpenses([saved, ...current.filter((expense) => expense.id !== saved.id)]),
      );
      setOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.errors.save);
    } finally {
      setBusy(false);
    }
  };
  /** Xóa khoản chi đang mở. */
  const remove = async () => {
    if (!editing || !canEdit(editing)) return;
    setBusy(true);
    setError(null);
    try {
      // Gọi API DELETE /api/v1/trips/{tripId}/expenses/{expenseId}: xóa khoản chi.
      const response = await fetch(`${base}/expenses/${encodeURIComponent(editing.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error(await readApiError(response, locale));
      setOpen(false);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.errors.remove);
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
    /* Khối tổng quan chi phí */
    <section className={cn("mt-7", className)} aria-labelledby="expenses-heading" {...props}>
      <h2
        id="expenses-heading"
        className="font-display text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl"
      >
        {t.heading}
      </h2>

      <dl className="mt-6 grid grid-cols-2 rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] lg:grid-cols-3">
        <div className="col-span-2 px-5 py-4 shadow-[inset_0_-1px_0_var(--border)] lg:col-span-1 lg:px-6 lg:py-5 lg:shadow-none">
          <dt className="text-sm font-semibold text-muted-foreground">{t.groupTotal}</dt>
          <dd className="mt-1.5 font-condensed text-[1.875rem] font-extrabold leading-none lg:text-[2.5rem]">
            {formatMoney(locale, total, currency)}
          </dd>
          <dd className="mt-1.5 text-[0.8125rem] text-muted-foreground">
            {t.recorded(expenses.length)}
          </dd>
          {/* Plan 38 I-D11: the main action sits with the total it changes; no floating
              button, the AI launcher owns the bottom-right corner. The --primary edge is
              the fill colour in light theme and lifts the fill off the dark cell (3:1). */}
          <dd className="mt-4">
            {/* Nút Thêm khoản chi */}
            <Button id={addButtonId} size="lg" className="w-full sm:w-auto" onClick={openAdd}>
              <Plus aria-hidden="true" /> {t.addExpense}
            </Button>
          </dd>
        </div>
        <div className="px-5 py-4 lg:px-6 lg:py-5 lg:shadow-[inset_1px_0_0_var(--border)]">
          <dt className="text-sm font-semibold text-muted-foreground">{t.yourShare}</dt>
          <dd className="mt-1.5 font-condensed text-[1.875rem] font-extrabold leading-none lg:text-[2.5rem]">
            {formatMoney(locale, myShare, currency)}
          </dd>
        </div>
        <div className="px-5 py-4 shadow-[inset_1px_0_0_var(--border)] lg:px-6 lg:py-5">
          <dt className="text-sm font-semibold text-muted-foreground">
            {myBalance.startsWith("-") ? t.youOwe : t.youAreOwed}
          </dt>
          <dd
            className={cn(
              "mt-1.5 font-condensed text-[1.875rem] font-extrabold leading-none lg:text-[2.5rem]",
              myBalance.startsWith("-") ? "text-stamp" : "text-primary",
            )}
          >
            {formatMoney(
              locale,
              myBalance.startsWith("-") ? myBalance.slice(1) : myBalance,
              currency,
            )}
          </dd>
          {myBalance === "0" || myBalance === "0.00" ? (
            <dd className="mt-1.5 text-[0.8125rem] text-muted-foreground">{t.everythingSettled}</dd>
          ) : null}
        </div>
      </dl>

      {pageError ? (
        <p
          role="alert"
          className="mt-5 rounded-control border border-coral bg-coral-soft p-3 text-sm"
        >
          {pageError} {/* Nút Thử lại */}
          <Button variant="ghost" size="sm" onClick={refresh}>
            {t.retry}
          </Button>
        </p>
      ) : null}
      {refreshing ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {t.updating}
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(20rem,5fr)]">
        {/* Cột số dư và quyết toán */}
        <aside
          className="grid content-start gap-6 lg:col-start-2 lg:row-start-1"
          aria-label={t.balancesAside}
        >
          {initialBudget && startDate && endDate ? (
            <BudgetCard
              tripId={tripId}
              currency={currency}
              isOwner={isOwner}
              expenses={expenses}
              initialBudget={initialBudget}
              startDate={startDate}
              endDate={endDate}
              memberCount={members.length}
            />
          ) : null}
          <SettleUp
            tripId={tripId}
            currentUserId={currentUserId}
            currency={currency}
            tripName={tripName}
            names={names}
            settlement={settlement}
            onChanged={refresh}
          />
          <Card padding="none" className="overflow-hidden">
            {/* Khối số dư của nhóm */}
            <section aria-labelledby="group-balances-heading">
              <div className="flex items-center justify-between p-5 pb-3">
                <h3
                  id="group-balances-heading"
                  className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
                >
                  {t.groupBalances}
                </h3>
                <span className="text-sm text-muted-foreground">
                  {t.people(settlement.balances.length)}
                </span>
              </div>
              <ul className="divide-y divide-border">
                {settlement.balances.map(({ userId, balance }) => (
                  <li key={userId} className="flex items-center gap-3 px-5 py-3.5">
                    <Avatar name={names[userId] ?? formerMember} seed={userId} aria-hidden="true" />
                    <div className="min-w-0 flex-1 font-bold">
                      {names[userId] ?? formerMember}
                      {userId === currentUserId ? (
                        <Badge variant="primary" className="ml-2">
                          {t.you}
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
                        {formatMoney(locale, balance, currency)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {balance.startsWith("-")
                          ? t.owes
                          : balance === "0" || balance === "0.00"
                            ? t.settled
                            : t.isOwed}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </Card>
          <Card>
            {/* Khối chi tiêu theo loại */}
            <section aria-labelledby="spending-category-heading">
              <h3
                id="spending-category-heading"
                className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
              >
                {t.spendingByCategory}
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
                        <span className="truncate">{categoryLabel(locale, category)}</span>
                        <span className="ml-auto font-condensed text-lg font-extrabold text-foreground">
                          {formatMoney(locale, amount, currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">{t.noCategories}</p>
              )}
            </section>
          </Card>
          {startDate && endDate ? (
            <SpendingCharts
              currency={currency}
              expenses={expenses}
              startDate={startDate}
              endDate={endDate}
              names={names}
              formerMember={formerMember}
            />
          ) : null}
        </aside>
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <div className="mb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]">
                {t.expensesHeading}
              </h3>
              {expenses.length > 0 ? (
                /* Nút xuất danh sách khoản chi ra file CSV */
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  title={t.exportCsvHint}
                  onClick={exportCsv}
                >
                  <Download aria-hidden="true" className="size-4" />
                  {t.exportCsv}
                </Button>
              ) : null}
            </div>
            <div
              role="group"
              aria-label={t.filterByCategory}
              className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
            >
              {[
                { value: "all", label: t.all(expenses.length) },
                ...categories.map((category) => ({
                  value: category,
                  label: categoryLabel(locale, category),
                })),
              ].map(({ value, label }) => (
                /* Nút lọc theo loại chi phí */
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
                  category={expense.category ? categoryLabel(locale, expense.category) : undefined}
                  icon={expenseCategoryIcon(expense.category)}
                  date={<LocalTime value={expense.expenseDate} />}
                  paidBy={names[expense.paidBy] ?? formerMember}
                  amount={formatAmount(locale, expense.amount)}
                  currency={currencyLabel(currency)}
                  original={
                    expense.original
                      ? messages.item.original(
                          formatMoney(locale, expense.original.amount, expense.original.currency),
                          `1 ${expense.original.currency} = ${formatMoney(locale, displayRate(expense.original.rate), currency)}`,
                        )
                      : undefined
                  }
                  splitSummary={t.splitSummary(
                    f.splitModes[expense.splitType],
                    expense.splits.length,
                  )}
                  splitDetails={
                    <ul className="mt-2 grid gap-1.5">
                      {expense.splits.map((split) => (
                        <li key={split.userId} className="flex justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate">
                            {names[split.userId] ?? formerMember}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums">
                            {formatMoney(locale, split.amount, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  }
                  canEdit={canEdit(expense)}
                  locale={locale}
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
                {expenses.length ? t.emptyInCategory : t.emptyNone}
              </h3>
              {expenses.length ? (
                <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                  {t.tryAnotherCategory}
                </p>
              ) : (
                /* Nút Thêm khoản chi đầu tiên */
                <Button
                  id={emptyAddId}
                  variant="secondary"
                  className="mt-5"
                  onClick={() => {
                    openedFromEmpty.current = true;
                    openAdd();
                  }}
                >
                  <Plus aria-hidden="true" /> {t.addFirst}
                </Button>
              )}
            </Card>
          )}
        </div>
      </div>

      {/* Hộp thoại thêm, sửa khoản chi */}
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
            <DialogTitle>{editing ? f.editTitle : f.addTitle}</DialogTitle>
            <DialogDescription>{f.description}</DialogDescription>
          </DialogHeader>
          {/* Form khoản chi */}
          <form id="expense-form" onSubmit={save} className="grid gap-4">
            {editing ? null : (
              <ReceiptScanButton tripId={tripId} disabled={busy} onResult={applyReceipt} />
            )}
            <label className="grid gap-1.5 text-sm font-semibold">
              {f.expense}
              {/* Ô nhập mô tả khoản chi */}
              <Input
                required
                maxLength={2000}
                placeholder={f.expensePlaceholder}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold">
                {f.amount(currencyLabel(currency))}
                {/* Ô nhập số tiền */}
                <Input
                  required
                  inputMode="decimal"
                  className="h-16 font-condensed text-[2.125rem] font-extrabold"
                  value={amountText}
                  readOnly={foreign !== null}
                  onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
                />
              </label>
              <div className="grid gap-1.5 text-sm font-semibold">
                <label htmlFor="expense-paid-by">{f.paidBy}</label>
                {/* Ô chọn người trả */}
                <select
                  id="expense-paid-by"
                  className="h-16 rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] font-semibold focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-soft"
                  value={draft.paidBy}
                  onChange={(event) => setDraft({ ...draft, paidBy: event.target.value })}
                >
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.userId === currentUserId ? f.youSuffix(member.name) : member.name}
                    </option>
                  ))}
                  {formerPayer ? (
                    <option value={formerPayer.userId}>{formerPayer.name}</option>
                  ) : null}
                </select>
              </div>
            </div>
            <ForeignAmountFields
              tripId={tripId}
              tripCurrency={currency}
              locale={locale}
              value={foreign}
              onChange={setForeign}
              disabled={busy}
            />
            <label className="grid gap-1.5 text-sm font-semibold">
              {f.dateTime}
              {/* Ô chọn ngày giờ chi */}
              <Input
                required
                type="datetime-local"
                value={draft.expenseDate}
                onChange={(event) => setDraft({ ...draft, expenseDate: event.target.value })}
              />
            </label>
            <div className="grid gap-2">
              <span id="expense-category-label" className="text-sm font-semibold">
                {f.category} <span className="font-medium text-muted-foreground">{f.optional}</span>
              </span>
              <div
                role="group"
                aria-labelledby="expense-category-label"
                className="flex flex-wrap gap-2"
              >
                {CATEGORY_PRESETS.map((preset) => {
                  const selected = draft.category.toLowerCase() === preset.toLowerCase();
                  return (
                    /* Nút chọn loại chi phí */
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
                      {categoryLabel(locale, preset)}
                    </button>
                  );
                })}
                {/* Nút chọn loại khác */}
                <button
                  type="button"
                  aria-pressed={showOtherCategory}
                  onClick={() => {
                    setOtherCategory(!showOtherCategory);
                    setDraft({ ...draft, category: "" });
                  }}
                  className={cn(chipClass, showOtherCategory ? chipOn : chipOff)}
                >
                  {f.other}
                </button>
              </div>
              {showOtherCategory ? (
                /* Ô nhập tên loại khác */
                <Input
                  aria-label={f.otherCategory}
                  placeholder={f.otherPlaceholder}
                  value={draft.category}
                  maxLength={100}
                  onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                />
              ) : null}
            </div>
            <div className="grid gap-2">
              <span id="expense-split-method-label" className="text-sm font-semibold">
                {f.splitMethod}
              </span>
              <div
                role="radiogroup"
                aria-labelledby="expense-split-method-label"
                className="inline-flex w-fit flex-wrap gap-1 rounded-control bg-surface-muted p-1"
              >
                {SPLIT_MODES.map((value) => (
                  /* Nút chọn cách chia tiền */
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={draft.splitType === value}
                    onClick={() => setDraft({ ...draft, splitType: value })}
                    className={cn(
                      "min-h-10 rounded-[0.625rem] px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      draft.splitType === value
                        ? "bg-surface text-foreground shadow-xs inset-ring inset-ring-control-selected-edge"
                        : "text-secondary-foreground hover:text-foreground",
                    )}
                  >
                    {f.splitModes[value]}
                  </button>
                ))}
              </div>
            </div>
            {/* A fieldset defaults to min-width: min-content and an implicit grid column to auto;
                both defeat `truncate` on long names such as "{name} (left)" and push the rows past
                the dialog at 390 px. grid-cols-1 is minmax(0, 1fr). */}
            <fieldset className="grid min-w-0 grid-cols-1">
              <legend className="mb-1 text-sm font-semibold">{f.peopleSharing}</legend>
              {participantRows.map((member) => {
                const selected = draft.participants.includes(member.userId);
                return (
                  <div
                    key={member.userId}
                    className="flex min-h-14 items-center gap-3 shadow-[0_1px_0_var(--border)] last:shadow-none"
                  >
                    <label className="flex min-w-0 flex-1 items-center gap-3 text-[0.9375rem] font-bold">
                      {/* Ô chọn người được chia */}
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
                      /* Ô nhập phần chia của từng người */
                      <Input
                        aria-label={
                          draft.splitType === "PERCENTAGE"
                            ? f.percentageFor(member.name)
                            : f.amountFor(member.name)
                        }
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
                        {selected ? equalShare : f.notSharing}
                      </span>
                    )}
                  </div>
                );
              })}
            </fieldset>
            <p
              aria-live="polite"
              className="flex items-center justify-between gap-3 rounded-control bg-surface-muted px-4 py-3 text-sm font-semibold"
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
          {confirmingDelete ? (
            <p id="expense-delete-confirm" role="status" className="text-sm font-semibold">
              {f.confirmDeleteText}
            </p>
          ) : null}
          <DialogFooter>
            {editing ? (
              /* Nút Xóa khoản chi (bấm lần nữa để xác nhận) */
              <Button
                variant="destructive"
                type="button"
                aria-describedby={confirmingDelete ? "expense-delete-confirm" : undefined}
                onClick={confirmingDelete ? remove : () => setConfirmingDelete(true)}
                disabled={busy}
              >
                {confirmingDelete ? f.confirmDelete : f.deleteExpense}
              </Button>
            ) : null}
            {/* Nút Hủy */}
            <Button variant="ghost" type="button" onClick={() => setOpen(false)} disabled={busy}>
              {f.cancel}
            </Button>
            {/* Nút Lưu khoản chi */}
            <Button type="submit" form="expense-form" size="lg" disabled={busy}>
              {busy ? f.saving : editing ? f.saveChanges : f.saveExpense}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
