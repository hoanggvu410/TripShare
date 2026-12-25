"use client";

import * as React from "react";
import Image, { getImageProps, type ImageProps } from "next/image";

import { publicEnvironment } from "@/shared/env/public";

/**
 * Chỉ ảnh trong kho Blob của app mới được thu nhỏ; ảnh cục bộ (dev, E2E) và ảnh khác tải nguyên bản.
 */
export function canResizePhoto(
  url: string,
  photoHost: string = publicEnvironment.photoImageHost,
): boolean {
  if (!photoHost) return false;
  try {
    const { protocol, hostname, search } = new URL(url);
    return protocol === "https:" && hostname === photoHost && search === "";
  } catch {
    return false;
  }
}

export type PhotoImageProps = Omit<
  ImageProps,
  "src" | "fill" | "width" | "height" | "unoptimized" | "loader" | "placeholder"
> & {
  src: string;
  /** Required: it picks which of the few resized widths the browser downloads. */
  sizes: string;
};

/**
 * A member's photo filling its frame (plan 41 L22). Vercel serves a copy resized for the screen;
 * when that fails (the free monthly quota is used up, or the resizer is down) the original file
 * loads instead, and only a failure of the original reaches `onError`.
 */
/** Ảnh người dùng tải lên, tự thu nhỏ theo khung và tự quay về ảnh gốc khi lỗi. */
export function PhotoImage({ src, alt, onError, ...props }: PhotoImageProps) {
  const [resizeFailed, setResizeFailed] = React.useState<string | null>(null);
  const resized = resizeFailed !== src && canResizePhoto(src);
  return (
    <Image
      {...props}
      key={resized ? "resized" : "original"}
      src={src}
      alt={alt}
      fill
      unoptimized={!resized}
      onError={resized ? () => setResizeFailed(src) : onError}
    />
  );
}

/** Tải trước ảnh kế tiếp, đúng cỡ mà PhotoImage sẽ hiện. */
export function preloadPhoto(src: string, sizes: string): void {
  const { props } = getImageProps({
    src,
    alt: "",
    fill: true,
    sizes,
    unoptimized: !canResizePhoto(src),
  });
  const image = new window.Image();
  // `sizes` first: the browser picks a file as soon as `srcset` is set.
  if (props.sizes) image.sizes = props.sizes;
  if (props.srcSet) image.srcset = props.srcSet;
  image.src = props.src;
}
