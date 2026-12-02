# WJ-J5 community, landing, Explore, public plans: progress notes

Branch `wave-j/j5` in `D:/tripshare-worktrees/wave-j-j5`, from `c9e52c7`. Date 2026-12-02.

## Commits

- `6a41ec0` Explore (`ui/explore/**`, `app/[lang]/discover/**`, shared `ui/messages.ts`, `spend-label`,
  test helper `ui/i18n.fixture.ts`). `a2224ef` Explore menu/route vi tests. After these, the
  Orchestrator moved Explore to another agent (wave-j-x1): J5 no longer touches `ui/explore/**`
  or `app/[lang]/discover/**`.
- Detail: `ui/detail/**` + `app/[lang]/plans/[publicPlanId]/**`, `ui/api-errors.ts`.

## Design notes

- Server Components (`PublicPlanDetail`, `PlanSnapshotView`) take `locale?: Locale` (default `en`);
  the static `/plans/[id]` page reads `lang` from `params` only. Client components use `useMessages`.
- `loading.tsx` / `not-found.tsx` became Client Components (they get no params), as J1 did for
  `[lang]/not-found.tsx`.
- `apiErrorMessage(locale, code, serverMessage)`: en returns the server message unchanged; vi maps
  known codes (RATE_LIMITED, AI_UNAVAILABLE, AUTH_REQUIRED, ...) and keeps unknown codes' message.
- vi compact money is Intl `vi-VN` output: "1,2 Tr ₫" (CLDR capital "Tr"), so a card line reads
  "~1,2 Tr ₫/người/ngày".
- `findEnglishLeft(root, [dictionaries], extra)` lists every English dictionary string (whose vi
  differs) still found in text or aria-label/placeholder/title/alt; each vi test expects `[]`.

## Commands (file-scoped, `--maxWorkers=1`)

- Explore: `discover.test.tsx` 32/32; `sort-menu`, `plan-card-menu`, `discover/page` 20/20; `spend-label` 8/8.
- Detail: `ui/detail` + `app/[lang]/plans/[publicPlanId]` 6 files, 37 tests passed.
- Engagement: `ui/engagement/**` (+ new `engagement-stats.test.tsx`). `ui/engagement` + `ui/detail`: 9 files, 59 tests passed.
- Publication: `ui/publication/**` 1 file, 31 tests passed. "Share plan"/"Stop sharing" map to the glossary Công khai / Ẩn khỏi cộng đồng.
- Draft: `ui/draft/**` 6 files, 60 tests passed. Helpers in `plan-draft-options.ts`/`plan-draft-api.ts` take a trailing `locale` (default en). The D9 privacy notice is translated for vi (en stays verbatim).
- Assistant: `ui/assistant/**` 4 files, 42 tests passed. Stream/API error codes go through `apiErrorMessage`; the 4 suggested questions are translated (they are sent as the user message when clicked).
- Landing: `app/[lang]/(landing)/**` 4 files, 18 tests passed. `LandingPage` takes `locale` (page and slot `default` read `params.lang`); `AuthRouteModal` titles via `useMessages`. Sample trips, receipt items and photo credits stay English; transfers ("Trang pays Minh") and postcard meta are worded per locale. J2 note: `(auth)/login|register/page.tsx` render `<LandingPage />` without `locale` (English behind the popup until J2 passes it).

## Final gates (once, at the end)

- `corepack pnpm typecheck`: exit 0 (after fixing 2 test-only type errors).
- `corepack pnpm lint`: exit 0, 0 errors (2 unused-import warnings in my test, then fixed; `eslint` on owned paths exit 0).
- `corepack pnpm format:check`: "All matched files use Prettier code style!".
- `node scripts/check-client-boundary.mjs`: "checked 73 client entry files, 0 server leak(s)".
