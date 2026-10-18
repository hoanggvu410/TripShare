/**
 * A count with its noun: `plural(1, "place")` is "1 place", `plural(2, "place")` is "2 places".
 * Pass the plural form when it is not the singular plus "s", e.g. `plural(n, "person", "people")`.
 */
export function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
