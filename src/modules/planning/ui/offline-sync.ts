// Offline copy refresh (backlog "offline: background refresh"). A trip saved for offline use is
// refreshed quietly whenever the person opens that trip with a network, so the copy they read on
// the road is the latest plan they have seen. A trip they can no longer open is removed.
import {
  offlineItineraryKey,
  parseOfflineItinerary,
  type OfflineItinerary,
} from "@/modules/planning/domain/offline-itinerary";
import {
  deleteOfflineRecord,
  getOfflineRecord,
  offlineStoreSupported,
  putOfflineRecord,
} from "@/shared/offline/offline-store";
import { prepareOfflineShell } from "@/shared/offline/offline-worker";

/** A copy younger than this is not fetched again (several tabs, quick navigation). */
export const OFFLINE_REFRESH_AFTER_MS = 5 * 60 * 1000;
/** Window event sent after the copy of a trip changed: detail `{ tripId, savedAt | null }`. */
export const OFFLINE_UPDATED_EVENT = "tripshare:offline-updated";

export type OfflineFetchResult =
  | { kind: "ok"; itinerary: OfflineItinerary }
  /** 403/404: not a member any more, or the trip is gone. */
  | { kind: "gone" }
  | { kind: "failed" };

/** Tải bản lịch trình để lưu offline của một chuyến đi. */
export async function fetchOfflineItinerary(tripId: string): Promise<OfflineFetchResult> {
  try {
    // Gọi API GET /api/v1/trips/[tripId]/offline: lịch trình để lưu trên thiết bị.
    const response = await fetch(`/api/v1/trips/${encodeURIComponent(tripId)}/offline`, {
      cache: "no-store",
    });
    if (response.status === 403 || response.status === 404) return { kind: "gone" };
    if (!response.ok) return { kind: "failed" };
    const itinerary = parseOfflineItinerary(await response.json());
    return itinerary ? { kind: "ok", itinerary } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** Báo cho các thành phần khác trên trang rằng bản offline của chuyến đi đã đổi. */
function announce(tripId: string, savedAt: string | null): void {
  window.dispatchEvent(new CustomEvent(OFFLINE_UPDATED_EVENT, { detail: { tripId, savedAt } }));
}

export type OfflineRefreshOutcome = "refreshed" | "removed" | "skipped" | "failed";

/**
 * Làm mới bản offline đã lưu của một chuyến đi (không làm gì nếu chưa lưu, đang mất mạng, hoặc
 * bản lưu còn mới). Mất quyền xem chuyến đi thì xóa bản lưu. Không bao giờ ném lỗi.
 */
export async function refreshOfflineCopy(
  tripId: string,
  now: () => number = Date.now,
): Promise<OfflineRefreshOutcome> {
  try {
    if (!offlineStoreSupported() || !navigator.onLine) return "skipped";
    const key = offlineItineraryKey(tripId);
    const record = await getOfflineRecord(key);
    if (!record) return "skipped";
    const age = now() - Date.parse(record.savedAt);
    if (Number.isFinite(age) && age >= 0 && age < OFFLINE_REFRESH_AFTER_MS) return "skipped";
    const result = await fetchOfflineItinerary(tripId);
    if (result.kind === "gone") {
      await deleteOfflineRecord(key);
      announce(tripId, null);
      return "removed";
    }
    if (result.kind === "failed") return "failed";
    const saved = await putOfflineRecord(key, result.itinerary);
    announce(tripId, saved.savedAt);
    // A deploy changes the /offline page; keep the cached shell current too (best effort).
    await prepareOfflineShell().catch(() => undefined);
    return "refreshed";
  } catch {
    return "failed";
  }
}
