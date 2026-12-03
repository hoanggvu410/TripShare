import * as React from "react";

import { cn } from "@/shared/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

/** Ô nhập liệu. */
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
        "h-12 w-full rounded-[0.75rem] border border-border-strong bg-surface px-3.5 text-[0.9375rem] text-foreground outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/80 hover:border-foreground/60 focus-visible:border-primary focus-visible:shadow-[inset_0_0_0_1px_var(--primary-fill)] focus-visible:ring-4 focus-visible:ring-primary-soft disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60 aria-invalid:border-coral aria-invalid:ring-2 aria-invalid:ring-coral/20",
        className,
      )}
      {...props}
    />
  );
}
