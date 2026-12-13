"use client";

import { Heart } from "lucide-react";

import { cn } from "@/shared/utils";

export interface PlaceVoteButtonProps {
  placeName: string;
  count: number;
  mine: boolean;
  labels: { like: (name: string) => string; likes: (count: number) => string };
  onToggle: (vote: boolean) => void;
}

/** Nút thích một địa điểm đã lưu, kèm số lượt thích. */
export function PlaceVoteButton({
  placeName,
  count,
  mine,
  labels,
  onToggle,
}: PlaceVoteButtonProps) {
  return (
    /* Nút Thích địa điểm */
    <button
      type="button"
      aria-pressed={mine}
      aria-label={`${labels.like(placeName)} · ${labels.likes(count)}`}
      onClick={() => onToggle(!mine)}
      className={cn(
        "flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-control px-2 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        mine ? "text-stamp" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Heart className={cn("size-4", mine && "fill-current")} aria-hidden />
      <span aria-hidden>{count}</span>
    </button>
  );
}
