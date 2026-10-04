"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@liveblocks/client";
import { getYjsProviderForRoom } from "@liveblocks/yjs";
import * as Y from "yjs";

import { CollaborativePlanWorkspace } from "@/components/plan/collaborative-plan-workspace";
import { SyncHintController, type SyncState } from "@/components/plan/sync-hint-controller";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { PlaceDto } from "@/domain/plan/dto";
import { decodePlanSnapshot, type PlanDocumentSnapshot } from "@/domain/plan/yjs-document";

interface ConnectedPlan {
  document: Y.Doc;
  snapshot: PlanDocumentSnapshot;
  canWrite: boolean;
  onlineCount: number;
}

export function RealtimePlanBoundary({ tripId, places }: { tripId: string; places: PlaceDto[] }) {
  const [generation, setGeneration] = useState(0);
  const [connected, setConnected] = useState<ConnectedPlan | null>(null);
  const [connectionStatus, setConnectionStatus] = useState("Connecting…");
  const [syncState, setSyncState] = useState<SyncState>("saved");
  const [uncertainEdits, setUncertainEdits] = useState(false);
  const onSyncState = useCallback((state: SyncState) => setSyncState(state), []);

  useEffect(() => {
    let active = true;
    const roomId = `trip:${tripId}`;
    let disposeRoom: (() => void) | undefined;
    const fetchAuthorization = async () => {
      const response = await fetch(`/api/v1/trips/${encodeURIComponent(tripId)}/realtime-auth`, {
        method: "POST",
      });
      if (!response.ok) throw new Error(`Realtime authorization failed: ${response.status}`);
      return (await response.json()) as { token: string };
    };

    async function connect() {
      try {
        // Bootstrap and validate the canonical room before entering it. The
        // first provider authorization then uses this freshly issued token;
        // subsequent authorizations always recheck server-side permissions.
        const initialAuthorization = await fetchAuthorization();
        if (!active) return;
        let firstAuthorization: { token: string } | undefined = initialAuthorization;
        const client = createClient({
          authEndpoint: async (requestedRoom) => {
            if (requestedRoom !== roomId) return { error: "forbidden", reason: "Unexpected room." };
            if (firstAuthorization) {
              const authorization = firstAuthorization;
              firstAuthorization = undefined;
              return authorization;
            }
            try {
              return await fetchAuthorization();
            } catch {
              return { error: "forbidden", reason: "Realtime authorization failed." };
            }
          },
          throttle: 100,
        });
        const { room, leave } = client.enterRoom(roomId, { initialPresence: {} });
        const provider = getYjsProviderForRoom(room);
        const document = provider.getYDoc();
        const onUpdate = () => {
          if (!active || !provider.synced) return;
          try {
            const snapshot = decodePlanSnapshot(Y.encodeStateAsUpdate(document));
            setConnected((current) =>
              current
                ? { ...current, snapshot, document, canWrite: room.getSelf()?.canWrite === true }
                : current,
            );
          } catch {
            setConnectionStatus("The collaborative Plan is invalid.");
          }
        };
        document.on("update", onUpdate);
        const unsubscribeStatus = room.subscribe("status", (status) => {
          if (!active) return;
          setConnectionStatus(status === "connected" ? "Connected" : "Reconnecting…");
          if (status !== "connected") setConnected(null);
        });
        const unsubscribeError = room.subscribe("error", (error) => {
          if (!active) return;
          if (error.context.code === 4006) {
            setUncertainEdits(true);
            setConnectionStatus("Reconnecting to the latest plan…");
            setConnected(null);
            setGeneration((value) => value + 1);
          } else if (error.context.code === 4001) {
            setConnectionStatus("Access to this Trip was removed.");
            setConnected(null);
          } else {
            setConnectionStatus("Realtime connection needs attention.");
            setConnected(null);
          }
        });
        const interval = setInterval(() => {
          if (!active || !provider.synced || room.getStatus() !== "connected") return;
          try {
            const snapshot = decodePlanSnapshot(Y.encodeStateAsUpdate(document));
            setConnected((current) => {
              const canWrite = room.getSelf()?.canWrite === true;
              const onlineCount = room.getOthers().length + 1;
              if (
                current?.document === document &&
                current.canWrite === canWrite &&
                current.onlineCount === onlineCount
              ) {
                return current;
              }
              return { document, snapshot, canWrite, onlineCount };
            });
          } catch {
            setConnectionStatus("The collaborative Plan is invalid.");
          }
        }, 250);
        disposeRoom = () => {
          clearInterval(interval);
          document.off("update", onUpdate);
          unsubscribeStatus();
          unsubscribeError();
          provider.destroy();
          leave();
        };
      } catch {
        if (active) setConnectionStatus("Realtime connection needs attention.");
      }
    }
    void connect();

    return () => {
      active = false;
      disposeRoom?.();
    };
  }, [generation, tripId]);

  return (
    <div>
      <div
        className="mt-5 flex flex-wrap items-center gap-2 text-xs"
        role="status"
        aria-live="polite"
      >
        <Badge variant={connected ? "primary" : "yellow"}>{connectionStatus}</Badge>
        {connected ? <Badge variant="outline">{connected.onlineCount} online</Badge> : null}
        {connected ? (
          <Badge variant={syncState === "delayed" ? "coral" : "outline"}>
            {syncState === "saved"
              ? "Saved"
              : syncState === "saving"
                ? "Syncing changes…"
                : "Saving delayed"}
          </Badge>
        ) : null}
        {syncState === "delayed" && connected ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setGeneration((value) => value + 1)}
          >
            Retry sync
          </Button>
        ) : null}
      </div>
      {uncertainEdits ? (
        <p className="mt-3 rounded-control border border-yellow/35 bg-yellow-soft p-3 text-sm">
          Reconnected after a permission change. Local edits that were not acknowledged may need to
          be retried.
        </p>
      ) : null}
      {connected ? (
        <>
          <SyncHintController document={connected.document} tripId={tripId} onState={onSyncState} />
          <CollaborativePlanWorkspace
            document={connected.document}
            snapshot={connected.snapshot}
            places={places}
            canWrite={connected.canWrite}
          />
        </>
      ) : (
        <Card
          variant="muted"
          className="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
        >
          <span>{connectionStatus}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setGeneration((value) => value + 1)}
          >
            Retry connection
          </Button>
        </Card>
      )}
    </div>
  );
}
