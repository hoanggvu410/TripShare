"use client";

import { useEffect } from "react";
import type * as Y from "yjs";

export type SyncState = "saved" | "saving" | "delayed";

export function SyncHintController({
  document,
  tripId,
  onState,
}: {
  document: Y.Doc;
  tripId: string;
  onState: (state: SyncState) => void;
}) {
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let dirty = false;

    async function sendHint() {
      if (!active) return;
      if (inFlight) {
        dirty = true;
        return;
      }
      inFlight = true;
      dirty = false;
      onState("saving");
      try {
        const response = await fetch(`/api/v1/trips/${encodeURIComponent(tripId)}/itinerary-sync`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        if (!response.ok) throw new Error("Plan persistence is delayed.");
        if (active) onState("saved");
      } catch {
        if (active) onState("delayed");
      } finally {
        inFlight = false;
        if (active && dirty) schedule();
      }
    }

    function schedule() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void sendHint(), 2_000);
    }

    const listener = () => schedule();
    document.on("update", listener);
    // Catch up an acknowledged provider update after reconnect/initial sync.
    void sendHint();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      document.off("update", listener);
    };
  }, [document, onState, tripId]);

  return null;
}
