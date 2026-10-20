// Curated Trip cover catalog (M9-F5, plan 26 §3.1). Pure data: no module, server or browser imports.
// Adding or removing a cover only changes this file; the database stores the key without a CHECK.

export const COVER_GROUPS = [
  { key: "beach-island", label: "Beaches & islands" },
  { key: "mountains", label: "Mountains & highlands" },
  { key: "water", label: "Lakes, rivers & waterfalls" },
  { key: "nature", label: "More nature" },
  { key: "city", label: "Cities" },
  { key: "culture", label: "Culture & food" },
] as const;

export type CoverGroupKey = (typeof COVER_GROUPS)[number]["key"];

export interface CoverEntry {
  key: string;
  label: string;
  group: CoverGroupKey;
  alt: string;
}

export const COVERS = [
  {
    key: "beach-tropical",
    label: "Tropical beach",
    group: "beach-island",
    alt: "White sand beach with palm trees and turquoise water",
  },
  {
    key: "island-aerial",
    label: "Island from above",
    group: "beach-island",
    alt: "Aerial view of a green island surrounded by clear sea",
  },
  {
    key: "ocean-sunset",
    label: "Ocean sunset",
    group: "beach-island",
    alt: "Sun setting over a calm ocean horizon",
  },
  {
    key: "coastal-cliffs",
    label: "Coastal cliffs",
    group: "beach-island",
    alt: "Rocky cliffs rising above crashing waves",
  },
  {
    key: "mountain-landscape",
    label: "Mountain landscape",
    group: "mountains",
    alt: "Wide valley framed by green mountain ridges",
  },
  {
    key: "mountain-snow",
    label: "Snowy peaks",
    group: "mountains",
    alt: "Snow-capped mountain peaks under a clear sky",
  },
  {
    key: "rice-terraces",
    label: "Rice terraces",
    group: "mountains",
    alt: "Green rice terraces stepping down a hillside",
  },
  {
    key: "misty-highlands",
    label: "Misty highlands",
    group: "mountains",
    alt: "Rolling highland hills covered in morning mist",
  },
  {
    key: "mountain-road",
    label: "Mountain road",
    group: "mountains",
    alt: "Winding road climbing through mountain passes",
  },
  {
    key: "lake-reflection",
    label: "Lake reflection",
    group: "water",
    alt: "Still lake reflecting the surrounding hills",
  },
  {
    key: "river-valley",
    label: "River valley",
    group: "water",
    alt: "River winding through a deep green valley",
  },
  {
    key: "waterfall",
    label: "Waterfall",
    group: "water",
    alt: "Waterfall pouring into a pool surrounded by forest",
  },
  {
    key: "forest-path",
    label: "Forest path",
    group: "nature",
    alt: "Narrow trail through a dense green forest",
  },
  {
    key: "desert-dunes",
    label: "Desert dunes",
    group: "nature",
    alt: "Golden sand dunes with long shadows",
  },
  {
    key: "countryside-fields",
    label: "Countryside fields",
    group: "nature",
    alt: "Open countryside fields under a wide sky",
  },
  {
    key: "flower-garden",
    label: "Flower garden",
    group: "nature",
    alt: "Rows of colorful flowers in bloom",
  },
  {
    key: "camping-stars",
    label: "Camping under the stars",
    group: "nature",
    alt: "Tent glowing under a starry night sky",
  },
  {
    key: "city-night",
    label: "City at night",
    group: "city",
    alt: "City skyline lit up at night",
  },
  {
    key: "city-street",
    label: "City street",
    group: "city",
    alt: "Busy city street lined with shops",
  },
  {
    key: "old-town",
    label: "Old town",
    group: "city",
    alt: "Historic old town street with traditional buildings",
  },
  {
    key: "city-bridge",
    label: "City bridge",
    group: "city",
    alt: "Bridge crossing a river in the city",
  },
  {
    key: "temple",
    label: "Temple",
    group: "culture",
    alt: "Traditional temple with ornate roofs",
  },
  {
    key: "street-food",
    label: "Street food",
    group: "culture",
    alt: "Street food stall with dishes being prepared",
  },
  {
    key: "lantern-street",
    label: "Lantern street",
    group: "culture",
    alt: "Street strung with glowing colorful lanterns",
  },
  {
    key: "hoi-an",
    label: "Hội An",
    group: "culture",
    alt: "Yellow houses and lanterns along the river in Hội An",
  },
  {
    key: "ha-long-bay",
    label: "Hạ Long Bay",
    group: "culture",
    alt: "Limestone islands rising from the water in Hạ Long Bay",
  },
] as const satisfies readonly CoverEntry[];

export type CoverKey = (typeof COVERS)[number]["key"];

export const COVER_KEYS: readonly CoverKey[] = COVERS.map((cover) => cover.key);

const coverKeySet: ReadonlySet<string> = new Set(COVER_KEYS);

export function isCoverKey(value: unknown): value is CoverKey {
  return typeof value === "string" && coverKeySet.has(value);
}

export function getCover(key: string | null | undefined): CoverEntry | null {
  if (!isCoverKey(key)) return null;
  return COVERS.find((cover) => cover.key === key) ?? null;
}

export type CoverImageSize = 800 | 1600;

export function coverImagePath(key: CoverKey, size: CoverImageSize): string {
  return `/covers/${key}-${size}.webp`;
}
