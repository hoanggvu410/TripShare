"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { cn } from "@/shared/utils";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

async function mutate(path: string, method: string, body?: unknown) {
  const response = await fetch(path, {
    method,
    ...(body
      ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  });
  const payload =
    response.status === 204 ? null : ((await response.json()) as { error?: { message?: string } });
  if (!response.ok) throw new Error(payload?.error?.message ?? "Action failed.");
}

export function TripOwnerActions({
  tripId,
  planMode,
}: {
  tripId: string;
  planMode: "VIEW" | "EDIT";
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function changeMode(mode: "VIEW" | "EDIT") {
    if (mode === planMode) return;
    setPending(true);
    setError(undefined);
    try {
      await mutate(`/api/v1/trips/${tripId}/plan-mode`, "PATCH", { mode });
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action failed.");
    } finally {
      setPending(false);
    }
  }
  async function remove() {
    setPending(true);
    setError(undefined);
    try {
      await mutate(`/api/v1/trips/${tripId}`, "DELETE");
      router.push("/trips");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action failed.");
      setPending(false);
    }
  }
  return (
    <Card>
      <h2 className="font-bold">Trip settings</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Choose how the group edits the plan. The trip owner can always edit.
      </p>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-foreground">
          {error}
        </p>
      ) : null}
      <div
        role="group"
        aria-label="Plan editing"
        className="mt-5 inline-flex flex-wrap gap-1 rounded-full border border-border bg-surface-muted p-1"
      >
        {(
          [
            { mode: "EDIT", label: "Everyone can edit" },
            { mode: "VIEW", label: "View-only" },
          ] as const
        ).map((option) => {
          const current = option.mode === planMode;
          return (
            <button
              key={option.mode}
              type="button"
              aria-pressed={current}
              disabled={pending}
              onClick={() => changeMode(option.mode)}
              className={cn(
                "inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                current
                  ? "bg-primary-fill text-primary-foreground shadow-xs"
                  : "text-secondary-foreground hover:bg-surface-raised hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <div className="mt-6 border-t border-border pt-5">
        <h3 className="text-sm font-semibold">Delete trip</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          Permanently removes the trip for everyone. This cannot be undone.
        </p>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="destructive" disabled={pending} className="mt-3">
              Delete trip
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete this trip?</DialogTitle>
              <DialogDescription>
                The trip, members, places, comments, and itinerary will be permanently deleted.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button variant="destructive" onClick={remove} disabled={pending}>
                {pending ? "Deleting…" : "Delete trip"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Card>
  );
}
