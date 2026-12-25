"use client";

import * as React from "react";

import { DestinationMark } from "@/shared/ui/destination-mark";
import { PhotoImage, preloadPhoto } from "@/shared/ui/photo-image";
import type { CoverPhoto } from "@/shared/ui/trip-cover";
import { useMessages } from "@/shared/i18n/locale-provider";
import { uiMessages } from "@/shared/ui/messages";
import { cn } from "@/shared/utils";

export interface PhotoStackProps {
  /** At least one. The caller keeps its old cover when a Trip has no photos. */
  photos: CoverPhoto[];
  /** Names the stack for assistive technology, e.g. "Photos of Đà Nẵng – Hội An 4 ngày". */
  label: string;
  /** Seeds the marble shown in a frame whose photo failed to load. */
  destination: string;
  /** `hero`: the public plan header; `compact`: the Overview panel. */
  size: "hero" | "compact";
  className?: string;
  loading?: "eager" | "lazy";
}

const FLIP_MS = 380;
const FADE_MS = 150;
const PHOTO_SIZES: Record<PhotoStackProps["size"], string> = {
  hero: "(min-width: 1024px) 40vw, 100vw",
  compact: "(min-width: 1024px) 20rem, 100vw",
};

/** Kiểm tra người dùng muốn giảm chuyển động. */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

interface PolaroidProps {
  photo: CoverPhoto;
  size: PhotoStackProps["size"];
  destination: string;
  loading: "eager" | "lazy";
  failed: boolean;
  onError?: () => void;
  alt: string;
}

/** One print: white frame, 4:3 photo, caption line (kept even when empty so heights match). */
/** Một tấm ảnh kiểu polaroid. */
function Polaroid({ photo, size, destination, loading, failed, onError, alt }: PolaroidProps) {
  const compact = size === "compact";
  return (
    <span
      className={cn("relative block bg-surface shadow-card", compact ? "p-2 pb-2.5" : "p-3.5 pb-4")}
    >
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-surface-muted">
        {failed ? (
          <DestinationMark destination={destination} size="fill" />
        ) : (
          <PhotoImage
            src={photo.url}
            alt={alt}
            sizes={PHOTO_SIZES[size]}
            loading={loading}
            className="object-cover"
            onError={onError}
          />
        )}
      </span>
      <span
        className={cn(
          "block truncate text-muted-foreground",
          compact ? "mt-1.5 min-h-4 text-xs" : "mt-2.5 min-h-5 text-[0.8125rem]",
        )}
      >
        {photo.caption}
      </span>
    </span>
  );
}

/**
 * Trip photos as a pile of prints (plan 33 §4.5). Tapping, Enter, Space or → lifts the top print
 * off and shows the next one; ← goes back. One photo is a single print, not a button.
 */
/** Chồng ảnh lật xem từng tấm. */
export function PhotoStack({
  photos,
  label,
  destination,
  size,
  className,
  loading = "lazy",
}: PhotoStackProps) {
  const t = useMessages(uiMessages);
  const count = photos.length;
  const [index, setIndex] = React.useState(0);
  const [leaving, setLeaving] = React.useState<number | null>(null);
  const [failed, setFailed] = React.useState<readonly string[]>([]);
  const leavingRef = React.useRef<HTMLSpanElement>(null);

  // The list can shrink (a photo was deleted): never point past its end.
  const current = Math.min(index, count - 1);
  const photo = photos[current];

  // Warm the next photo so the flip does not reveal a loading frame.
  React.useEffect(() => {
    if (count < 2) return;
    const next = photos[(current + 1) % count];
    if (next) preloadPhoto(next.url, PHOTO_SIZES[size]);
  }, [photos, count, current, size]);

  // Play the lift-off on the print that just left, then drop it.
  React.useEffect(() => {
    const element = leavingRef.current;
    if (leaving === null || !element) return;
    if (typeof element.animate !== "function") {
      setLeaving(null);
      return;
    }
    const reduced = prefersReducedMotion();
    const animation = element.animate(
      reduced
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { transform: "translateY(0) rotate(0deg)", opacity: 1 },
            { transform: "translateY(-14%) rotate(-6deg)", opacity: 0 },
          ],
      { duration: reduced ? FADE_MS : FLIP_MS, easing: "ease-out", fill: "forwards" },
    );
    animation.onfinish = () => setLeaving(null);
    return () => animation.cancel();
  }, [leaving]);

  /** Chuyển sang ảnh trước hoặc sau. */
  function go(delta: 1 | -1) {
    if (count < 2 || leaving !== null) return;
    setLeaving(current);
    setIndex((current + delta + count) % count);
  }

  /** Ghi nhớ ảnh tải lỗi. */
  const markFailed = (url: string) => setFailed((previous) => [...previous, url]);
  /** Kiểm tra ảnh đã tải lỗi. */
  const isFailed = (url: string) => failed.includes(url);

  if (!photo) return null;

  if (count === 1) {
    return (
      <figure aria-label={label} className={cn("relative", className)}>
        <Polaroid
          photo={photo}
          size={size}
          destination={destination}
          loading={loading}
          failed={isFailed(photo.url)}
          onError={() => markFailed(photo.url)}
          alt={photo.caption ?? label}
        />
      </figure>
    );
  }

  const leavingPhoto = leaving === null ? null : photos[Math.min(leaving, count - 1)];

  return (
    <div className={cn("relative isolate", className)}>
      <button
        type="button"
        aria-label={t.nextPhoto({ current: current + 1, total: count })}
        aria-roledescription={t.photoStack}
        onClick={() => go(1)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            go(1);
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            go(-1);
          }
        }}
        className="group relative block w-full rounded-[0.25rem] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      >
        {/* The prints underneath: only their edges show. */}
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10 translate-x-1 translate-y-1.5 -rotate-3 bg-surface shadow-card"
        />
        {count > 2 ? (
          <span
            aria-hidden="true"
            className="absolute inset-0 -z-20 -translate-x-1.5 translate-y-2.5 rotate-[4deg] bg-surface shadow-card"
          />
        ) : null}

        <Polaroid
          photo={photo}
          size={size}
          destination={destination}
          loading={loading}
          failed={isFailed(photo.url)}
          onError={() => markFailed(photo.url)}
          alt=""
        />
        {leavingPhoto ? (
          <span
            ref={leavingRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 block will-change-transform"
          >
            <Polaroid
              photo={leavingPhoto}
              size={size}
              destination={destination}
              loading="eager"
              failed={isFailed(leavingPhoto.url)}
              alt=""
            />
          </span>
        ) : null}
        <span
          aria-hidden="true"
          className={cn(
            "absolute z-20 rounded-full bg-foreground/75 px-2 py-0.5 font-bold tabular-nums text-background",
            size === "compact" ? "bottom-3 right-3 text-[0.6875rem]" : "bottom-5 right-5 text-xs",
          )}
        >
          {current + 1} / {count}
        </span>
      </button>
      {/* Says the caption of the photo that just appeared; the button label carries the count. */}
      <span className="sr-only" aria-live="polite">
        {photo.caption ?? ""}
      </span>
    </div>
  );
}
