/** Shown under the Explore search when fewer than four destinations have been published. */
export const FALLBACK_DESTINATIONS = ["Đà Nẵng", "Hội An", "Tokyo", "Paris"] as const;

export const DESTINATION_SUGGESTION_COUNT = 4;

/**
 * Most-published destinations first, then the fallback list, without case-insensitive
 * duplicates, capped at `count`.
 */
/** Gộp điểm đến phổ biến với danh sách dự phòng, bỏ trùng. */
export function mergeDestinationSuggestions(
  popular: readonly string[],
  count = DESTINATION_SUGGESTION_COUNT,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of [...popular, ...FALLBACK_DESTINATIONS]) {
    const value = candidate.trim();
    const key = value.toLocaleLowerCase("vi");
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length === count) break;
  }
  return result;
}
