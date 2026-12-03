import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/shared/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-bold transition-[background-color,border-color,color,box-shadow,transform] duration-200 outline-none hover:-translate-y-px focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px motion-reduce:transform-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary-fill text-primary-foreground hover:bg-primary-fill-hover",
        // The ticket "line" button: a 2px ink-tinted edge, no fill of its own.
        secondary:
          "border-[1.5px] border-foreground bg-surface text-foreground hover:bg-surface-muted",
        outline: "border-[1.5px] border-primary bg-transparent text-primary hover:bg-primary-soft",
        ghost: "bg-transparent text-foreground hover:bg-surface-muted",
        accent: "bg-yellow text-board hover:brightness-95",
        destructive: "bg-crab text-board hover:brightness-95",
        link: "h-auto rounded-none p-0 text-primary underline-offset-4 hover:text-primary-hover hover:underline",
      },
      size: {
        sm: "min-h-10 px-3 text-xs",
        default: "min-h-11 px-4",
        lg: "min-h-13 px-6 text-base",
        icon: "size-11 p-0",
        "icon-sm": "size-10 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

/** Nút bấm. */
export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";

  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
