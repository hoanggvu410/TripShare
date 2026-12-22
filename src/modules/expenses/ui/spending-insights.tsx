"use client";

import * as React from "react";
import { PiggyBank } from "lucide-react";

import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import {
  barPercent,
  calendarDayOf,
  dailySpending,
  daysBetween,
  fromMinor,
  memberSpending,
  summarizeBudget,
  toMinor,
  type TripBudgetDto,
} from "@/modules/expenses/domain/spending-insights";
import { expenseMessages } from "@/modules/expenses/ui/messages";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { formatDate, formatMoney } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import { cn } from "@/shared/utils";

const BUDGET_INPUT = /^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/;

// Không đăng ký gì: giá trị trình duyệt không đổi trong một lần xem.
const subscribeNothing = () => () => undefined;

/** Ngày hôm nay và múi giờ của trình duyệt; null khi đang render trên server. */
function useBrowserCalendar(): { today: string; timeZone: string } | null {
  const snapshot = React.useSyncExternalStore(
    subscribeNothing,
    () => {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return `${calendarDayOf(new Date().toISOString(), timeZone)}|${timeZone}`;
    },
    () => null,
  );
  if (!snapshot) return null;
  const [today, timeZone] = snapshot.split("|");
  return { today, timeZone };
}

export interface BudgetCardProps {
  tripId: string;
  currency: string;
  isOwner: boolean;
  expenses: ExpenseDto[];
  initialBudget: TripBudgetDto;
  startDate: string;
  endDate: string;
  memberCount: number;
}

/** Plan 41 L1: thẻ ngân sách: đã chi bao nhiêu, còn bao nhiêu; chủ chuyến đi đặt hoặc sửa. */
export function BudgetCard({
  tripId,
  currency,
  isOwner,
  expenses,
  initialBudget,
  startDate,
  endDate,
  memberCount,
}: BudgetCardProps) {
  const locale = useLocale();
  const t = expenseMessages[locale].insights;
  const calendar = useBrowserCalendar();
  const [budget, setBudget] = React.useState(initialBudget.amount);
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(initialBudget.amount ?? "");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<{ text: string; error: boolean } | null>(null);
  const inputId = React.useId();
  const summary = budget ? summarizeBudget(budget, expenses, currency) : null;

  // Số ngày còn lại để tính trung bình mỗi người mỗi ngày (cả hôm nay).
  const daysLeft = (() => {
    if (!calendar || calendar.today > endDate) return 0;
    return daysBetween(calendar.today < startDate ? startDate : calendar.today, endDate).length;
  })();
  const perPersonPerDay =
    summary && !summary.over && daysLeft > 0 && memberCount > 0
      ? fromMinor(toMinor(summary.remaining, currency) / BigInt(daysLeft * memberCount), currency)
      : null;

  // Gửi ngân sách mới (hoặc null để bỏ) lên server.
  async function save(amount: string | null) {
    if (amount !== null && (!BUDGET_INPUT.test(amount) || /^0+(?:\.0+)?$/.test(amount))) {
      setMessage({ text: t.budgetInvalid, error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      // Gọi API PUT /api/v1/trips/[tripId]/budget: đặt hoặc xóa ngân sách.
      const response = await fetch(`/api/v1/trips/${tripId}/budget`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const saved = (await response.json()) as TripBudgetDto;
      setBudget(saved.amount);
      setValue(saved.amount ?? "");
      setEditing(false);
      setMessage({ text: t.budgetSaved, error: false });
    } catch {
      setMessage({ text: t.budgetError, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      {/* Khối ngân sách của chuyến đi */}
      <section aria-labelledby="budget-heading">
        <div className="flex items-center justify-between gap-3">
          <h3
            id="budget-heading"
            className="flex items-center gap-2 font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
          >
            <PiggyBank aria-hidden="true" className="size-6 text-primary" />
            {t.budgetHeading}
          </h3>
          {isOwner && !editing ? (
            /* Nút đặt hoặc sửa ngân sách */
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {budget ? t.editBudget : t.setBudget}
            </Button>
          ) : null}
        </div>

        {editing ? (
          /* Form nhập ngân sách */
          <form
            className="mt-4 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save(value.trim().replace(/[\s,]/g, ""));
            }}
          >
            <label htmlFor={inputId} className="text-sm font-semibold">
              {t.budgetLabel(currency)}
            </label>
            <Input
              id={inputId}
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              {/* Nút Lưu ngân sách */}
              <Button type="submit" size="sm" disabled={busy}>
                {t.saveBudget}
              </Button>
              {budget ? (
                /* Nút Bỏ ngân sách */
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void save(null)}
                >
                  {t.clearBudget}
                </Button>
              ) : null}
              {/* Nút Hủy */}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setValue(budget ?? "");
                  setMessage(null);
                }}
              >
                {t.cancel}
              </Button>
            </div>
          </form>
        ) : summary ? (
          <div className="mt-4">
            <p className="font-condensed text-2xl font-extrabold">
              {t.spentOf(
                formatMoney(locale, summary.spent, currency),
                formatMoney(locale, summary.budget, currency),
              )}
            </p>
            {/* Thanh tiến độ ngân sách */}
            <div
              role="meter"
              aria-label={t.budgetHeading}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, summary.percent)}
              aria-valuetext={t.percentUsed(summary.percent)}
              className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-muted"
            >
              <span
                className={cn(
                  "block h-full rounded-full",
                  summary.over
                    ? "bg-stamp"
                    : summary.percent >= 80
                      ? "bg-yellow"
                      : "bg-primary-fill",
                )}
                style={{ width: `${Math.min(100, summary.percent)}%` }}
              />
            </div>
            <p
              className={cn(
                "mt-2 text-sm font-semibold",
                summary.over ? "text-stamp" : "text-secondary-foreground",
              )}
            >
              {summary.over
                ? t.over(formatMoney(locale, summary.remaining.slice(1), currency))
                : t.left(formatMoney(locale, summary.remaining, currency))}{" "}
              · {t.percentUsed(summary.percent)}
            </p>
            {perPersonPerDay ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {t.perPersonPerDay(formatMoney(locale, perPersonPerDay, currency))}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {isOwner ? t.budgetNoneOwner : t.budgetNone}
          </p>
        )}
        {message ? (
          <p
            role={message.error ? "alert" : "status"}
            className={cn("mt-3 text-sm", message.error ? "text-stamp" : "text-muted-foreground")}
          >
            {message.text}
          </p>
        ) : null}
      </section>
    </Card>
  );
}

export interface SpendingChartsProps {
  currency: string;
  expenses: ExpenseDto[];
  startDate: string;
  endDate: string;
  names: Record<string, string>;
  formerMember: string;
}

/** Plan 41 L1: biểu đồ chi tiêu theo ngày và theo người (SVG/khối tự vẽ, không thư viện). */
export function SpendingCharts({
  currency,
  expenses,
  startDate,
  endDate,
  names,
  formerMember,
}: SpendingChartsProps) {
  const locale = useLocale();
  const t = expenseMessages[locale].insights;
  const calendar = useBrowserCalendar();
  // Nothing to chart yet: the expense list already says so once.
  if (expenses.length === 0) return null;
  const daily = calendar
    ? dailySpending(expenses, startDate, endDate, currency, calendar.timeZone)
    : null;
  const people = memberSpending(expenses, currency);
  const peopleMax = people.reduce((max, person) => {
    const paid = toMinor(person.paid, currency);
    const share = toMinor(person.share, currency);
    const larger = paid > share ? paid : share;
    return larger > max ? larger : max;
  }, 0n);
  const hasDailySpending = daily ? daily.peak !== fromMinor(0n, currency) : false;

  return (
    <>
      <Card>
        {/* Khối chi tiêu theo ngày */}
        <section aria-labelledby="daily-spending-heading">
          <h3
            id="daily-spending-heading"
            className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
          >
            {t.dailyHeading}
          </h3>
          {daily && hasDailySpending ? (
            <ol
              className="mt-4 flex h-36 items-end gap-1 overflow-x-auto pb-1"
              aria-label={t.dailyHeading}
            >
              {daily.days.map((day) => {
                const label = formatDate(locale, day.date, { year: false });
                const height = barPercent(day.amount, daily.peak, currency);
                return (
                  <li
                    key={day.date}
                    className="flex h-full min-w-6 flex-1 flex-col items-center justify-end gap-1"
                    aria-label={t.dailyBar(label, formatMoney(locale, day.amount, currency))}
                    title={t.dailyBar(label, formatMoney(locale, day.amount, currency))}
                  >
                    <span
                      aria-hidden="true"
                      className="w-full max-w-10 rounded-t-md bg-primary-fill"
                      style={{ height: `${Math.max(height, day.amount === "0" ? 0 : 3)}%` }}
                    />
                    <span aria-hidden="true" className="text-[0.6875rem] text-muted-foreground">
                      {day.date.slice(8)}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">{t.dailyEmpty}</p>
          )}
          {daily && toMinor(daily.outside, currency) > 0n ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {t.dailyOutside(formatMoney(locale, daily.outside, currency))}
            </p>
          ) : null}
        </section>
      </Card>
      <Card>
        {/* Khối ai trả, ai dùng */}
        <section aria-labelledby="people-spending-heading">
          <h3
            id="people-spending-heading"
            className="font-display text-[1.625rem] font-extrabold tracking-[-0.02em]"
          >
            {t.peopleHeading}
          </h3>
          {people.length ? (
            <ul className="mt-4 grid gap-4">
              {people.map((person) => {
                const name = names[person.userId] ?? formerMember;
                const max = fromMinor(peopleMax, currency);
                return (
                  <li key={person.userId} className="flex items-start gap-3">
                    <Avatar name={name} seed={person.userId} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{name}</p>
                      <dl className="mt-1 grid gap-1 text-xs text-muted-foreground">
                        <div className="flex items-center gap-2">
                          <dt className="w-14 shrink-0">{t.paid}</dt>
                          <dd className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                            <span
                              className="block h-full rounded-full bg-primary-fill"
                              style={{ width: `${barPercent(person.paid, max, currency)}%` }}
                            />
                          </dd>
                          <dd className="w-28 shrink-0 text-right font-semibold text-foreground">
                            {formatMoney(locale, person.paid, currency)}
                          </dd>
                        </div>
                        <div className="flex items-center gap-2">
                          <dt className="w-14 shrink-0">{t.used}</dt>
                          <dd className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                            <span
                              className="block h-full rounded-full bg-crab"
                              style={{ width: `${barPercent(person.share, max, currency)}%` }}
                            />
                          </dd>
                          <dd className="w-28 shrink-0 text-right font-semibold text-foreground">
                            {formatMoney(locale, person.share, currency)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">{t.peopleEmpty}</p>
          )}
        </section>
      </Card>
    </>
  );
}
