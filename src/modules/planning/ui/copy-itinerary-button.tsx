"use client";

import * as React from "react";
import { ClipboardCopy } from "lucide-react";

import { planningMessages } from "@/modules/planning/ui/messages";
import { useLocale } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";

/** Tải lịch trình dạng chữ từ máy chủ. */
async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Itinerary text failed (${response.status}).`);
  return response.text();
}

// Itinerary as text (2026-12-13). Safari allows a clipboard write only inside the click, so the
// text is handed over as a promise in a ClipboardItem where that exists; otherwise it is fetched
// first and written with writeText.
/** Nút sao chép lịch trình dạng chữ để dán vào tin nhắn. */
export function CopyItineraryButton({ tripId }: { tripId: string }) {
  const locale = useLocale();
  const t = planningMessages[locale].shareText;
  const [status, setStatus] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const url = `/api/v1/trips/${encodeURIComponent(tripId)}/itinerary-text?lang=${locale}`;

  /** Sao chép lịch trình vào bộ nhớ tạm. */
  async function copy() {
    setBusy(true);
    setStatus(null);
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const blob = fetchText(url).then((text) => new Blob([text], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else {
        await navigator.clipboard.writeText(await fetchText(url));
      }
      setStatus(t.copied);
    } catch {
      setStatus(t.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {/* Thông báo đã sao chép, đọc cho trình đọc màn hình */}
      <p role="status" className="text-sm text-muted-foreground">
        {status}
      </p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        title={t.hint}
        disabled={busy}
        onClick={() => void copy()}
      >
        <ClipboardCopy aria-hidden="true" />
        {t.copy}
      </Button>
    </div>
  );
}
