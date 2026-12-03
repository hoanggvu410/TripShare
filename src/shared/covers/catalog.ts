// Curated Trip cover catalog (M9-F5, plan 26 §3.1 as amended by C10).
// Pure data: no module, server or browser imports.
// Adding or removing a cover only changes this file; the database stores the key without a CHECK.

export const COVER_GROUPS = [
  { key: "sea", label: "Beaches & sea" },
  { key: "nature", label: "Mountains & nature" },
  { key: "landmarks", label: "Landmarks" },
  { key: "culture", label: "Culture" },
] as const;

export type CoverGroupKey = (typeof COVER_GROUPS)[number]["key"];

export interface CoverEntry {
  key: string;
  label: string;
  group: CoverGroupKey;
  alt: string;
}

// The 12 user-supplied photos (plan 26 C10, A1 amendment). Each `alt` describes the photo itself.
export const COVERS = [
  {
    key: "coastal-beach",
    label: "Coastal beach",
    group: "sea",
    alt: "Aerial view of a sandy shore and turquoise bay with boats and rusting shipwrecks",
  },
  {
    key: "tropical-beach",
    label: "Tropical beach",
    group: "sea",
    alt: "White sand beach lined with palm trees beside clear turquoise sea",
  },
  {
    key: "coral-sea",
    label: "Coral reef",
    group: "sea",
    alt: "Orange reef fish swimming above branching coral in sunlit blue water",
  },
  {
    key: "mountain-lake",
    label: "Mountain lake",
    group: "nature",
    alt: "Wooden rowboats on a turquoise lake below rocky mountain peaks",
  },
  {
    key: "fuji-mountain",
    label: "Mount Fuji",
    group: "nature",
    alt: "Snow-capped Mount Fuji above a town, with a red pagoda in the foreground",
  },
  {
    key: "sunset-valley",
    label: "Sunset valley",
    group: "nature",
    alt: "Green hills and a valley under an orange sunset sky with low clouds",
  },
  {
    key: "eiffel-tower",
    label: "Eiffel Tower",
    group: "landmarks",
    alt: "Eiffel Tower under a blue sky, rising above trees in Paris",
  },
  {
    key: "opera-sydney",
    label: "Sydney Opera House",
    group: "landmarks",
    alt: "Sydney Opera House and Harbour Bridge on the harbour, seen from above",
  },
  {
    key: "great-wall",
    label: "Great Wall",
    group: "landmarks",
    alt: "Great Wall of China winding over green mountain ridges",
  },
  {
    key: "santorini",
    label: "Santorini",
    group: "landmarks",
    alt: "White hillside houses of Santorini at dusk, overlooking the sea",
  },
  {
    key: "hoian-lantern",
    label: "Hội An lanterns",
    group: "culture",
    alt: "Colorful silk lanterns glowing in a Hội An lantern shop at night",
  },
  {
    key: "mountain-temple",
    label: "Mountain temple",
    group: "culture",
    alt: "Golden ornaments on a temple roof overlooking misty mountains at sunrise",
  },
] as const satisfies readonly CoverEntry[];

export type CoverKey = (typeof COVERS)[number]["key"];

export const COVER_KEYS: readonly CoverKey[] = COVERS.map((cover) => cover.key);

const coverKeySet: ReadonlySet<string> = new Set(COVER_KEYS);

/** Kiểm tra khóa ảnh bìa hợp lệ. */
export function isCoverKey(value: unknown): value is CoverKey {
  return typeof value === "string" && coverKeySet.has(value);
}

/** Lấy thông tin ảnh bìa theo khóa. */
export function getCover(key: string | null | undefined): CoverEntry | null {
  if (!isCoverKey(key)) return null;
  return COVERS.find((cover) => cover.key === key) ?? null;
}

export type CoverImageSize = 800 | 1600;

/** Tạo đường dẫn file ảnh bìa. */
export function coverImagePath(key: CoverKey, size: CoverImageSize): string {
  return `/covers/${key}-${size}.webp`;
}
