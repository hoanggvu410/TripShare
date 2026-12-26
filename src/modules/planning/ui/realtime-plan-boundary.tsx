"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@liveblocks/client";
import { getYjsProviderForRoom } from "@liveblocks/yjs";
import * as Y from "yjs";

import {
  CollaborativePlanWorkspace,
  type PendingPlaceAddition,
} from "@/modules/planning/ui/collaborative-plan-workspace";
import { SyncHintController, type SyncState } from "@/modules/planning/ui/sync-hint-controller";
import { planningMessages, type RealtimeStatus } from "@/modules/planning/ui/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import type { ItineraryDto, PlaceDto } from "@/modules/planning/domain/dto";
import { buildPlanPreview } from "@/modules/planning/ui/plan-preview";
import { createPlanSession } from "@/modules/planning/ui/plan-session";
import {
  decodePlanSnapshot,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";

interface ConnectedPlan {
  document: Y.Doc;
  snapshot: PlanDocumentSnapshot;
  canWrite: boolean;
  onlineCount: number;
}

export const SLOW_CONNECT_MS = 10_000;

// Statuses that mean a connection attempt is still running (failures and lost access are not).
const IN_PROGRESS_STATUSES = new Set<RealtimeStatus>([
  "connecting",
  "reconnecting",
  "loadingLatest",
]);

/** Khung chờ khi lịch trình đang tải. */
function PlanDaysSkeleton() {
  return (
    <div className="mt-5 space-y-4" aria-hidden="true" data-testid="plan-days-skeleton">
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-14 w-32 shrink-0 animate-pulse rounded-control bg-surface-muted motion-reduce:animate-none"
          />
        ))}
      </div>
      {Array.from({ length: 2 }, (_, index) => (
        <div
          key={index}
          className="h-36 animate-pulse rounded-card bg-surface-muted motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

/** Kết nối phòng cộng tác thời gian thực và hiển thị lịch trình. */
export function RealtimePlanBoundary({
  tripId,
  places,
  initialItinerary = null,
  onPlaceSelect,
  onRouteChange,
  onRequestNewPlace,
  pendingAddition = null,
  onPendingAdditionHandled,
}: {
  tripId: string;
  places: PlaceDto[];
  /** Plan 36 G3, G-D7: shown read-only instead of the skeleton until realtime connects. */
  initialItinerary?: ItineraryDto | null;
  onPlaceSelect: (placeId: string) => void;
  onRouteChange: (placeIds: string[]) => void;
  /** Plan 38 I-D10: "Add a new place…" from a day's picker or a stop's Edit form. */
  onRequestNewPlace?: (dayId: string, itemId?: string) => void;
  /** A place created for that request; only the live, connected plan acts on it. */
  pendingAddition?: PendingPlaceAddition | null;
  onPendingAdditionHandled?: () => void;
}) {
  const t = useMessages(planningMessages).realtime;
  const [generation, setGeneration] = useState(0);
  const preview = useMemo(() => buildPlanPreview(initialItinerary), [initialItinerary]);
  const [session] = useState(createPlanSession);
  const [connected, setConnected] = useState<ConnectedPlan | null>(null);
  const lastKnown = useRef<ConnectedPlan | null>(null);
  const [stale, setStale] = useState<ConnectedPlan | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<RealtimeStatus>("connecting");
  const [syncState, setSyncState] = useState<SyncState>("saved");
  const [uncertainEdits, setUncertainEdits] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  /** Cập nhật trạng thái đồng bộ. */
  const onSyncState = useCallback((state: SyncState) => setSyncState(state), []);
  const [slowGeneration, setSlowGeneration] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlowGeneration(generation), SLOW_CONNECT_MS);
    return () => window.clearTimeout(timer);
  }, [generation]);

  useEffect(() => {
    /** Cập nhật trạng thái mất mạng. */
    const updateOnline = () => setIsOffline(!navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const roomId = `trip:${tripId}`;
    let disposeRoom: (() => void) | undefined;
    /** Xin token vào phòng từ server. */
    const fetchAuthorization = async () => {
      // Gọi API POST /api/v1/trips/{tripId}/realtime-auth: xin quyền vào phòng thời gian thực.
      const response = await fetch(`/api/v1/trips/${encodeURIComponent(tripId)}/realtime-auth`, {
        method: "POST",
      });
      if (!response.ok) throw new Error(`Realtime authorization failed: ${response.status}`);
      return (await response.json()) as { token: string };
    };

    /** Kết nối vào phòng Liveblocks. */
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
        /** Đọc lại lịch trình khi tài liệu thay đổi. */
        const onUpdate = () => {
          if (!active || !provider.synced) return;
          try {
            const snapshot = decodePlanSnapshot(Y.encodeStateAsUpdate(document));
            if (lastKnown.current?.document === document) {
              lastKnown.current = { ...lastKnown.current, snapshot };
            }
            setConnected((current) =>
              current
                ? { ...current, snapshot, document, canWrite: room.getSelf()?.canWrite === true }
                : current,
            );
          } catch {
            setConnectionStatus("loadFailed");
          }
        };
        document.on("update", onUpdate);
        const unsubscribeStatus = room.subscribe("status", (status) => {
          if (!active) return;
          setConnectionStatus(status === "connected" ? "connected" : "reconnecting");
          if (status !== "connected") {
            setStale(lastKnown.current);
            setConnected(null);
          }
        });
        const unsubscribeError = room.subscribe("error", (error) => {
          if (!active) return;
          if (error.context.code === 4006) {
            setUncertainEdits(true);
            setConnectionStatus("loadingLatest");
            lastKnown.current = null;
            setStale(null);
            setConnected(null);
            setGeneration((value) => value + 1);
          } else if (error.context.code === 4001) {
            setConnectionStatus("noAccess");
            lastKnown.current = null;
            setStale(null);
            setConnected(null);
          } else {
            setConnectionStatus("interrupted");
            setStale(lastKnown.current);
            setConnected(null);
          }
        });
        const interval = setInterval(() => {
          if (!active || !provider.synced || room.getStatus() !== "connected") return;
          try {
            const snapshot = decodePlanSnapshot(Y.encodeStateAsUpdate(document));
            const canWrite = room.getSelf()?.canWrite === true;
            const onlineCount = room.getOthers().length + 1;
            lastKnown.current = { document, snapshot, canWrite, onlineCount };
            setStale(null);
            setConnected((current) => {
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
            setConnectionStatus("loadFailed");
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
        if (active) setConnectionStatus("interrupted");
      }
    }
    void connect();

    return () => {
      active = false;
      disposeRoom?.();
    };
  }, [generation, tripId]);

  // While an attempt is in progress and there is no plan to show yet, the badge is the only status
  // and a skeleton holds the itinerary area. Reconnect appears after a failure, when an older plan
  // is shown, or when the attempt is slow (for example a network that blocks the realtime socket).
  // "Connected" without a plan still counts: the provider fetches the document until it syncs.
  const attemptInProgress =
    IN_PROGRESS_STATUSES.has(connectionStatus) || (connectionStatus === "connected" && !connected);
  const waitingForFirstPlan = !connected && !stale && !isOffline && attemptInProgress;
  const slowConnect = slowGeneration === generation;
  /** Kết nối lại phòng. */
  const reconnect = () => {
    setConnectionStatus("connecting");
    setGeneration((value) => value + 1);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 text-xs" role="status" aria-live="polite">
        <Badge variant={connected && !isOffline ? "primary" : "yellow"}>
          {isOffline ? t.offline : t.status[connectionStatus]}
        </Badge>
        {connected ? <Badge variant="outline">{t.online(connected.onlineCount)}</Badge> : null}
        {connected && !isOffline ? (
          <Badge variant={syncState === "delayed" ? "coral" : "outline"}>
            {syncState === "saved" ? t.saved : syncState === "saving" ? t.syncing : t.savingSlowly}
          </Badge>
        ) : null}
        {syncState === "delayed" && connected && !isOffline ? (
          /* Nút Thử đồng bộ lại */
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setGeneration((value) => value + 1)}
          >
            {t.retrySync}
          </Button>
        ) : null}
        {!connected && (!waitingForFirstPlan || slowConnect) ? (
          /* Nút Kết nối lại */
          <Button type="button" size="sm" variant="outline" onClick={reconnect}>
            {t.reconnect}
          </Button>
        ) : null}
      </div>
      {uncertainEdits ? (
        <p className="mt-3 rounded-control border border-yellow/35 bg-yellow-soft p-3 text-sm">
          {t.accessChanged}
        </p>
      ) : null}
      {connected ? (
        <>
          <SyncHintController document={connected.document} tripId={tripId} onState={onSyncState} />
          <CollaborativePlanWorkspace
            document={connected.document}
            snapshot={connected.snapshot}
            places={places}
            canWrite={connected.canWrite && !isOffline}
            onPlaceSelect={onPlaceSelect}
            onRouteChange={onRouteChange}
            onRequestNewPlace={onRequestNewPlace}
            pendingAddition={pendingAddition}
            onPendingAdditionHandled={onPendingAdditionHandled}
            session={session}
          />
        </>
      ) : (
        <>
          {waitingForFirstPlan && preview ? (
            <>
              <p className="mt-3 text-sm text-muted-foreground">{t.showingSaved}</p>
              <CollaborativePlanWorkspace
                document={preview.document}
                snapshot={preview.snapshot}
                places={places}
                canWrite={false}
                onPlaceSelect={onPlaceSelect}
                onRouteChange={onRouteChange}
              />
            </>
          ) : waitingForFirstPlan ? (
            <PlanDaysSkeleton />
          ) : null}
          {isOffline && stale ? (
            <Card variant="muted" className="mt-4 text-sm text-muted-foreground">
              {t.staleNote}
            </Card>
          ) : null}
          {stale ? (
            <CollaborativePlanWorkspace
              document={stale.document}
              snapshot={stale.snapshot}
              places={places}
              canWrite={false}
              onPlaceSelect={onPlaceSelect}
              onRouteChange={onRouteChange}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
