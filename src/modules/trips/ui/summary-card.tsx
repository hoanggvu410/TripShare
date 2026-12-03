import * as React from "react";
import type { LucideIcon } from "lucide-react";

import { Card } from "@/shared/ui/card";
import { cn } from "@/shared/utils";

export interface SummaryCardProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string;
  value: React.ReactNode;
  helper?: React.ReactNode;
  icon: LucideIcon;
  tone?: "neutral" | "primary" | "coral" | "yellow";
}

const toneClasses = {
  neutral: "bg-surface-muted text-foreground",
  primary: "bg-primary-soft text-primary",
  coral: "bg-coral-soft text-foreground",
  yellow: "bg-yellow-soft text-foreground",
};

/** Thẻ số liệu tóm tắt. */
export function SummaryCard({
  label,
  value,
  helper,
  icon: Icon,
  tone = "neutral",
  className,
  ...props
}: SummaryCardProps) {
  return (
    <Card className={cn("flex min-h-28 items-start gap-4", className)} {...props}>
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-control",
          toneClasses[tone],
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </p>
        <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{value}</div>
        {helper ? (
          <div className="mt-1 text-xs leading-5 text-muted-foreground">{helper}</div>
        ) : null}
      </div>
    </Card>
  );
}
