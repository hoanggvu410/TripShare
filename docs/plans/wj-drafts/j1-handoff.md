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
