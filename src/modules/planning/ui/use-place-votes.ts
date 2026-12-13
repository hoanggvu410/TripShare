"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  togglePlaceVote,
  type PlaceVoteSummary,
  type PlaceVotesDto,
} from "@/modules/planning/domain/place-vote";

/** Kiểm tra dữ liệu trả về đúng dạng phiếu bầu. */
function isPlaceVotes(value: unknown): value is PlaceVotesDto {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every(
    (entry) =>
      entry !== null &&
      typeof entry === "object" &&
      typeof (entry as PlaceVoteSummary).count === "number" &&
      typeof (entry as PlaceVoteSummary).mine === "boolean",
  );
}

// Plan 40 K-D4: no realtime. Votes load on mount, when the tab becomes visible again and after
// the viewer's own vote (optimistic, rolled back if the server refuses).
/** Tải và đổi phiếu bầu địa điểm của chuyến đi. */
export function usePlaceVotes(tripId: string, currentUserId: string, onError: () => void) {
  const [votes, setVotes] = useState<PlaceVotesDto>({});
  const pending = useRef(new Set<string>());

  /** Tải lại phiếu bầu từ server. */
  const reload = useCallback(async () => {
    try {
      // Gọi API GET /api/v1/trips/{tripId}/places/votes: lấy phiếu bầu.
      const response = await fetch(`/api/v1/trips/${tripId}/places/votes`, { cache: "no-store" });
      if (!response.ok) return;
      const body: unknown = await response.json();
      if (isPlaceVotes(body) && pending.current.size === 0) setVotes(body);
    } catch {
      // Offline or a transient error: keep what is shown; the next focus tries again.
    }
  }, [tripId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void reload(), 0);
    /** Tải lại khi người dùng quay lại tab. */
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  /** Thích hoặc bỏ thích một địa điểm. */
  const toggle = useCallback(
    async (placeId: string, vote: boolean) => {
      if (pending.current.has(placeId)) return;
      pending.current.add(placeId);
      let before: PlaceVotesDto = {};
      setVotes((current) => {
        before = current;
        return togglePlaceVote(current, placeId, currentUserId, vote);
      });
      try {
        // Gọi API PUT|DELETE /api/v1/trips/{tripId}/places/{placeId}/vote: thích hoặc bỏ thích.
        const response = await fetch(`/api/v1/trips/${tripId}/places/${placeId}/vote`, {
          method: vote ? "PUT" : "DELETE",
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const summary = (await response.json()) as PlaceVoteSummary;
        setVotes((current) => {
          const next = { ...current };
          if (summary.count > 0) next[placeId] = summary;
          else delete next[placeId];
          return next;
        });
      } catch {
        setVotes(before);
        onError();
      } finally {
        pending.current.delete(placeId);
      }
    },
    [currentUserId, onError, tripId],
  );

  return { votes, toggle, reload };
}
