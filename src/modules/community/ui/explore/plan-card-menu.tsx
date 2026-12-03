"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, MoreHorizontal, Share2 } from "lucide-react";

import { ControlledClonePlanDialog } from "@/modules/community/ui/detail/clone-plan-dialog";
import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { cn } from "@/shared/utils";

export interface PlanCardMenuProps {
  publicPlanId: string;
  title: string;
  destination: string;
  durationDays: number;
  isAuthenticated: boolean;
  className?: string;
}

type ShareStatus = "copied" | "failed" | null;

/**
 * "⋯" menu on an Explore card (M9-F7 C1): Share (Web Share API, else copy the link) and Clone
 * (the clone dialog when signed in, else login with a callback to the plan). WAI-ARIA menu button.
 */
/** Menu ba chấm trên thẻ plan (chia sẻ, sao chép). */
export function PlanCardMenu({
  publicPlanId,
  title,
  destination,
  durationDays,
  isAuthenticated,
  className,
}: PlanCardMenuProps) {
  const router = useRouter();
  const t = useMessages(exploreMessages).cardMenu;
  const [open, setOpen] = React.useState(false);
  const [cloneOpen, setCloneOpen] = React.useState(false);
  const [shareStatus, setShareStatus] = React.useState<ShareStatus>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const menuId = React.useId();
  const planPath = `/plans/${encodeURIComponent(publicPlanId)}`;

  /** Lấy các mục trong menu. */
  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

  /** Đóng menu. */
  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  const focusOnOpen = React.useRef<"first" | "last">("first");

  /** Mở menu và đưa focus vào mục đầu hoặc cuối. */
  function openMenu(focus: "first" | "last" = "first") {
    focusOnOpen.current = focus;
    setOpen(true);
  }

  React.useEffect(() => {
    if (!open) return;
    const list = items();
    (focusOnOpen.current === "first" ? list[0] : list[list.length - 1])?.focus();
  }, [open]);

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

  React.useEffect(() => {
    if (!shareStatus) return;
    const timer = window.setTimeout(() => setShareStatus(null), 2500);
    return () => window.clearTimeout(timer);
  }, [shareStatus]);

  /** Điều khiển menu bằng bàn phím. */
  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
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

  /** Chia sẻ link plan. */
  async function share() {
    close();
    const url = new URL(planPath, window.location.origin).toString();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("copied");
    } catch {
      setShareStatus("failed");
    }
  }

  /** Sao chép plan, chưa đăng nhập thì chuyển sang đăng nhập. */
  function clone() {
    close(false);
    if (!isAuthenticated) {
      router.push(`/login?callbackUrl=${encodeURIComponent(planPath)}`);
      return;
    }
    setCloneOpen(true);
  }

  return (
    <div className={cn("relative", className)}>
      {/* Nút ba chấm */}
      <button
        ref={buttonRef}
        type="button"
        aria-label={t.more(title)}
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
        className="flex size-10 items-center justify-center rounded-xl bg-board/60 text-white outline-none transition-colors hover:bg-board/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <MoreHorizontal aria-hidden="true" className="size-5" />
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={t.actions(title)}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-12 z-20 min-w-48 overflow-hidden rounded-control bg-surface p-1.5 text-[0.9375rem] shadow-elevated"
        >
          {/* Nút Chia sẻ */}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={share}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-[0.625rem] px-3 text-left font-semibold outline-none hover:bg-surface-muted focus-visible:bg-surface-muted"
          >
            <Share2 aria-hidden="true" className="size-4" />
            {t.share}
          </button>
          {/* Nút Sao chép plan */}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={clone}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-[0.625rem] px-3 text-left font-semibold outline-none hover:bg-surface-muted focus-visible:bg-surface-muted"
          >
            <Copy aria-hidden="true" className="size-4" />
            {t.clone}
          </button>
        </div>
      ) : null}
      <span role="status" className="sr-only">
        {shareStatus === "copied" ? t.copied : shareStatus === "failed" ? t.copyFailed : ""}
      </span>
      {shareStatus ? (
        <span
          aria-hidden="true"
          className="absolute right-0 top-11 z-20 whitespace-nowrap rounded-control bg-foreground px-2.5 py-1 text-xs font-semibold text-background shadow-elevated"
        >
          {shareStatus === "copied" ? t.copied : t.copyFailed}
        </span>
      ) : null}
      {isAuthenticated ? (
        /* Hộp thoại sao chép plan */
        <ControlledClonePlanDialog
          publicPlanId={publicPlanId}
          title={title}
          destination={destination}
          durationDays={durationDays}
          open={cloneOpen}
          onOpenChange={setCloneOpen}
        />
      ) : null}
    </div>
  );
}
