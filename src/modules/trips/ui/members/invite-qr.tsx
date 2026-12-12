"use client";

import { useMemo } from "react";
import { Download } from "lucide-react";

import { Button } from "@/shared/ui/button";
import { downloadQrPng, encodeQr, QrCode } from "@/shared/ui/qr-code";

/** Mã QR của link mời, kèm lời nhắc quét và nút tải ảnh PNG. */
export function InviteQrCode({
  url,
  label,
  hint,
  downloadLabel,
  fileName = "tripshare-invite-qr.png",
}: {
  url: string;
  label: string;
  hint: string;
  downloadLabel: string;
  fileName?: string;
}) {
  const data = useMemo(() => encodeQr(url), [url]);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <QrCode data={data} label={label} />
      <div className="grid min-w-0 flex-1 basis-40 gap-3">
        <p className="text-sm text-secondary-foreground">{hint}</p>
        {/* Nút Tải mã QR */}
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => downloadQrPng(data, fileName)}
        >
          <Download aria-hidden />
          {downloadLabel}
        </Button>
      </div>
    </div>
  );
}
