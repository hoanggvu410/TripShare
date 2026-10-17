import * as React from "react";

import { cn } from "@/shared/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({
  className,
  type,
  invalid,
  "aria-invalid": ariaInvalid,
  ...props
}: InputProps) {
  const isInvalid = invalid ?? ariaInvalid === true;

  return (
    <input
      type={type}
      aria-invalid={isInvalid || undefined}
      className={cn(
        "h-10 w-full rounded-control border border-border bg-surface px-3 text-sm text-foreground shadow-xs outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/80 hover:border-primary/35 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60 aria-invalid:border-coral aria-invalid:ring-2 aria-invalid:ring-coral/20",
        className,
      )}
      {...props}
    />
  );
}
