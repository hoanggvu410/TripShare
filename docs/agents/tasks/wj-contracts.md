# Task Contracts: Wave J (O1, J0, J1, J2–J5, V1, O2)

## Shared header (applies to every task below)

- Milestone: Wave J, bilingual UI. Plan `docs/plans/39-wave-j-bilingual-ui-plan.md`, **FROZEN 2026-12-01**; glossary §4.5 approved. J-D7 (`next.config.ts` `experimental.globalNotFound`) is **not yet approved for `main`**: J0 may use it on its branch only and reports whether it is needed.
- Branches: integration branch `wave-j/wj` in `D:/tripshare-worktrees/wave-j`, from `main`. J0 works on that branch. J2–J5 may run in parallel worktrees `wave-j/j<n>` from `wave-j/wj` after J1 is merged there.
- Frozen once J1 merges: `src/shared/i18n/**` API (`Locale`, `LOCALES`, `DEFAULT_LOCALE`, `LOCALE_COOKIE`, `useLocale`, `LocaleProvider`, the message `Shape` type, locale-aware format helpers), the `src/app/[lang]/` tree, and `src/proxy.ts`. A needed change stops the task with a decision request.
- Forbidden for all, unless a block owns it: `package.json`, the lockfile, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, `vitest*.mts`, theme tokens, `src/auth.ts`, shared docs `docs/0x`, every `.env*` file. **No new dependency** (J-D4).
- Machine: one heavy job at a time. Parallel agents run only file-scoped Vitest with `--maxWorkers=1` plus one typecheck/lint/format at the end. No build, no E2E, no dev server in J2–J5; the Orchestrator runs them after merging. Port 3000 belongs to the user's dev server: use port 3100 through a temporary Playwright config, never committed.
- Start by reading only: `docs/agents/STATUS.md`, `docs/agents/REPO-MAP.md`, plan 39 (TL;DR, §2, §3 and your §4 subsection), this file. Next.js 16: read `node_modules/next/dist/docs/01-app/02-guides/internationalization.md` and `03-api-reference/03-file-conventions/{proxy,not-found}.md` before touching routing.
- Tests and E2E keep English as the default locale. Existing English selectors must keep passing without a provider.
- Commits: `feat(wj-<id>): …` / `fix(wj-<id>): …`, explicit paths only, ending with the attribution line from the session's system-reminder. Handoff: ≤ 40 lines plus one table; long evidence goes to `docs/plans/wj-drafts/<id>-handoff.md`.
- Stop conditions: a new dependency; routing behaviour that differs from the Next 16 docs; a static page (`/`, `/login`, `/register`, `/plans/[id]`) turning dynamic; the `@modal` intercepting routes breaking; any product decision not in plan 39.

## J0 — Routing spike (FRONTEND; owns routing, `src/proxy.ts`, `next.config.ts` on the branch)

- Goal: prove plan 39 §4.2 on this codebase with **no translation yet**.
  1. `git mv` the page tree into `src/app/[lang]/` (keep `api/`, `global-error.tsx`, `globals.css`, `icon.svg` at the root).
  2. Add `[lang]/layout.tsx` with `generateStaticParams` (`en`, `vi`), `<html lang>` and `notFound()` for other values.
  3. Add `src/proxy.ts` (cookie `tripshare-locale` → `Accept-Language` → `en`; rewrite to `/{lang}{path}`; 308 from `/en/...` and `/vi/...` to the bare path).
  4. Add `global-not-found.tsx` if a 404 for an unknown URL needs it.
  5. Make `revalidatePublicPlanPage` revalidate both locales.
- Proof required, each with its command and output:
  - `corepack pnpm typecheck`, `lint`, `format:check`, the full unit suite (`--maxWorkers=2`).
  - `corepack pnpm build`: `/`, `/login`, `/register` stay `○` or `●`, and `/plans/[publicPlanId]` stays `●`, now for both locales.
  - E2E `landing-flow`, `auth-flow`, `community-flow` in one Playwright command on port 3100 with `CI=1`.
  - The `@modal` login/register from the landing page still opens.
  - A dev-server check: the cookie `vi` vs `en` yields `<html lang="vi">` vs `"en"` on `/`, `/login`, `/discover`, `/trips`.
- Not in scope: any text translation, the toggle, message files.
- Report also: whether `globalNotFound` was needed (J-D7), and the exact list of moved paths. The Vercel preview check (cache HIT per locale, TTFB) is done by the Orchestrator after J0 is pushed to a preview branch.

## J1 — i18n core, toggle, shared text (FRONTEND; owns `src/shared/**`)

- Depends on J0 PASS and the preview check.
- Build plan 39 §4.1 and §4.3: `src/shared/i18n/{locales,messages,locale-provider,format}.ts(x)` with tests; `locale-toggle.tsx` in `GlobalNavbar` and `StaticPageNavbar` (desktop pill EN | VI, mobile row in the sheet, cookie + `window.location.reload()`, `role="radiogroup"`); translate `src/shared/layout`, `src/shared/ui` default strings, `error`, `not-found`, `global-not-found`. Locale-aware `formatCalendarDate`, `formatMoney`, `plural` with `en` default.
- Acceptance: file tests + typecheck, lint, format; screenshots of the toggle at 1440 and 390 px, light and dark, by the Orchestrator.

## J2–J5 — Translate by module (FRONTEND, parallel)

- Ownership table: plan 39 §4.4. Each task owns its module's `ui/` files, a new `src/modules/<module>/ui/messages.ts`, and the listed `src/app/[lang]/**` routes. `src/app/[lang]/trips/[tripId]/_components/**` belongs to J3.
- Use only glossary §4.5 terms. Vietnamese style per §4.4: sentence case, "bạn", verbs on buttons.
- Each touched component gets one test rendered with `vi` that finds Vietnamese text and no leftover English for that component.
- Acceptance: file-scoped tests, typecheck, lint, format.

## V1 / O2

- V1 (Orchestrator if the user keeps speed mode): full gates, build, full integration, every E2E spec, a new `locale-flow.spec.ts` (switch to VI on the landing page → sign in → trips → plan → expenses all Vietnamese → reload keeps it → back to EN), a scan for English left in `vi`, screenshots at 1440/390 light/dark in `vi`.
- O2: merge, push (deploys), production check of CDN cache per locale and TTFB, `plan-closeout`.
