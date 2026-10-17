import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/shared/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary-fill text-primary-foreground shadow-xs hover:bg-primary-fill-hover",
        secondary:
          "border border-border bg-surface text-foreground shadow-xs hover:bg-surface-muted",
        outline: "border border-primary bg-transparent text-primary hover:bg-primary-soft",
        ghost: "bg-transparent text-foreground hover:bg-surface-muted",
        accent: "bg-yellow text-[#202940] shadow-xs hover:brightness-95",
        destructive: "bg-coral-fill text-foreground shadow-xs hover:brightness-95",
        link: "h-auto rounded-none p-0 text-primary underline-offset-4 hover:text-primary-hover hover:underline",
      },
      size: {
        sm: "min-h-10 px-3 text-xs",
        default: "min-h-11 px-4",
        lg: "h-12 px-5 text-base",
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

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";

  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
