"use client";

import * as React from "react";
import { ScanLine } from "lucide-react";

import type { ReceiptScanDto } from "@/modules/expenses/domain/receipt-scan";
import { expenseApiErrorText, expenseMessages } from "@/modules/expenses/ui/messages";
import { preparePhoto } from "@/modules/trips/ui/photos/prepare-photo";
import { Button } from "@/shared/ui/button";
import { formatMoney } from "@/shared/i18n/format";
import { useLocale } from "@/shared/i18n/locale-provider";

export interface ReceiptScanButtonProps {
  tripId: string;
  /** Called with the suggestion; the dialog decides which fields to fill. */
  onResult: (result: ReceiptScanDto) => void;
  disabled?: boolean;
}

type Status = { tone: "info" | "error"; text: string } | null;

// Receipt scan (2026-12-13): picks or takes a photo, resizes it in the browser like a trip photo
// (EXIF dropped), and asks the server to read it. The suggestion only fills the form.
/** Nút chụp hoặc chọn ảnh hoá đơn để tự điền khoản chi. */
export function ReceiptScanButton({ tripId, onResult, disabled }: ReceiptScanButtonProps) {
  const locale = useLocale();
  const f = expenseMessages[locale].form;
  const inputRef = React.useRef<HTMLInputElement>(null);
  const hintId = React.useId();
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<Status>(null);

  /** Đọc ảnh đã chọn và gửi lên máy chủ. */
  async function scan(file: File) {
    setBusy(true);
    setStatus(null);
    try {
      let photo;
      try {
        photo = await preparePhoto(file);
      } catch {
        setStatus({ tone: "error", text: f.scanPhotoUnsupported });
        return;
      }
      const response = await fetch(
        `/api/v1/trips/${encodeURIComponent(tripId)}/expenses/receipt-scan`,
        {
          method: "POST",
          headers: { "content-type": photo.contentType },
          body: photo.blob,
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        setStatus({
          tone: "error",
          text: expenseApiErrorText(
            locale,
            body?.error?.code,
            body?.error?.message ?? expenseMessages[locale].errors.requestFailed(response.status),
          ),
        });
        return;
      }
      const result = (await response.json()) as ReceiptScanDto;
      onResult(result);
      if (!result.currencyMatches && result.amount && result.receiptCurrency) {
        setStatus({
          tone: "info",
          text: f.scanOtherCurrency(formatMoney(locale, result.amount, result.receiptCurrency)),
        });
      } else {
        setStatus({ tone: "info", text: f.scanFilled });
      }
    } catch {
      setStatus({ tone: "error", text: expenseMessages[locale].errors.requestFailed(0) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-1.5">
      {/* Ô chọn ảnh ẩn; trên điện thoại mở thẳng máy ảnh sau */}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void scan(file);
        }}
      />
      <Button
        type="button"
        variant="secondary"
        className="justify-self-start"
        disabled={disabled || busy}
        aria-describedby={hintId}
        onClick={() => inputRef.current?.click()}
      >
        <ScanLine aria-hidden="true" className="size-4" />
        {busy ? f.scanning : f.scanReceipt}
      </Button>
      <p id={hintId} className="text-xs text-muted-foreground">
        {f.scanHint}
      </p>
      {/* Vùng thông báo kết quả quét, luôn có mặt để trình đọc màn hình nghe được */}
      <p
        role="status"
        className={status?.tone === "error" ? "text-sm font-semibold text-foreground" : "text-sm"}
      >
        {status?.text}
      </p>
    </div>
  );
}
