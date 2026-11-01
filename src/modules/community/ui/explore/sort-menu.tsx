"use client";

import * as React from "react";
import Link from "next/link";
import { Check, ListFilter } from "lucide-react";

import type { PublicPlanSort } from "@/modules/community/domain/engagement";
import { cn } from "@/shared/utils";

const OPTIONS: ReadonlyArray<{ value: PublicPlanSort; label: string }> = [
  { value: "newest", label: "Newest" },
  { value: "likes", label: "Most liked" },
];

export interface SortMenuProps {
  sort: PublicPlanSort;
  /** Links for the two orderings, built from the current filters without a cursor. */
  hrefs: Record<PublicPlanSort, string>;
  className?: string;
}

/**
 * Filter icon on Explore: shows the current ordering and opens a small menu to change it
 * (Wave B follow-up). WAI-ARIA menu button; the options are links, so the choice stays in the URL.
 */
export function SortMenu({ sort, hrefs, className }: SortMenuProps) {
  const [open, setOpen] = React.useState(false);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const focusOnOpen = React.useRef<"first" | "last">("first");
  const menuId = React.useId();
  const current = OPTIONS.find((option) => option.value === sort) ?? OPTIONS[0];

  const items = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLAnchorElement>('[role="menuitemradio"]') ?? [],
    );

  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  function openMenu(focus: "first" | "last" = "first") {
    focusOnOpen.current = focus;
    setOpen(true);
  }

  React.useEffect(() => {
    if (!open) return;
    const list = items();
    const checked = list.find((item) => item.getAttribute("aria-checked") === "true");
    (focusOnOpen.current === "last" ? list[list.length - 1] : (checked ?? list[0]))?.focus();
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      list[(index + 1) % list.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      list[(index - 1 + list.length) % list.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      list[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      list[list.length - 1]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div className={cn("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Sort itineraries, currently ${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            openMenu("first");
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            openMenu("last");
          }
        }}
        className="inline-flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-semibold text-secondary-foreground outline-none transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-surface-muted aria-expanded:text-foreground"
      >
        <ListFilter aria-hidden="true" className="size-5" />
        <span aria-hidden="true">{current.label}</span>
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Sort itineraries"
          onKeyDown={onMenuKeyDown}
          className="absolute left-0 top-12 z-20 min-w-44 sm:left-auto sm:right-0 overflow-hidden rounded-[0.875rem] bg-surface p-1.5 text-[0.9375rem] shadow-elevated"
        >
          {OPTIONS.map((option) => (
            <Link
              key={option.value}
              href={hrefs[option.value]}
              role="menuitemradio"
              aria-checked={option.value === sort}
              tabIndex={-1}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between gap-3 rounded-[0.625rem] px-3 font-semibold outline-none hover:bg-surface-muted focus-visible:bg-surface-muted"
            >
              {option.label}
              {option.value === sort ? <Check aria-hidden="true" className="size-4" /> : null}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
