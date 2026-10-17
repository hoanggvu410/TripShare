"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, ReceiptText, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface PickerTrip {
  id: string;
  name: string;
  destination: string;
}

type LoadState = "idle" | "loading" | "ready" | "empty" | "unauthenticated" | "error";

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

function ExpenseTripList({
  status,
  trips,
  retry,
}: {
  status: LoadState;
  trips: PickerTrip[];
  retry: () => void;
}) {
  if (status === "loading" || status === "idle") {
    return (
      <p role="status" className="py-5 text-sm text-muted-foreground">
        Loading trips…
      </p>
    );
  }

  if (status === "unauthenticated") {
    return (
      <div className="space-y-3 py-4 text-sm">
        <p>Sign in to see expenses for your trips.</p>
        <Button asChild size="sm">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="space-y-3 py-4 text-sm">
        <p role="alert">Could not load your trips. Please try again.</p>
        <Button type="button" variant="secondary" size="sm" onClick={retry}>
          <RefreshCw aria-hidden="true" /> Try again
        </Button>
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div className="space-y-3 py-4 text-sm">
        <p>You do not have any trips yet.</p>
        <Button asChild size="sm">
          <Link href="/trips/new">New Trip</Link>
        </Button>
      </div>
    );
  }

  return (
    <ul
      className="max-h-[min(45vh,24rem)] space-y-1 overflow-y-auto"
      aria-label="Choose a trip to view expenses"
    >
      {trips.map((trip) => (
        <li key={trip.id}>
          <Link
            href={`/trips/${encodeURIComponent(trip.id)}/expenses`}
            className="flex min-h-12 items-center gap-3 rounded-control px-3 py-2 outline-none transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ReceiptText className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold">{trip.name}</span>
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

export function ExpenseTripPicker({
  active = false,
  variant = "dialog",
}: {
  active?: boolean;
  variant?: "dialog" | "inline";
}) {
  const [open, setOpen] = React.useState(false);
  const [status, setStatus] = React.useState<LoadState>("idle");
  const [trips, setTrips] = React.useState<PickerTrip[]>([]);
  const [requestVersion, setRequestVersion] = React.useState(0);
  const panelId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      try {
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

  const setPickerOpen = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setTrips([]);
      setStatus("loading");
    }
  };
  const retry = () => {
    setStatus("loading");
    setRequestVersion((current) => current + 1);
  };
  const selected = active || open;
  const triggerClass = cn(
    variant === "inline"
      ? "inline-flex min-h-11 w-full items-center justify-between rounded-control px-4 text-sm font-semibold"
      : "inline-flex min-h-10 items-center justify-center rounded-full px-4 text-sm font-medium",
    selected
      ? "bg-primary-fill text-primary-foreground shadow-xs hover:text-primary-foreground"
      : "text-secondary-foreground hover:bg-surface-raised hover:text-foreground",
    "shrink-0 cursor-pointer whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface-muted",
  );

  if (variant === "inline") {
    return (
      <div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-current={active ? "page" : undefined}
          onClick={() => setPickerOpen(!open)}
          className={triggerClass}
        >
          Expenses{" "}
          <ChevronDown
            className={cn("transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
        {open ? (
          <div id={panelId} className="mt-2 rounded-control border border-border bg-surface p-3">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Choose a trip</p>
            <ExpenseTripList status={status} trips={trips} retry={retry} />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setPickerOpen}>
      <DialogTrigger asChild>
        <button type="button" aria-current={active ? "page" : undefined} className={triggerClass}>
          Expenses
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trip expenses</DialogTitle>
          <DialogDescription>Choose one of your trips to view its expenses.</DialogDescription>
        </DialogHeader>
        <ExpenseTripList status={status} trips={trips} retry={retry} />
      </DialogContent>
    </Dialog>
  );
}
