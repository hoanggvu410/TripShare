import { cn } from "@/shared/utils";

// UI-01 D8: a deterministic mark per destination (no uploads). Background/foreground pairs use the
// brand palette and keep WCAG AA contrast; the same pair is used in light and dark mode.
export const DESTINATION_TONES = [
  { name: "deep-ocean", background: "#204ecf", foreground: "#ffffff" },
  { name: "crab", background: "#f26749", foreground: "#202940" },
  { name: "butterscotch", background: "#ea9836", foreground: "#202940" },
  { name: "vista-blue", background: "#83a5f2", foreground: "#202940" },
  { name: "sand-dollar", background: "#fcded6", foreground: "#204ecf" },
] as const;

function normalize(destination: string): string {
  return destination.normalize("NFC").trim().toLocaleLowerCase("vi-VN");
}

/** Stable palette index for a destination (FNV-1a over the normalized text). */
export function destinationToneIndex(destination: string): number {
  let hash = 0x811c9dc5;
  for (const char of normalize(destination)) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % DESTINATION_TONES.length;
}

/** "Đà Nẵng & Hội An, Việt Nam" → "ĐN"; "Kyoto, Japan" → "KY". */
export function destinationInitials(destination: string): string {
  const firstPlace =
    destination
      .normalize("NFC")
      .split(/[,&/|–—-]/)[0]
      ?.trim() ?? "";
  const words = firstPlace.split(/\s+/).filter(Boolean);
  const letters =
    words.length >= 2
      ? [Array.from(words[0])[0], Array.from(words[1])[0]]
      : Array.from(words[0] ?? "").slice(0, 2);
  return letters.join("").toLocaleUpperCase("vi-VN") || "?";
}

const sizes = {
  sm: "size-10 rounded-control text-sm",
  md: "size-12 rounded-control text-base",
  lg: "size-[74px] rounded-control text-2xl sm:size-[88px] sm:text-3xl",
} as const;

export interface DestinationMarkProps {
  destination: string;
  size?: keyof typeof sizes;
  className?: string;
}

/** Decorative mark; the destination name must also appear as text nearby. */
export function DestinationMark({ destination, size = "md", className }: DestinationMarkProps) {
  const tone = DESTINATION_TONES[destinationToneIndex(destination)];
  return (
    <span
      aria-hidden="true"
      data-tone={tone.name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-display font-bold tracking-tight",
        sizes[size],
        className,
      )}
      style={{ backgroundColor: tone.background, color: tone.foreground }}
    >
      {destinationInitials(destination)}
    </span>
  );
}
