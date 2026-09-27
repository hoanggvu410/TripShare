import * as React from "react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface TripTabItem {
  value: string;
  label: string;
  href: string;
  count?: number;
  disabled?: boolean;
}

export interface TripTabsProps extends React.HTMLAttributes<HTMLElement> {
  items: TripTabItem[];
  activeValue: string;
}

export function TripTabs({ items, activeValue, className, ...props }: TripTabsProps) {
  return (
    <nav
      aria-label="Trip sections"
      className={cn("overflow-x-auto border-b border-border", className)}
      {...props}
    >
      <div role="tablist" className="flex min-w-max items-end gap-7">
        {items.map((item) => {
          const active = item.value === activeValue;
          return (
            <Link
              key={item.value}
              href={item.disabled ? "#" : item.href}
              role="tab"
              aria-selected={active}
              aria-disabled={item.disabled || undefined}
              tabIndex={item.disabled ? -1 : undefined}
              className={cn(
                "relative flex h-11 items-center gap-2 border-b-2 border-transparent px-0.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring",
                active && "border-primary text-primary",
                item.disabled && "pointer-events-none opacity-45",
              )}
            >
              {item.label}
              {typeof item.count === "number" ? (
                <Badge variant={active ? "primary" : "neutral"} className="px-2 py-0.5">
                  {item.count}
                </Badge>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
