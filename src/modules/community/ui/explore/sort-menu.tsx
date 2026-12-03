"use client";

import Link from "next/link";
import { Check, ListFilter } from "lucide-react";

import type { PublicPlanSort } from "@/modules/community/domain/engagement";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
import {
  EXPLORE_CONTROL_CLASS,
  usePopoverMenu,
} from "@/modules/community/ui/explore/use-popover-menu";
import { useMessages } from "@/shared/i18n/locale-provider";
import { cn } from "@/shared/utils";

const OPTIONS: ReadonlyArray<PublicPlanSort> = ["newest", "likes"];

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
/** Menu chọn cách sắp xếp. */
export function SortMenu({ sort, hrefs, className }: SortMenuProps) {
  const {
    open,
    setOpen,
    buttonRef,
    menuRef,
    menuId,
    close,
    openMenu,
    onMenuKeyDown,
    onButtonKeyDown,
  } = usePopoverMenu('[role="menuitemradio"]');
  const t = useMessages(exploreMessages).sort;
  const current = { label: t[sort] ?? t.newest };

  return (
    <div className={cn("relative", className)}>
      {/* Nút Sắp xếp */}
      <button
        ref={buttonRef}
        type="button"
        aria-label={t.button(current.label)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onButtonKeyDown}
        className={EXPLORE_CONTROL_CLASS}
      >
        <ListFilter aria-hidden="true" className="size-5" />
        <span aria-hidden="true">{current.label}</span>
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t.menu}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-12 z-20 min-w-44 overflow-hidden rounded-control bg-surface p-1.5 text-[0.9375rem] shadow-elevated"
        >
          {OPTIONS.map((option) => (
            /* Một cách sắp xếp */
            <Link
              key={option}
              href={hrefs[option]}
              role="menuitemradio"
              aria-checked={option === sort}
              tabIndex={-1}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center justify-between gap-3 rounded-[0.625rem] px-3 font-semibold outline-none hover:bg-surface-muted focus-visible:bg-surface-muted"
            >
              {t[option]}
              {option === sort ? <Check aria-hidden="true" className="size-4" /> : null}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
