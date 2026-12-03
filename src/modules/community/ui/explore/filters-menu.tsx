"use client";

import Link from "next/link";
import { Check, SlidersHorizontal, X } from "lucide-react";

import {
  EXPLORE_CONTROL_CLASS,
  usePopoverMenu,
} from "@/modules/community/ui/explore/use-popover-menu";
import { cn } from "@/shared/utils";

export interface FiltersMenuOption {
  /** Query value; the "Any" option has none. */
  value: string | null;
  label: string;
  /** Extra detail inside the chip, e.g. a price range. */
  hint?: string;
  /** Accessible name when the visible label is too bare, e.g. "2 people" for "2". */
  name?: string;
  /** Link that applies this choice and keeps every other filter and the sort. */
  href: string;
  selected: boolean;
}

export interface FiltersMenuGroup {
  id: string;
  label: string;
  /** What the group's hints are measured in. */
  note?: string;
  options: FiltersMenuOption[];
}

export interface FiltersMenuProps {
  groups: FiltersMenuGroup[];
  /** How many of the menu's own filters (People, Budget) are on. */
  activeCount: number;
  /** Drops the menu's own filters; search, destination, duration and sort stay. */
  clearHref: string;
  /** Strings arrive translated: the Server Component that builds the links knows the locale. */
  labels: {
    button: string;
    /** Button name when `activeCount` > 0, e.g. "Filters, 2 active". */
    buttonActive: string;
    menu: string;
    clear: string;
  };
  className?: string;
}

const chipClass =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[0.9375rem] font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
const chipIdle =
  "border-dashed border-border-strong bg-surface-muted text-foreground hover:bg-surface-raised";
const chipSelected = "border-transparent bg-foreground text-background";

/**
 * "Filters" button on Explore, beside the sort menu: opens a panel with the People and Budget
 * choices. WAI-ARIA menu button; every choice is a link, so the filter stays in the URL, the back
 * button works and the list renders on the server.
 */
/** Menu Bộ lọc (số người, mức chi tiêu). */
export function FiltersMenu({
  groups,
  activeCount,
  clearHref,
  labels,
  className,
}: FiltersMenuProps) {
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
  } = usePopoverMenu('[role="menuitemradio"], [role="menuitem"]');

  return (
    <div className={cn("relative", className)}>
      {/* Nút Bộ lọc */}
      <button
        ref={buttonRef}
        type="button"
        aria-label={activeCount > 0 ? labels.buttonActive : labels.button}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onButtonKeyDown}
        className={EXPLORE_CONTROL_CLASS}
      >
        <SlidersHorizontal aria-hidden="true" className="size-5" />
        <span aria-hidden="true">{labels.button}</span>
        {activeCount > 0 ? (
          <span
            aria-hidden="true"
            data-testid="filters-count"
            className="-mr-1 inline-flex size-5 items-center justify-center rounded-full bg-foreground text-xs font-bold tabular-nums text-background"
          >
            {activeCount}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={labels.menu}
          onKeyDown={onMenuKeyDown}
          className="absolute left-0 top-12 z-20 w-[min(26rem,calc(100vw-2rem))] rounded-[1.125rem] border border-dashed border-border-strong bg-surface p-4 shadow-elevated sm:left-auto sm:right-0"
        >
          {groups.map((group, index) => {
            const headingId = `${menuId}-${group.id}`;
            return (
              <div
                key={group.id}
                role="group"
                aria-labelledby={headingId}
                className={index > 0 ? "mt-4" : undefined}
              >
                <p
                  id={headingId}
                  className="font-condensed text-base font-extrabold uppercase tracking-wide text-secondary-foreground"
                >
                  {group.label}
                </p>
                {group.note ? (
                  <p className="text-[0.8125rem] text-muted-foreground">{group.note}</p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {group.options.map((option) => (
                    /* Một lựa chọn lọc */
                    <Link
                      key={option.value ?? "any"}
                      href={option.href}
                      role="menuitemradio"
                      aria-checked={option.selected}
                      aria-label={option.name}
                      tabIndex={-1}
                      onClick={() => setOpen(false)}
                      className={cn(chipClass, option.selected ? chipSelected : chipIdle)}
                    >
                      {option.selected ? (
                        <Check aria-hidden="true" className="size-3.5 shrink-0" />
                      ) : null}
                      {option.label}
                      {option.hint ? (
                        <span className="text-[0.8125rem] font-semibold opacity-75">
                          {option.hint}
                        </span>
                      ) : null}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
          {activeCount > 0 ? (
            <div className="mt-4 border-t border-dashed border-border-strong pt-3">
              {/* Link xóa bộ lọc */}
              <Link
                href={clearHref}
                role="menuitem"
                tabIndex={-1}
                onClick={() => setOpen(false)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-3 text-sm font-semibold text-secondary-foreground outline-none hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="size-4" />
                {labels.clear}
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
