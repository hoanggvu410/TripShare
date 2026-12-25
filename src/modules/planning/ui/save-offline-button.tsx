"use client";

import * as React from "react";
import { CloudDownload, Trash2 } from "lucide-react";

import { offlineItineraryKey } from "@/modules/planning/domain/offline-itinerary";
import { planningMessages } from "@/modules/planning/ui/messages";
import { fetchOfflineItinerary, OFFLINE_UPDATED_EVENT } from "@/modules/planning/ui/offline-sync";
import { formatTimestamp } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";
import {
  deleteOfflineRecord,
  getOfflineRecord,
  offlineStoreSupported,
  putOfflineRecord,
} from "@/shared/offline/offline-store";
import { prepareOfflineShell, serviceWorkerSupported } from "@/shared/offline/offline-worker";
import { Button } from "@/shared/ui/button";

/**
 * Plan 40 K4 (K-D8): the person chooses which trips to keep on this device. Saving stores the
 * itinerary in IndexedDB and has the service worker cache the /offline page that shows it.
 */
/** Nút lưu lịch trình để xem khi không có mạng. */
export function SaveOfflineButton({ tripId }: { tripId: string }) {
  const locale = useLocale();
  const t = planningMessages[locale].offline;
  const [savedAt, setSavedAt] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const key = offlineItineraryKey(tripId);

  React.useEffect(() => {
    if (!offlineStoreSupported()) return;
    let cancelled = false;
    getOfflineRecord(key).then(
      (record) => {
        if (!cancelled) setSavedAt(record?.savedAt ?? null);
      },
      () => undefined,
    );
    // The background refresh (OfflineAutoRefresh) updates or removes the copy while this shows.
    /** Cập nhật giờ lưu khi bản offline được làm mới trong nền. */
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ tripId: string; savedAt: string | null }>).detail;
      if (detail?.tripId === tripId) setSavedAt(detail.savedAt);
    };
    window.addEventListener(OFFLINE_UPDATED_EVENT, onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener(OFFLINE_UPDATED_EVENT, onUpdated);
    };
  }, [key, tripId]);

  /** Tải lịch trình, chuẩn bị trang offline rồi lưu vào thiết bị. */
  async function save() {
    setMessage(null);
    if (!offlineStoreSupported() || !serviceWorkerSupported()) {
      setMessage(t.unsupported);
      return;
    }
    setBusy(true);
    try {
      const result = await fetchOfflineItinerary(tripId);
      if (result.kind !== "ok") throw new Error("Offline itinerary failed.");
      await prepareOfflineShell();
      const record = await putOfflineRecord(key, result.itinerary);
      setSavedAt(record.savedAt);
    } catch {
      setMessage(t.failed);
    } finally {
      setBusy(false);
    }
  }

  /** Xóa bản đã lưu của chuyến đi này khỏi thiết bị. */
  async function remove() {
    setBusy(true);
    try {
      await deleteOfflineRecord(key);
      setSavedAt(null);
      setMessage(t.removed);
    } catch {
      setMessage(t.failed);
    } finally {
      setBusy(false);
    }
  }

  const status = busy
    ? t.saving
    : (message ?? (savedAt ? t.saved(formatTimestamp(locale, savedAt, "datetime")) : null));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Trạng thái lưu offline, đọc cho trình đọc màn hình */}
      <p role="status" className="text-sm text-muted-foreground">
        {status}
      </p>
      {/* Nút Lưu để xem offline */}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        title={t.hint}
        disabled={busy}
        onClick={() => void save()}
      >
        <CloudDownload aria-hidden="true" />
        {savedAt ? t.update : t.save}
      </Button>
      {savedAt ? (
        /* Nút Xóa bản offline */
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => void remove()}
        >
          <Trash2 aria-hidden="true" />
          {t.remove}
        </Button>
      ) : null}
    </div>
  );
}
