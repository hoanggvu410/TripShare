# WJ-J1 i18n core, toggle, shared text: long evidence

Branch `wave-j/wj` in `D:/tripshare-worktrees/wave-j`, from `4fa8889`. Date 2026-12-02.

## Progress log

- Commit 1 `5588fda` (core): `src/shared/i18n/{locales,messages,locale-provider,format,locale-cookie}` with tests;
  `formatCalendarDate`/`formatCalendarRange`/`formatInstant`, `plural`, `formatAmount`/`formatMoney`
  take an optional trailing `locale` (default `"en"`); `src/proxy.ts` imports `isLocale`,
  `LOCALE_COOKIE`, `LOCALE_COOKIE_MAX_AGE`, `resolveLocale` from `src/shared/i18n/locales.ts`.
  - `vitest run --maxWorkers=2 src/shared/i18n src/shared/format src/shared/money src/proxy.test.ts`:
    9 files, 67 tests passed.
  - `corepack pnpm typecheck`: no errors. `eslint` on the touched files: clean.
- Commit 2 `20ca079` (shared text): `src/shared/layout/messages.ts` (`layoutMessages`), `src/shared/ui/messages.ts`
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

## Acceptance evidence (after commit 2)

- `corepack pnpm exec vitest run --config vitest.config.mts --maxWorkers=2` (full unit): 131 files,
  1244 tests passed, exit 0.
- `corepack pnpm build`: exit 0. `/[lang]` → `● /en`, `● /vi`; `/[lang]/login`, `/[lang]/register`,
  `/[lang]/(.)login`, `/[lang]/(.)register`, `/[lang]/forgot-password` → `●` for en and vi;
  `● /[lang]/plans/[publicPlanId]`; `ƒ Proxy (Middleware)`; `✓ globalNotFound`.
  `/_not-found` is `ƒ`: `global-not-found.tsx` now reads the locale cookie and `Accept-Language`
  (the same order as the proxy), so a 404 renders per request in the visitor's language.
  Two Turbopack "Dynamic filesystem access" warnings come from `shared/storage/photo-storage.ts`
  (pre-existing, not touched).
- `node scripts/check-test-db.mjs`: `host=localhost db=tripshare_test`.
- `CI=1 corepack pnpm exec playwright test --config <temp 3100 config> landing-flow auth-flow
  trip-flow zz-j1-shots`: 20 passed (3.3 m): auth-flow 6, landing-flow 3, trip-flow 1, plus 10
  temporary evidence tests (spec and config deleted, never committed).

## Browser check (temporary spec, dev server on 3100)

- `/discover` signed out, no cookie, `Accept-Language: en-US`: `lang="en"`, "Explore".
  Click radio "Tiếng Việt" → page reloads → `lang="vi"`, links "Khám phá", "Chuyến đi của tôi",
  radio "Tiếng Việt" `aria-checked=true`. Cookie: `tripshare-locale=vi`, path `/`, expires +1 year,
  `httpOnly:false`, `sameSite:Lax`, `secure:false` (http). Reload → still vi. `/login` → vi.
  `/this-page-does-not-exist` → `lang="vi"`, heading "Lạc khỏi bản đồ.", title
  "Không tìm thấy trang · TripShare". Click "English" → reload → `lang="en"`, "Explore".

## Toggle measurements (Playwright `getBoundingClientRect`)

| Viewport  | Theme       | Pill          | Segments            | Hit area                    | Checked colours   | Edge              |
| --------- | ----------- | ------------- | ------------------- | --------------------------- | ----------------- | ----------------- |
| 1440      | light       | 91×36         | 41×28, 40×28        | 28 + 2×8 px `::after` = 44  | `#204ecf` / white | dashed `#9a8a83`  |
| 1440      | dark        | 91×36         | same                | 44                          | `#3d6aea` / white | dashed `#8794b3`  |
| 390 sheet | light, dark | 122×52        | 44 high each        | 44                          | as above          | as above          |
| 1024 vi   | light       | toggle x 857  | New Trip ends x 762 | no overlap                  |                   |                   |

Screenshots (all < 32 KB, committed): `docs/plans/wj-drafts/j1-desktop-{light,dark}-{en,vi}.png`
(1440 header), `j1-mobile-{light,dark}-{en,vi}.png` (390×844, sheet open),
`j1-desktop1024-light-vi.png`. `impeccable detect` on the toggle and navbar: `[]`.

## Decisions taken inside the contract

- Arrow keys move focus between EN and VI; Space/Enter/click switches. Arrows do not switch,
  because switching reloads the page (APG radio groups normally check on arrow).
- Radio names are "English" / "Tiếng Việt" with `lang` on each; visible text "EN" / "VI".
- Mobile row label is bilingual and constant, "Language / Ngôn ngữ" (`aria-hidden`; the
  radiogroup carries the localized name), so someone stuck in the wrong language can find it.
- Checked segment uses `bg-primary-fill` in both themes (visible on dark without
  `--control-selected-edge`, which is meant for surface-on-muted segmented controls).
- `global-error.tsx`: English on the server and during hydration, then the cookie locale via
  `useSyncExternalStore` (no hydration mismatch).
- Vietnamese dates are built from parts (like English) and asserted equal to Intl `vi-VN` output in
  `format.test.ts`, so server and browser ICU versions cannot disagree. Date-time in vi is
  `19:15, 17 thg 10, 2026` (Intl prints `19:15 17 thg 10, 2026`; the comma separates the numbers).
- vi money uses a decimal comma (`1.234,50 USD`), because the grouping separator is a dot.
- Nav "Expenses" → "Chi tiêu"; "New Trip" → "Tạo chuyến đi" (verb on buttons, §4.4).
- No PRODUCT.md/DESIGN.md: the impeccable pass used the incumbent UI-02 code as authority (run as a
  subagent, no way to ask the user).
