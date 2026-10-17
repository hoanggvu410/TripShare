# Task Contract: UI-01-T0 — Typography tokens and fonts

- Task ID: UI-01-T0
- Milestone: UI-01 (post-REF-01 maintenance; not M9)
- Role: FRONTEND (owner of `src/app/layout.tsx` font setup and `src/app/globals.css` while T0 runs)
- Baseline: branch `ui/ui-01-p0` at the commit that adds this contract
- Objective: Replace Be Vietnam Pro + Lora with Plus Jakarta Sans + Bricolage Grotesque through role tokens (D5 amended 2026-10-17).
- Dependencies: UI-01 plan approval; D5 amendment by user (2026-10-17)
- Parallel group: sequential (first P0 task)

## Allowed files

- `src/app/layout.tsx` (font imports/variables only)
- `src/app/globals.css` (font tokens and font rules only)
- className-only edits on headings, trip names and money values in:
  - `src/app/discover/{page,loading,error}.tsx`, `src/app/invites/accept/page.tsx`
  - `src/app/plans/[publicPlanId]/{not-found,error}.tsx`
  - `src/app/trips/{page,error}.tsx`, `src/app/trips/new/page.tsx`, `src/app/profile/page.tsx`
  - `src/app/trips/[tripId]/{error.tsx,expenses/page.tsx,members/page.tsx}`
  - `src/app/trips/[tripId]/_components/overview/{trip-overview-bento,trip-overview-styles}.tsx`
  - `src/modules/expenses/ui/expense-dashboard.tsx`, `src/modules/trips/ui/{trip-header,summary-card}.tsx`
  - `src/modules/trips/ui/directory/trip-directory.tsx`, `src/modules/trips/ui/members/invite-accept.tsx`
  - `src/modules/community/ui/explore/discover.tsx`, `src/modules/community/ui/detail/public-plan-detail.tsx`
  - `src/modules/planning/ui/plan-place-workspace.tsx`
  - `src/modules/identity/ui/{auth-shell,auth-forms}.tsx`
- `docs/13-ui-ux-spec.md` (§7 Typography and the summary entry only)

## Forbidden files

- HTML structure, heading levels, copy, logic, props, `prisma/**`, `package.json`, lockfile
- all files not listed under Allowed files

## Frozen contracts

- Fonts via `next/font/google`, variable (no `weight`), `subsets: ["latin", "vietnamese"]`, `display: "swap"`.
- Tokens in `@theme inline`: `--font-display` (Bricolage Grotesque → utility `font-display`), `--font-sans` (Plus Jakarta Sans, default body). `--font-editorial` and `.font-editorial` are removed.
- `font-display`: Explore hero, trip name in `TripHeader` and the Overview hero, page `h1`, section `h2` — only where the rendered size is ≥ 20px (`text-xl` and up).
- `font-sans`: card/dialog `h3`, member names, labels, body, buttons, and any `h1`/`h2` rendered below 20px (for example Overview bento card titles).
- Money values: `font-sans` + `tabular-nums`.
- The repository does not use Geist or Geist Mono; nothing to keep.

## Required tests

- `gates` skill, mode `full`.
- `rg -n "font-editorial|font-lora|be-vietnam|Be_Vietnam|Lora" src` returns nothing.
- Playwright MCP screenshots (1440 light) of Explore, My Trips, Trip Overview, Expenses and Login, checking Vietnamese diacritics render in both fonts.

## Stop conditions

- A heading needs a level, structure or copy change to look right.
- A size rule conflicts with an existing component API.

## Acceptance criteria

- Network requests load only the two new font families; no serif remains.
- Headings follow the placement rules above; money columns align with tabular figures.

## Handoff format

- Use `docs/agents/handoff-template.md`.
