# WJ-J1 i18n core, toggle, shared text: long evidence

Branch `wave-j/wj` in `D:/tripshare-worktrees/wave-j`, from `4fa8889`. Date 2026-12-02.

## Progress log

- Commit 1 (core): `src/shared/i18n/{locales,messages,locale-provider,format,locale-cookie}` with tests;
  `formatCalendarDate`/`formatCalendarRange`/`formatInstant`, `plural`, `formatAmount`/`formatMoney`
  take an optional trailing `locale` (default `"en"`); `src/proxy.ts` imports `isLocale`,
  `LOCALE_COOKIE`, `LOCALE_COOKIE_MAX_AGE`, `resolveLocale` from `src/shared/i18n/locales.ts`.
  - `vitest run --maxWorkers=2 src/shared/i18n src/shared/format src/shared/money src/proxy.test.ts`:
    9 files, 67 tests passed.
  - `corepack pnpm typecheck`: no errors. `eslint` on the touched files: clean.
- Shared text (commit 2, in progress): `src/shared/layout/messages.ts` (`layoutMessages`), `src/shared/ui/messages.ts`
  (`uiMessages`); `LocaleToggle` in `GlobalNavbar`/`StaticPageNavbar`; navbar, picker, Brand, Dialog,
  Sheet, Sonner, AvatarStack, PhotoStack, LocalTime; `[lang]/{layout,error,not-found}.tsx`,
  `global-not-found.tsx`, `global-error.tsx`.
  - typecheck exit 0; `corepack pnpm lint` clean; `format:check` "All matched files use Prettier code
    style!"; `node scripts/check-client-boundary.mjs` "checked 69 client entry files, 0 server leak(s)".
  - file tests: `src/shared/layout src/shared/ui src/app/[lang]/error.test.tsx` 13 files / 92 tests;
    `src/shared/ui/messages.test.tsx` + `src/app/[lang]/not-found.test.tsx` 2 files / 6 tests.

## `src/shared/i18n` exported API (frozen for J2–J5 once J1 merges)

`locales.ts` (pure; safe in proxy, server, client):
- `LOCALES: readonly ["en", "vi"]`, `type Locale = "en" | "vi"`, `DEFAULT_LOCALE: Locale = "en"`
- `LOCALE_COOKIE = "tripshare-locale"`, `LOCALE_COOKIE_MAX_AGE = 31536000`
- `INTL_LOCALE: Readonly<Record<Locale, string>>` = `{ en: "en-US", vi: "vi-VN" }`
- `isLocale(value: unknown): value is Locale`; `toLocale(value: string | null | undefined): Locale`
- `localeFromAcceptLanguage(header: string | null | undefined): Locale`
- `localeFromCookieHeader(cookieHeader: string | null | undefined): Locale | undefined`
- `resolveLocale({ cookie, acceptLanguage }: { cookie: string | null | undefined; acceptLanguage: string | null | undefined }): Locale`
- `stripLocalePrefix(pathname: string): string`

`messages.ts` (pure):
- `type Shape<T>`: same keys as `T` (recursive), string literals widened to `string`, functions keep their parameters
- `type Messages<T> = { readonly [L in Locale]: Shape<T> }`
- `defineMessages<T extends object>(en: T, vi: Shape<NoInfer<T>>): Messages<T>`

`locale-provider.tsx` (`"use client"`):
- `LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode })`
- `useLocale(): Locale` (`"en"` without a provider)
- `useMessages<T>(messages: Messages<T>): Shape<T>`

`format.ts` (pure; locale first):
- `formatDate(locale, value: string, options?: { year?: boolean }): string`
- `formatDateRange(locale, startDate: string, endDate: string): string`
- `formatTimestamp(locale, value: string | Date, format?: "date" | "datetime", timeZone?: string): string`
- `formatAmount(locale, amount: string): string`; `formatMoney(locale, amount: string, currency: string): string`
- `formatNumber(locale, value: number): string`
- `formatCount(locale, count: number, nouns: { en: readonly [one: string, other: string]; vi: string }): string`

`locale-cookie.ts` (browser only): `writeLocaleCookie(locale: Locale): void`, `reloadPage(): void`.

Lower level (optional trailing `locale`, default `"en"`, en output unchanged):
`formatCalendarDate(value, options?, locale?)`, `formatCalendarRange(start, end, locale?)`,
`formatInstant(value, format?, timeZone?, locale?)` in `shared/format/date.ts`;
`plural(count, singular, pluralForm?, locale?)`; `formatAmount(amount, locale?)`,
`formatMoney(amount, currency, locale?)` in `shared/money/format-money.ts`.
`LocalTime` reads `useLocale()` itself. `Brand` takes `locale?: Locale` (server-safe, no context).

Usage: Server Component: `const locale = toLocale((await params).lang); const t = xMessages[locale];`.
Client Component: `const t = useMessages(xMessages);` / `const locale = useLocale();`.
