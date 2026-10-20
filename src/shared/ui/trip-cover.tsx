"use client";

import * as React from "react";
import Image from "next/image";

import { coverImagePath, getCover, isCoverKey, type CoverImageSize } from "@/shared/covers/catalog";
import { DestinationMark } from "@/shared/ui/destination-mark";
import { cn } from "@/shared/utils";

export interface TripCoverProps {
  /** Catalog key from the Trip or PublicPlan DTO; `null` or an unknown key shows the marble. */
  coverKey: string | null | undefined;
  /** Seeds the marble fallback, so it matches the destination cover used elsewhere. */
  destination: string;
  /** Pre-sized file to load: 800 for cards and thumbnails, 1600 for banners. */
  size: CoverImageSize;
  /**
   * Frame classes. Give the frame a fixed size or aspect ratio: the photo and the marble
   * fallback fill the same box, so a missing file or load error never shifts the layout.
   */
  className?: string;
  sizes?: string;
  loading?: "lazy" | "eager";
  /**
   * Use the catalog `alt` text (public plan banner). By default the cover is decorative
   * because the trip or plan name is already in nearby text.
   */
  describe?: boolean;
}

/**
 * Curated trip cover photo (M9-F5, plan 26 §3.4) with the M9-F4 marble `DestinationMark` as the
 * fallback when there is no cover, the key is no longer in the catalog, or the image fails.
 */
export function TripCover({
  coverKey,
  destination,
  size,
  className,
  sizes = "100vw",
  loading = "lazy",
  describe = false,
}: TripCoverProps) {
  const cover = getCover(coverKey);
  const src = isCoverKey(coverKey) ? coverImagePath(coverKey, size) : null;
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const showImage = cover !== null && src !== null && failedSrc !== src;
  const decorative = !describe || !showImage;

  return (
    <span
      className={cn("relative block shrink-0 overflow-hidden bg-surface-muted", className)}
      data-cover-key={cover?.key}
      data-cover-state={showImage ? "image" : "fallback"}
      aria-hidden={decorative ? "true" : undefined}
    >
      {showImage ? (
        <Image
          key={src}
          src={src}
          alt={describe ? cover.alt : ""}
          fill
          sizes={sizes}
          loading={loading}
          className="object-cover"
          unoptimized
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <DestinationMark destination={destination} size="fill" />
      )}
    </span>
  );
}
