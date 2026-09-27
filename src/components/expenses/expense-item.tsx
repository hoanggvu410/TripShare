import * as React from "react";
import { MoreHorizontal, Receipt, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ExpenseItemProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  category?: string;
  date: string;
  paidBy: string;
  amount: string;
  currency: string;
  splitSummary?: string;
  balanceLabel?: string;
  balanceTone?: "positive" | "negative" | "neutral";
  icon?: LucideIcon;
  canEdit?: boolean;
  onMenu?: () => void;
}

const balanceClasses = {
  positive: "text-primary",
  negative: "text-coral",
  neutral: "text-muted-foreground",
};

export function ExpenseItem({
  title,
  category,
  date,
  paidBy,
  amount,
  currency,
  splitSummary,
  balanceLabel,
  balanceTone = "neutral",
  icon: Icon = Receipt,
  canEdit = false,
  onMenu,
  className,
  ...props
}: ExpenseItemProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b border-border bg-surface px-4 py-4 transition-colors last:border-b-0 hover:bg-surface-muted/65 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-4",
        className,
      )}
      {...props}
    >
      <span className="flex size-10 items-center justify-center rounded-control bg-primary-soft text-primary">
        <Icon className="size-5" aria-hidden="true" />
      </span>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-bold">{title}</h3>
          {category ? <Badge variant="neutral">{category}</Badge> : null}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {date} <span aria-hidden="true">•</span> Paid by {paidBy}
          {splitSummary ? (
            <>
              {" "}
              <span aria-hidden="true">•</span> {splitSummary}
            </>
          ) : null}
        </p>
      </div>

      <div className="col-span-2 flex items-center justify-between gap-2 pl-[3.25rem] text-left sm:col-span-1 sm:justify-end sm:pl-0 sm:text-right">
        <div>
          <p className="text-sm font-bold tabular-nums">
            {amount} <span className="text-xs font-medium text-muted-foreground">{currency}</span>
          </p>
          {balanceLabel ? (
            <p className={cn("mt-1 text-xs font-medium", balanceClasses[balanceTone])}>
              {balanceLabel}
            </p>
          ) : null}
        </div>
        {canEdit ? (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onMenu}
            disabled={!onMenu}
            title={onMenu ? undefined : "Editing is unavailable in this frontend preview"}
            aria-label={`Edit ${title}`}
          >
            <MoreHorizontal aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
