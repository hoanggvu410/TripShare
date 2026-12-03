"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, ReceiptText, RefreshCw } from "lucide-react";

import { useMessages } from "@/shared/i18n/locale-provider";
import { layoutMessages } from "@/shared/layout/messages";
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

interface PickerTrip {
  id: string;
  name: string;
  destination: string;
}

type LoadState = "idle" | "loading" | "ready" | "empty" | "unauthenticated" | "error";

/** Kiểm tra dữ liệu là một chuyến đi để chọn. */
function isPickerTrip(value: unknown): value is PickerTrip {
  if (typeof value !== "object" || value === null) return false;
  const trip = value as Record<string, unknown>;
  return (
    typeof trip.id === "string" &&
    trip.id.length > 0 &&
    typeof trip.name === "string" &&
    trip.name.length > 0 &&
    typeof trip.destination === "string"
  );
}

/** Danh sách chuyến đi để chọn xem chi phí. */
function ExpenseTripList({
  status,
  trips,
  retry,
}: {
  status: LoadState;
  trips: PickerTrip[];
  retry: () => void;
}) {
  const t = useMessages(layoutMessages).picker;
  if (status === "loading" || status === "idle") {
    return (
      <p role="status" className="py-5 text-sm text-muted-foreground">
        {t.loading}
      </p>
    );
  }

  if (status === "unauthenticated") {
    return (
      <div className="space-y-3 py-4 text-sm">
        <p>{t.signInPrompt}</p>
        {/* Nút Đăng nhập */}
        <Button asChild size="sm">
          <Link href="/login">{t.signIn}</Link>
        </Button>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="space-y-3 py-4 text-sm">
        <p role="alert">{t.error}</p>
        {/* Nút Thử lại */}
        <Button type="button" variant="secondary" size="sm" onClick={retry}>
          <RefreshCw aria-hidden="true" /> {t.retry}
        </Button>
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div className="space-y-3 py-4 text-sm">
        <p>{t.empty}</p>
        {/* Nút Tạo chuyến đi */}
        <Button asChild size="sm">
          <Link href="/trips/new">{t.newTrip}</Link>
        </Button>
      </div>
    );
  }

  return (
    <ul className="max-h-[min(45vh,24rem)] space-y-1 overflow-y-auto" aria-label={t.listLabel}>
      {trips.map((trip) => (
        <li key={trip.id}>
          {/* Link mở chi phí của chuyến đi */}
          <Link
            href={`/trips/${encodeURIComponent(trip.id)}/expenses`}
            className="flex min-h-12 items-center gap-3 rounded-control px-3 py-2 outline-none transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ReceiptText className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block wrap-break-word text-sm font-semibold">{trip.name}</span>
              {trip.destination ? (
                <span className="block truncate text-xs text-muted-foreground">
                  {trip.destination}
                </span>
              ) : null}
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The picker opens a list of trips. `current` is true while the visitor is on a trip's Expenses
 * tab (changed 2026-11-05 at the user's request, replacing UI-01 D4): the tab then looks current
 * like the other navbar items.
 */
/** Chọn chuyến đi để mở phần Chi phí. */
export function ExpenseTripPicker({
  variant = "dialog",
  current = false,
}: {
  variant?: "dialog" | "inline";
  current?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [status, setStatus] = React.useState<LoadState>("idle");
  const [trips, setTrips] = React.useState<PickerTrip[]>([]);
  const [requestVersion, setRequestVersion] = React.useState(0);
  const panelId = React.useId();
  const messages = useMessages(layoutMessages);
  const t = messages.picker;

  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    /** Tải danh sách chuyến đi. */
    async function load() {
      try {
        // Gọi API GET /api/v1/trips: lấy chuyến đi để chọn.
        const response = await fetch("/api/v1/trips", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          setStatus("unauthenticated");
          return;
        }
        if (!response.ok) throw new Error(`Unable to load trips (${response.status})`);
        const body: unknown = await response.json();
        if (!Array.isArray(body) || !body.every(isPickerTrip)) {
          throw new Error("Unexpected trip list response");
        }
        if (controller.signal.aborted) return;
        setTrips(body);
        setStatus(body.length ? "ready" : "empty");
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [open, requestVersion]);

  /** Mở hoặc đóng hộp chọn. */
  const setPickerOpen = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setTrips([]);
      setStatus("loading");
    }
  };
  /** Thử tải lại. */
  const retry = () => {
    setStatus("loading");
    setRequestVersion((current) => current + 1);
  };
  const triggerClass = cn(
    variant === "inline"
      ? "inline-flex min-h-11 w-full items-center justify-between rounded-control px-4 text-sm font-semibold"
      : "inline-flex min-h-11 items-center justify-center rounded-control px-3.5 text-sm font-semibold",
    open && "bg-surface-raised text-foreground",
    !open && !current && "text-secondary-foreground hover:bg-surface-raised hover:text-foreground",
    current &&
      (variant === "inline"
        ? "bg-surface-raised text-foreground"
        : "text-foreground underline decoration-stamp decoration-[3px] underline-offset-[10px]"),
    "shrink-0 cursor-pointer whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  );

  if (variant === "inline") {
    return (
      <div>
        {/* Nút Chi phí (mở danh sách chuyến đi) */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-current={current ? "page" : undefined}
          onClick={() => setPickerOpen(!open)}
          className={triggerClass}
        >
          {messages.nav.expenses}{" "}
          <ChevronDown
            className={cn("transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
        {open ? (
          <div id={panelId} className="mt-2 rounded-control border border-border bg-surface p-3">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">{t.chooseTrip}</p>
            <ExpenseTripList status={status} trips={trips} retry={retry} />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    /* Hộp thoại chọn chuyến đi xem chi phí */
    <Dialog open={open} onOpenChange={setPickerOpen}>
      <DialogTrigger asChild>
        {/* Nút Chi phí */}
        <button type="button" aria-current={current ? "page" : undefined} className={triggerClass}>
          {messages.nav.expenses}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        <ExpenseTripList status={status} trips={trips} retry={retry} />
      </DialogContent>
    </Dialog>
  );
}
