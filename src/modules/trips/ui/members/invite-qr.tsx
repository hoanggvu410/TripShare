"use client";

import { useMemo } from "react";
import { Download } from "lucide-react";
import { encode } from "uqr";

import { Button } from "@/shared/ui/button";

/** Quiet zone of 4 modules, as the QR spec asks, so phone cameras find the code. */
const QUIET_ZONE = 4;
/** Pixels per module in the downloaded PNG. */
const PNG_SCALE = 10;

/** Chuyển ma trận QR thành một đường vẽ SVG (mỗi ô tối là một hình vuông 1×1). */
export function qrPath(data: boolean[][]): string {
  const parts: string[] = [];
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x} ${y}h1v1h-1z`);
    });
  });
  return parts.join("");
}

/** Vẽ ma trận QR lên canvas rồi tải xuống dạng PNG. */
function downloadPng(data: boolean[][], fileName: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = data.length * PNG_SCALE;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000000";
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) context.fillRect(x * PNG_SCALE, y * PNG_SCALE, PNG_SCALE, PNG_SCALE);
    });
  });
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = fileName;
  link.click();
}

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
  const qr = useMemo(() => encode(url, { ecc: "M", border: QUIET_ZONE }), [url]);
  return (
    <div className="flex flex-wrap items-center gap-4">
      {/* Ảnh mã QR: luôn nền trắng, ô đen để camera đọc được cả ở giao diện tối */}
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        shapeRendering="crispEdges"
        className="size-40 shrink-0 rounded-[0.75rem] border border-border-strong bg-white"
      >
        <path d={qrPath(qr.data)} fill="#000000" />
      </svg>
      <div className="grid min-w-0 flex-1 basis-40 gap-3">
        <p className="text-sm text-secondary-foreground">{hint}</p>
        {/* Nút Tải mã QR */}
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => downloadPng(qr.data, fileName)}
        >
          <Download aria-hidden />
          {downloadLabel}
        </Button>
      </div>
    </div>
  );
}
