"use client";

import * as React from "react";
import Link from "next/link";

import { tripsMessages } from "@/modules/trips/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Badge } from "@/shared/ui/badge";
import { cn } from "@/shared/utils";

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

/** Thanh tab chuyến đi, cuộn tới tab đang chọn. */
export function TripTabs({ items, activeValue, className, ...props }: TripTabsProps) {
  const t = useMessages(tripsMessages).tabs;
  const scrollerRef = React.useRef<HTMLDivElement>(null);

  // On narrow screens the current tab can start past the right edge (e.g. Members); bring it into
  // view without moving the page. The scroll padding equals the fade width (2rem), so reading it
  // keeps the tab clear of the fade at any root font size.
  React.useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const active = scroller?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!scroller || !active) return;
    const fade = Number.parseFloat(window.getComputedStyle(scroller).scrollPaddingRight) || 0;
    const hidden =
      active.getBoundingClientRect().right + fade - scroller.getBoundingClientRect().right;
    if (hidden > 0) scroller.scrollLeft += hidden;
  }, [activeValue]);

  return (
    /* Thanh tab chuyến đi */
    <nav aria-label={t.label} className={cn("border-b border-border", className)} {...props}>
      {/* When the row overflows, the right edge fades out instead of showing a scrollbar on small
          screens. The trailing padding lets the last tab scroll clear of the fade, and the scroll
          padding keeps a keyboard-focused tab out of it. */}
      <div
        ref={scrollerRef}
        data-testid="trip-tabs-scroller"
        className="scroll-pr-8 overflow-x-auto mask-[linear-gradient(to_right,#000_calc(100%-2rem),transparent)] max-sm:scrollbar-none max-sm:[&::-webkit-scrollbar]:hidden"
      >
        <div className="flex min-w-max items-end gap-7 pr-8">
          {items.map((item) => {
            const active = item.value === activeValue;
            return (
              /* Một tab */
              <Link
                key={item.value}
                href={item.disabled ? "#" : item.href}
                aria-current={active ? "page" : undefined}
                aria-disabled={item.disabled || undefined}
                tabIndex={item.disabled ? -1 : undefined}
                className={cn(
                  "relative flex h-12 items-center gap-2 border-b-[3px] border-transparent px-0.5 text-[0.9375rem] font-semibold text-secondary-foreground outline-none transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring",
                  active && "border-crab text-foreground",
                  item.disabled && "pointer-events-none opacity-45",
                )}
              >
                {item.label}
                {typeof item.count === "number" ? (
                  <Badge
                    variant="neutral"
                    className="border-transparent px-2 py-0.5 text-secondary-foreground"
                  >
                    {item.count}
                  </Badge>
                ) : null}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
