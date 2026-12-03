"use client";

import * as React from "react";
import Image from "next/image";

import { stableHash } from "@/shared/ui/stable-hash";
import { cn } from "@/shared/utils";

// UI-01 D8 / M9-F4: a deterministic cover per destination (no uploads). The cover is one of the
// generated Boring "marble" SVGs in `public/trip-covers/`; the brand-colour block underneath is
// what remains if the image cannot load. No initials are drawn (user request, M9-F4).
export const DESTINATION_TONES = [
  { name: "deep-ocean", background: "#204ecf" },
  { name: "crab", background: "#f26749" },
  { name: "butterscotch", background: "#ea9836" },
  { name: "vista-blue", background: "#83a5f2" },
  { name: "sand-dollar", background: "#fcded6" },
] as const;

/** Number of generated covers in `public/trip-covers/` (`cover-01.svg` … `cover-15.svg`). */
export const TRIP_COVER_COUNT = 15;

/** Băm tên điểm đến thành số. */
function destinationHash(destination: string): number {
  return stableHash(destination.normalize("NFC").trim().toLocaleLowerCase("vi-VN"));
}

/** Stable fallback colour for a destination. */
/** Chọn màu cố định cho điểm đến. */
export function destinationToneIndex(destination: string): number {
  return destinationHash(destination) % DESTINATION_TONES.length;
}

/** Stable cover for a destination: `cover-NN.svg` with `NN = hash mod 15 + 1`. */
/** Chọn ảnh bìa mặc định cho điểm đến. */
export function destinationCoverSrc(destination: string): string {
  const number = (destinationHash(destination) % TRIP_COVER_COUNT) + 1;
  return `/trip-covers/cover-${String(number).padStart(2, "0")}.svg`;
}

const sizes = {
  sm: { className: "size-10 rounded-control", pixels: "40px" },
  md: { className: "size-12 rounded-control", pixels: "48px" },
  lg: { className: "size-[74px] rounded-control sm:size-[88px]", pixels: "88px" },
  // Fills a positioned parent frame, e.g. the fixed-ratio `TripCover` frame (M9-F5).
  fill: { className: "absolute inset-0 size-full", pixels: "100vw" },
} as const;

export interface DestinationMarkProps {
  destination: string;
  size?: keyof typeof sizes;
  className?: string;
}

/** Decorative cover; the destination name must also appear as text nearby. */
/** Ô minh họa điểm đến. */
export function DestinationMark({ destination, size = "md", className }: DestinationMarkProps) {
  const tone = DESTINATION_TONES[destinationToneIndex(destination)];
  const coverSrc = destinationCoverSrc(destination);
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);

  return (
    <span
      aria-hidden="true"
      data-tone={tone.name}
      className={cn(
        "relative inline-flex shrink-0 overflow-hidden",
        sizes[size].className,
        className,
      )}
      style={{ backgroundColor: tone.background }}
    >
      {failedSrc === coverSrc ? null : (
        <Image
          key={coverSrc}
          src={coverSrc}
          alt=""
          fill
          sizes={sizes[size].pixels}
          className="object-cover"
          unoptimized
          onError={() => setFailedSrc(coverSrc)}
        />
      )}
    </span>
  );
}
