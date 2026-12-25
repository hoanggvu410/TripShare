"use client";

import * as React from "react";
import Image from "next/image";

import { coverImagePath, getCover, isCoverKey, type CoverImageSize } from "@/shared/covers/catalog";
import { DestinationMark } from "@/shared/ui/destination-mark";
import { PhotoImage } from "@/shared/ui/photo-image";
import { cn } from "@/shared/utils";

/** A Trip or public-plan photo as a cover slot needs it (the shape of the PhotoViewDto). */
export interface CoverPhoto {
  url: string;
  width: number;
  height: number;
  caption: string | null;
}

export interface TripCoverProps {
  /** Catalog key from the Trip or PublicPlan DTO; `null` or an unknown key shows the marble. */
  coverKey: string | null | undefined;
  /**
   * Wave D: the Trip's first photo. It wins over the catalog cover; if it fails to load the
   * catalog cover, then the marble, take over.
   */
  photo?: CoverPhoto | null;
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
   * Use the photo caption or the catalog `alt` text (public plan banner). By default the cover
   * is decorative because the trip or plan name is already in nearby text.
   */
  describe?: boolean;
}

/**
 * Trip cover: the first uploaded photo (Wave D), else the curated catalog photo (M9-F5, plan 26
 * §3.4), else the M9-F4 marble `DestinationMark`; each step also covers a failed image load.
 */
/** Ảnh bìa chuyến đi. */
export function TripCover({
  coverKey,
  photo,
  destination,
  size,
  className,
  sizes = "100vw",
  loading = "lazy",
  describe = false,
}: TripCoverProps) {
  const cover = getCover(coverKey);
  const photoSrc = photo?.url ?? null;
  const catalogSrc = cover !== null && isCoverKey(coverKey) ? coverImagePath(coverKey, size) : null;
  const [failed, setFailed] = React.useState<readonly string[]>([]);
  const src = [photoSrc, catalogSrc].find((candidate) => candidate && !failed.includes(candidate));
  const showImage = Boolean(src);
  const isPhoto = Boolean(src) && src === photoSrc;
  const decorative = !describe || !showImage;
  const alt = isPhoto ? (photo?.caption ?? "") : (cover?.alt ?? "");

  return (
    <span
      className={cn("relative block shrink-0 overflow-hidden bg-surface-muted", className)}
      data-cover-key={cover?.key}
      data-cover-state={showImage ? "image" : "fallback"}
      data-cover-source={showImage ? (isPhoto ? "photo" : "catalog") : undefined}
      aria-hidden={decorative ? "true" : undefined}
    >
      {src && isPhoto ? (
        <PhotoImage
          key={src}
          src={src}
          alt={describe ? alt : ""}
          sizes={sizes}
          loading={loading}
          className="object-cover"
          onError={() => setFailed((current) => [...current, src])}
        />
      ) : src ? (
        <Image
          key={src}
          src={src}
          alt={describe ? alt : ""}
          fill
          sizes={sizes}
          loading={loading}
          className="object-cover"
          unoptimized
          onError={() => setFailed((current) => [...current, src])}
        />
      ) : (
        <DestinationMark destination={destination} size="fill" />
      )}
    </span>
  );
}
