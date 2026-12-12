"use client";

import { useMemo } from "react";
import { encode } from "uqr";

import { cn } from "@/shared/utils";

/** Quiet zone of 4 modules, as the QR spec asks, so phone cameras find the code. */
const QUIET_ZONE = 4;
/** Pixels per module in a downloaded PNG. */
const PNG_SCALE = 10;

export type QrMatrix = boolean[][];

/** Mã hóa văn bản thành ma trận QR (mức sửa lỗi M, viền trắng 4 ô). */
export function encodeQr(text: string): QrMatrix {
  return encode(text, { ecc: "M", border: QUIET_ZONE }).data;
}

/** Chuyển ma trận QR thành một đường vẽ SVG (mỗi ô tối là một hình vuông 1×1). */
export function qrPath(data: QrMatrix): string {
  const parts: string[] = [];
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x} ${y}h1v1h-1z`);
    });
  });
  return parts.join("");
}

/** Vẽ ma trận QR lên canvas rồi tải xuống dạng PNG. */
export function downloadQrPng(data: QrMatrix, fileName: string) {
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

/** Ảnh mã QR: luôn nền trắng, ô đen để camera đọc được cả ở giao diện tối. */
export function QrCode({
  data,
  label,
  className,
}: {
  data: QrMatrix;
  label: string;
  className?: string;
}) {
  const path = useMemo(() => qrPath(data), [data]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${data.length} ${data.length}`}
      shapeRendering="crispEdges"
      className={cn(
        "size-40 shrink-0 rounded-[0.75rem] border border-border-strong bg-white",
        className,
      )}
    >
      <path d={path} fill="#000000" />
    </svg>
  );
}
