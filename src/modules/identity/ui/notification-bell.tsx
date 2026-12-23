"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, RefreshCw } from "lucide-react";

import {
  notificationHref,
  type NotificationDto,
  type NotificationPageDto,
  NOTIFICATION_TYPES,
} from "@/modules/identity/domain/notification";
import { notificationMessages } from "@/modules/identity/domain/notification-messages";
import { describeNotification } from "@/modules/identity/domain/notification-text";
import { formatTimestamp } from "@/shared/i18n/format";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { cn } from "@/shared/utils";

type ListStatus = "idle" | "loading" | "ready" | "error";

/** Kiểm tra phản hồi là một trang thông báo hợp lệ. */
function isNotificationPage(value: unknown): value is NotificationPageDto {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Record<string, unknown>;
  return (
    Array.isArray(page.items) &&
    page.items.every(
      (item: unknown) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).id === "string" &&
        (NOTIFICATION_TYPES as readonly unknown[]).includes((item as Record<string, unknown>).type),
    ) &&
    (page.nextCursor === null || typeof page.nextCursor === "string") &&
    typeof page.unreadCount === "number"
  );
}

/** Đọc số chưa đọc từ phản hồi; sai dạng thì trả null. */
function unreadFrom(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return null;
  const count = (value as Record<string, unknown>).unreadCount;
  return typeof count === "number" && count >= 0 ? count : null;
}

/** Gửi yêu cầu đánh dấu đã đọc; trả về số chưa đọc còn lại hoặc null nếu lỗi. */
async function postRead(body: { ids: string[] } | { all: true }): Promise<number | null> {
  try {
    // Gọi API POST /api/v1/notifications/read: đánh dấu thông báo đã đọc.
    const response = await fetch("/api/v1/notifications/read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
    if (!response.ok) return null;
    return unreadFrom(await response.json());
  } catch {
    return null;
  }
}

interface BellState {
  unread: number;
  /** The session ended (401): the bell disappears. */
  hidden: boolean;
}

// The navbar renders a desktop and a mobile bell; they share one count and one request.
let bellState: BellState = { unread: 0, hidden: false };
let countRequest: Promise<void> | null = null;
const bellListeners = new Set<() => void>();

/** Đổi trạng thái chuông dùng chung và báo cho các chuông đang hiện. */
function setBellState(next: Partial<BellState>) {
  bellState = { ...bellState, ...next };
  for (const listener of bellListeners) listener();
}

/** Đăng ký nghe thay đổi của trạng thái chuông. */
function subscribeBell(listener: () => void) {
  bellListeners.add(listener);
  return () => {
    bellListeners.delete(listener);
  };
}

/** Lấy trạng thái chuông hiện tại. */
function readBellState() {
  return bellState;
}

const SERVER_BELL_STATE: BellState = { unread: 0, hidden: false };

/** Trạng thái chuông khi render ở server. */
function readServerBellState() {
  return SERVER_BELL_STATE;
}

/** Tải số thông báo chưa đọc; các lần gọi cùng lúc dùng chung một request. */
function refreshUnreadCount(): Promise<void> {
  countRequest ??= (async () => {
    try {
      // Gọi API GET /api/v1/notifications/unread-count: số thông báo chưa đọc.
      const response = await fetch("/api/v1/notifications/unread-count", { cache: "no-store" });
      if (response.status === 401) {
        setBellState({ hidden: true });
        return;
      }
      if (!response.ok) return;
      const count = unreadFrom(await response.json());
      if (count !== null) setBellState({ unread: count, hidden: false });
    } catch {
      // The bell keeps its last count; the next visit tries again.
    } finally {
      countRequest = null;
    }
  })();
  return countRequest;
}

/** Test-only: forget the shared state between tests. */
/** Xóa trạng thái chuông dùng chung (chỉ cho test). */
export function resetNotificationBellForTests() {
  bellState = { unread: 0, hidden: false };
  countRequest = null;
}

/**
 * Plan 40 K3: the bell asks for the unread count once on load and again when the tab comes back
 * (K-D7, no polling); opening it loads the newest page. Rendered only for a signed-in viewer; a
 * 401 hides it (the session ended).
 */
/** Chuông thông báo trên thanh điều hướng. */
export function NotificationBell({ className }: { className?: string }) {
  const t = useMessages(notificationMessages);
  const locale = useLocale();
  const { unread, hidden } = React.useSyncExternalStore(
    subscribeBell,
    readBellState,
    readServerBellState,
  );
  const [open, setOpen] = React.useState(false);
  const [status, setStatus] = React.useState<ListStatus>("idle");
  const [items, setItems] = React.useState<NotificationDto[]>([]);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);

  /** Tải một trang thông báo (trang đầu khi không có con trỏ). */
  const loadPage = React.useCallback(async (cursor: string | null) => {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    // Gọi API GET /api/v1/notifications: một trang thông báo.
    const response = await fetch(`/api/v1/notifications${query}`, { cache: "no-store" });
    if (response.status === 401) {
      setBellState({ hidden: true });
      throw new Error("signed out");
    }
    if (!response.ok) throw new Error(`notifications ${response.status}`);
    const body: unknown = await response.json();
    if (!isNotificationPage(body)) throw new Error("Unexpected notification page");
    return body;
  }, []);

  /** Tải lại trang đầu của danh sách. */
  const reloadList = React.useCallback(async () => {
    setStatus("loading");
    try {
      const page = await loadPage(null);
      setItems(page.items);
      setNextCursor(page.nextCursor);
      setBellState({ unread: page.unreadCount });
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [loadPage]);

  React.useEffect(() => {
    void refreshUnreadCount();
    /** Hỏi lại khi người dùng quay lại tab. */
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshUnreadCount();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  /** Mở hoặc đóng hộp thông báo. */
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void reloadList();
  };

  /** Tải thêm thông báo cũ hơn. */
  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await loadPage(nextCursor);
      setItems((current) => [
        ...current,
        ...page.items.filter((item) => !current.some((known) => known.id === item.id)),
      ]);
      setNextCursor(page.nextCursor);
      setBellState({ unread: page.unreadCount });
    } catch {
      setStatus("error");
    } finally {
      setLoadingMore(false);
    }
  };

  /** Đánh dấu tất cả đã đọc. */
  const markAllRead = async () => {
    const previous = items;
    setItems((current) => current.map((item) => ({ ...item, read: true })));
    setBellState({ unread: 0 });
    const remaining = await postRead({ all: true });
    if (remaining === null) {
      setItems(previous);
      void refreshUnreadCount();
      return;
    }
    setBellState({ unread: remaining });
  };

  /** Bấm một thông báo: đánh dấu đã đọc rồi mở trang liên quan. */
  const openItem = (item: NotificationDto) => {
    setOpen(false);
    if (item.read) return;
    setItems((current) =>
      current.map((known) => (known.id === item.id ? { ...known, read: true } : known)),
    );
    setBellState({ unread: Math.max(0, bellState.unread - 1) });
    void postRead({ ids: [item.id] });
  };

  if (hidden) return null;
  const badge = unread > 99 ? "99+" : String(unread);

  return (
    /* Hộp thoại thông báo */
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {/* Nút chuông thông báo */}
        <button
          type="button"
          aria-label={t.bell(unread)}
          className={cn(
            "relative inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <Bell size={18} aria-hidden="true" />
          {unread > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary-fill px-1 text-[0.6875rem] font-bold leading-5 text-primary-foreground tabular-nums"
            >
              {badge}
            </span>
          ) : null}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        {status === "loading" || status === "idle" ? (
          <p role="status" className="py-5 text-sm text-muted-foreground">
            {t.loading}
          </p>
        ) : status === "error" ? (
          <div className="space-y-3 py-4 text-sm">
            <p role="alert">{t.error}</p>
            {/* Nút Thử lại */}
            <Button type="button" variant="secondary" size="sm" onClick={() => void reloadList()}>
              <RefreshCw aria-hidden="true" /> {t.retry}
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="py-5 text-sm text-muted-foreground">{t.empty}</p>
        ) : (
          <div className="space-y-3">
            {unread > 0 ? (
              /* Nút Đánh dấu tất cả đã đọc */
              <Button type="button" variant="ghost" size="sm" onClick={() => void markAllRead()}>
                {t.markAllRead}
              </Button>
            ) : null}
            <ul className="max-h-[min(55vh,28rem)] space-y-1 overflow-y-auto" aria-label={t.title}>
              {items.map((item) => (
                <li key={item.id}>
                  {/* Link mở trang của thông báo */}
                  <Link
                    href={notificationHref(item)}
                    onClick={() => openItem(item)}
                    className={cn(
                      "flex gap-3 rounded-control px-3 py-2.5 text-sm outline-none transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring",
                      !item.read && "bg-surface-raised",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        item.read ? "bg-transparent" : "bg-primary",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      {!item.read ? <span className="sr-only">{t.unread}: </span> : null}
                      <span className={cn("block wrap-break-word", !item.read && "font-semibold")}>
                        {describeNotification(item, t, locale)}
                      </span>
                      <time
                        dateTime={item.createdAt}
                        className="mt-0.5 block text-xs text-muted-foreground"
                      >
                        {formatTimestamp(locale, item.createdAt, "datetime")}
                      </time>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {nextCursor ? (
              /* Nút Xem thêm */
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={loadingMore}
                onClick={() => void loadMore()}
              >
                {t.loadMore}
              </Button>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
