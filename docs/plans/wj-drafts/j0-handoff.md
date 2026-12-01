# WJ-J0 routing spike: long evidence

Branch `wave-j/wj` in `D:/tripshare-worktrees/wave-j`, from `0a5cef8`. Date 2026-12-01.

## Moved paths (`git mv`, 69 files)

`src/app/X` → `src/app/[lang]/X` for X in: `(auth)/`, `(landing)/` (including `@modal/(.)login`,
`@modal/(.)register`, `@modal/default.tsx`, `default.tsx`, `layout.tsx`, `_components/`),
`_components/`, `discover/`, `invites/`, `plans/`, `profile/`, `trips/`, `ui-kit/`, `layout.tsx`,
`error.tsx`, `error.test.tsx`, `not-found.tsx`. The full list: `git diff --name-status -M 0a5cef8 HEAD`.

Stayed at `src/app/`: `api/`, `global-error.tsx`, `globals.css`, `globals-css.test.ts`, `icon.svg`.
New at `src/app/`: `global-not-found.tsx`, `fonts.ts` (fonts and the theme script shared by the root
layout and the global 404). New: `src/proxy.ts`, `src/proxy.test.ts`.

Import specifiers `@/app/…` → `@/app/[lang]/…` in 35 files (pages, `_components`, colocated tests,
`vi.mock` paths). `@/app/api/…` unchanged. The root layout types `params` by hand because CI runs
`tsc` before `next build` generates `LayoutProps`.

## Dev server, port 3100, real `.env.local` (curl)

| Path | Cookie vi | Cookie en | Accept-Language vi-VN | Accept-Language en-US |
| --- | --- | --- | --- | --- |
| `/` | 200 `lang="vi"` | 200 `lang="en"` | 200 `lang="vi"` | 200 `lang="en"` |
| `/login` | 200 vi | 200 en | 200 vi | 200 en |
| `/register` | 200 vi | 200 en | 200 vi | 200 en |
| `/discover` | 200 vi | 200 en | 200 vi | 200 en |
| `/trips` (signed out) | 307 → `/login` | 307 → `/login` | 307 → `/login` | 307 → `/login` |

- `/vi/login` → `308`, `location: /login`, `set-cookie: tripshare-locale=vi; Path=/; Max-Age=31536000; SameSite=lax` (no HttpOnly).
- `/en/discover?q=hoi` → `308`, `location: /discover?q=hoi`, cookie `en`. `/vi` → `308`, `location: /`.
- `GET /login` with cookie `vi`: no `Set-Cookie` header on the rewritten response (R6).
- `/this-does-not-exist` and `/trips/x/y/z` → 404 with the app's "Off the map" page, title
  "Page not found · TripShare" (`global-not-found.tsx`). Without it (first try) Next returned its bare
  default 404: no `lang`, no styles, no navbar. So `experimental.globalNotFound` **is required** (J-D7).
- `/fr/login` → 404 (rewritten to `/en/fr/login`, which matches nothing).

## Browser probe (temporary Playwright spec, deleted; same port-3100 server)

- Cookie vi: `/` has `lang="vi"`; clicking "Sign in" opens the "Welcome back" dialog at URL `/login`
  (intercepted `@modal`), `lang` still vi. landing-flow.spec also passed (popup from landing, typed /login).
- `/discover` (vi): navbar `aria-current` on `/discover`. Clicking a plan card: soft navigation (same
  document) to `/plans/m8-pagination-19`, `lang` vi, `aria-current` `/discover`. Hard reload of the
  plan page: vi; after setting the cookie to en and reloading: en.
- Cookie switched to en **without reload**, then a client navigation (My Trips → `/login`): the same
  document is kept and `<html lang>` becomes `en`. The new RSC payload follows the cookie; pages
  already in the client router cache would not. This supports J-D5 (write cookie + reload).
- Signed in (new account on the test DB): `/trips` with cookie vi → `lang="vi"`, cookie en → `"en"`.
- 0 hydration errors. One console error after the in-place locale switch: React "Encountered a script
  tag while rendering React component" (the theme `<script>` in the root layout re-rendered on the
  client because `[lang]` changed). It does not occur with J-D5's reload.

## Notes for J1

- `usePathname()` on the server returns the rewritten path (`/en/...`) for prerendered pages (Next
  docs, use-pathname "Avoid hydration mismatch with rewrites"). `GlobalNavbar` is safe today because
  static pages pass `activeHref`; keep it that way, or strip the locale prefix.
- `global-not-found.tsx` hard-codes `lang="en"`; J1 can choose the locale there.
- Stale path mentions outside this task's files: `public/landing/CREDITS.md` (`src/app/(landing)/…`),
  AGENTS.md example `src/app/trips/[tripId]/_components`, `eslint.config.mjs` comment (glob
  `src/app/**` still matches). `docs/agents/REPO-MAP.md` needs regenerating at closeout.
- The AGENTS.md count command `rg -c "import\(\"@/modules/planning" …` returns no matches on `main`
  too (the specifier sits on the next line). The count is still 1 per file.
