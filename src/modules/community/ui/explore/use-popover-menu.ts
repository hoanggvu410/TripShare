"use client";

import * as React from "react";

/** Shared look of the two Explore controls (Filters, Sort): a 1.5px ticket edge, 44px tall. */
export const EXPLORE_CONTROL_CLASS =
  "inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-semibold text-secondary-foreground shadow-[inset_0_0_0_1.5px_var(--border-strong)] outline-none transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-surface-muted aria-expanded:text-foreground";

/**
 * Open/close, focus and keyboard behaviour shared by the Explore menu buttons (WAI-ARIA menu
 * button): arrows/Home/End move between the items matched by `itemSelector`, Escape closes and
 * returns focus to the button, Tab and a pointer press outside close without moving focus.
 */
/** Hook dùng chung cho menu thả xuống. */
export function usePopoverMenu(itemSelector: string) {
  const [open, setOpen] = React.useState(false);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const focusOnOpen = React.useRef<"first" | "last">("first");
  const menuId = React.useId();

  /** Lấy các mục trong menu. */
  const items = React.useCallback(
    () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>(itemSelector) ?? []),
    [itemSelector],
  );

  /** Đóng menu. */
  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  /** Mở menu và đưa focus vào mục đầu hoặc cuối. */
  function openMenu(focus: "first" | "last" = "first") {
    focusOnOpen.current = focus;
    setOpen(true);
  }

  React.useEffect(() => {
    if (!open) return;
    const list = items();
    const checked = list.find((item) => item.getAttribute("aria-checked") === "true");
    (focusOnOpen.current === "last" ? list[list.length - 1] : (checked ?? list[0]))?.focus();
  }, [open, items]);

  React.useEffect(() => {
    if (!open) return;
    /** Đóng menu khi bấm ra ngoài. */
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  /** Di chuyển giữa các mục bằng bàn phím. */
  function onMenuKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      list[(index + 1) % list.length]?.focus();
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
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

  /** Mở menu bằng phím mũi tên trên nút. */
  function onButtonKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      openMenu("first");
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenu("last");
    }
  }

  return {
    open,
    setOpen,
    buttonRef,
    menuRef,
    menuId,
    close,
    openMenu,
    onMenuKeyDown,
    onButtonKeyDown,
  };
}
