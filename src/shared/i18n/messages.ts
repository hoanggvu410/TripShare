import type { Locale } from "@/shared/i18n/locales";

// Plan 39 §4.1. Typed dictionaries, no ICU: a value is a string, or a small function for a string
// with parameters, e.g. `(count: number) => string` or `({ name }: { name: string }) => string`.

type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : T extends object
      ? { readonly [K in keyof T]: Widen<T[K]> }
      : T;

/**
 * The shape of another locale's dictionary: exactly the keys of `T` (missing and extra keys are
 * type errors on an object literal), with any string allowed where `T` has a string.
 *
 * ```ts
 * const en = { save: "Save", stops: (n: number) => `${n} stops` } as const;
 * const vi: Shape<typeof en> = { save: "Lưu", stops: (n) => `${n} điểm dừng` };
 * ```
 */
export type Shape<T> = Widen<T>;

/** One dictionary per locale. */
export type Messages<T> = { readonly [L in Locale]: Shape<T> };

/** `{ en, vi }` with `vi` checked against the keys of `en`. */
/** Khai báo bộ chữ tiếng Anh và tiếng Việt. */
export function defineMessages<T extends object>(en: T, vi: Shape<NoInfer<T>>): Messages<T> {
  return { en: en as Shape<T>, vi };
}
