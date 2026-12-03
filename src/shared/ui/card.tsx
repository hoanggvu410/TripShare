import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/shared/utils";

const cardVariants = cva("rounded-card border p-5", {
  variants: {
    variant: {
      default: "border-border bg-surface",
      elevated: "border-border bg-surface shadow-card",
      muted: "border-border bg-surface-muted",
      hero: "border-transparent bg-primary-fill text-primary-foreground shadow-elevated",
      interactive:
        "border-border bg-surface transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-border-strong hover:shadow-card focus-within:border-primary/50 focus-within:shadow-card motion-reduce:transform-none",
      dashed: "border-dashed border-border bg-surface/70",
    },
    padding: {
      none: "p-0",
      sm: "p-4",
      default: "p-5",
      lg: "p-6",
    },
  },
  defaultVariants: {
    variant: "default",
    padding: "default",
  },
});

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof cardVariants> {}

/** Khung thẻ. */
export function Card({ className, variant, padding, ...props }: CardProps) {
  return <div className={cn(cardVariants({ variant, padding }), className)} {...props} />;
}

/** Phần đầu của thẻ. */
export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

/** Tiêu đề thẻ. */
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn("font-display text-lg font-bold tracking-tight", className)} {...props} />
  );
}

/** Mô tả thẻ. */
export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm leading-5 text-muted-foreground", className)} {...props} />;
}

/** Nội dung thẻ. */
export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mt-4", className)} {...props} />;
}

/** Phần chân thẻ. */
export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mt-5 flex items-center gap-3", className)} {...props} />;
}
