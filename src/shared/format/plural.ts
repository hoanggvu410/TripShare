import type { Locale } from "@/shared/i18n/locales";

/**
 * A count with its noun: `plural(1, "place")` is "1 place", `plural(2, "place")` is "2 places".
 * Pass the plural form when it is not the singular plus "s", e.g. `plural(n, "person", "people")`.
 * Vietnamese nouns have no plural form: `plural(2, "địa điểm", undefined, "vi")` is "2 địa điểm".
 */
/** Ghép số với danh từ theo ngôn ngữ. */
export function plural(
  count: number,
  singular: string,
  pluralForm = `${singular}s`,
  locale: Locale = "en",
) {
  if (locale === "vi") return `${count} ${singular}`;
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
