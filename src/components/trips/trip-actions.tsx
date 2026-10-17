"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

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
  async function changeMode() {
    setPending(true);
    setError(undefined);
    try {
      await mutate(`/api/v1/trips/${tripId}/plan-mode`, "PATCH", {
        mode: planMode === "EDIT" ? "VIEW" : "EDIT",
      });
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
      <div className="mt-5 flex flex-wrap gap-3">
        <Button variant="secondary" onClick={changeMode} disabled={pending}>
          Switch to {planMode === "EDIT" ? "view-only" : "collaborative editing"}
        </Button>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="destructive" disabled={pending}>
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
