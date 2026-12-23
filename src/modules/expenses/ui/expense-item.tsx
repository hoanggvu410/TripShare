import * as React from "react";
import { ChevronRight, MoreHorizontal, Receipt, type LucideIcon } from "lucide-react";

import { expenseMessages } from "@/modules/expenses/ui/messages";
import type { Locale } from "@/shared/i18n/locales";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

export interface ExpenseItemProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  category?: string;
  /** A preformatted string, or a node that renders its own `<time>` (e.g. `LocalTime`). */
  date: React.ReactNode;
  paidBy: string;
  amount: string;
  currency: string;
  /** Plan 41 L17: "Paid 50.00 USD · 1 USD = 26,082 ₫" when paid in another currency. */
  original?: string;
  splitSummary?: string;
  splitDetails?: React.ReactNode;
  balanceLabel?: string;
  balanceTone?: "positive" | "negative" | "neutral";
  icon?: LucideIcon;
  canEdit?: boolean;
  onMenu?: () => void;
  /** Server-safe: no context read, so the ui-kit page can render it without a provider. */
  locale?: Locale;
}

const balanceClasses = {
  positive: "text-primary",
  negative: "text-foreground",
  neutral: "text-muted-foreground",
};

/** Một dòng khoản chi trong danh sách. */
export function ExpenseItem({
  title,
  category,
  date,
  paidBy,
  amount,
  currency,
  original,
  splitSummary,
  splitDetails,
  balanceLabel,
  balanceTone = "neutral",
  icon: Icon = Receipt,
  canEdit = false,
  onMenu,
  locale = "en",
  className,
  ...props
}: ExpenseItemProps) {
  const t = expenseMessages[locale].item;
  return (
    <div
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 border-b border-border bg-surface px-4 py-4 transition-colors last:border-b-0 hover:bg-surface-muted/65 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4",
        className,
      )}
      {...props}
    >
      <span className="flex size-11 items-center justify-center rounded-xl bg-surface-muted text-secondary-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="min-w-0 text-[0.9375rem] font-bold leading-5">{title}</h4>
          {category ? <Badge variant="neutral">{category}</Badge> : null}
        </div>
        <p className="mt-1 text-[0.8125rem] leading-5 text-muted-foreground">
          {paidBy} {t.paid} <span aria-hidden="true">·</span>{" "}
          {typeof date === "string" ? <time>{date}</time> : date}
          {splitSummary ? (
            <>
              {" "}
              <span aria-hidden="true">•</span> {splitSummary}
            </>
          ) : null}
        </p>
        {splitDetails ? (
          <details className="group mt-1.5">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-sm text-xs font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <ChevronRight
                className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none"
                aria-hidden="true"
              />
              {t.viewSplit}
            </summary>
            <div className="mt-2 border-l-2 border-primary-soft pl-3">{splitDetails}</div>
          </details>
        ) : null}
      </div>

      <div className="col-span-2 flex items-center justify-between gap-2 pl-14 text-left sm:col-span-1 sm:justify-end sm:pl-0 sm:text-right">
        <div>
          <p className="whitespace-nowrap font-condensed text-[1.5rem] font-extrabold leading-none">
            {amount} <span className="text-xs font-medium text-muted-foreground">{currency}</span>
          </p>
          {original ? (
            <p className="mt-1 text-xs font-medium text-muted-foreground">{original}</p>
          ) : null}
          {balanceLabel ? (
            <p className={cn("mt-1 text-xs font-medium", balanceClasses[balanceTone])}>
              {balanceLabel}
            </p>
          ) : null}
        </div>
        {canEdit ? (
          /* Nút sửa khoản chi */
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onMenu}
            disabled={!onMenu}
            aria-label={t.editExpense(title)}
          >
            <MoreHorizontal aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
