import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/shared/utils";

export const badgeVariants = cva(
  "inline-flex w-fit items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold leading-none",
  {
    variants: {
      variant: {
        neutral: "border-border bg-surface-muted text-foreground",
        primary: "border-primary/15 bg-primary-soft text-primary-hover",
        coral: "border-coral/20 bg-coral-soft text-foreground",
        yellow: "border-yellow/35 bg-yellow-soft text-foreground",
        outline: "border-border bg-transparent text-muted-foreground",
        // Departure-board states (UI-02): settled stops and stops still being voted on.
        confirmed: "border-transparent bg-primary-soft text-primary-hover",
        voting: "border-transparent bg-yellow text-board",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

/** Nhãn nhỏ (badge). */
export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
