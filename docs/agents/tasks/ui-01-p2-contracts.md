# Task Contracts: UI-01 P2 (T10–T11)

Shared header (same rules as `ui-01-p1-contracts.md`):

- Milestone: UI-01 (post-REF-01 maintenance; not M9). Role: FRONTEND.
- Baseline: `ui/ui-01-p1` after UI-01 P1 verification fixes. Sequential T10 → T11.
- Forbidden for all: `prisma/**`, `src/generated/**`, `src/modules/*/server/**` and `domain/**` logic, API routes, DTOs, `package.json`, lockfile, `eslint.config.mjs`, `next.config.*`; all files not listed under a task's Allowed files.
- Frozen contracts: plan `docs/plans/22-ui-01-consistency-plan.md` (D1–D9), `docs/13-ui-ux-spec.md` §7, AGENTS.md.
- Required tests: colocated tests for changed behavior; `gates` mode `full`; Playwright MCP screenshots for touched screens. E2E deferred to the end of UI-01.
- Stop conditions: API/DTO/schema/permission change, new dependency, or an unrecorded product decision.
- Decided by the Orchestrator under the user's delegation (2026-10-18), recorded in the plan: Explore card dates stay UTC (user, 2026-10-18); no compact mobile summary cards (large money values overflow a 2-column grid at 390 px); `/favicon.ico` stays unmapped (browsers use `/icon.svg`; adding a route or config is outside UI scope); the Explore `caret-color` hydration warning is only reproducible under browser automation and is not changed.

## UI-01-T10 — Polish and accessibility

- Allowed files:
  - `src/modules/trips/ui/trip-tabs.tsx` (+ test)
  - `src/shared/layout/brand.tsx`, new `src/shared/layout/brand-wordmark.tsx`, `src/shared/layout/brand.test.tsx`
  - `src/modules/planning/ui/place-map.tsx`
  - new `src/shared/format/plural.ts` (+ test); plural call sites in `src/modules/planning/ui/{realtime-plan-boundary,plan-place-workspace,collaborative-plan-workspace}.tsx`, `src/modules/expenses/ui/expense-dashboard.tsx`, `src/app/trips/[tripId]/members/page.tsx`, `src/app/trips/[tripId]/_components/overview/trip-overview-bento.tsx`
  - Avatar double-read call sites: `src/app/trips/[tripId]/_components/overview/trip-overview-bento.tsx`, `src/app/trips/[tripId]/members/page.tsx`, `src/modules/expenses/ui/expense-dashboard.tsx`
    - Amendment (Orchestrator, during T10): the same pattern also appears in `src/app/profile/page.tsx`, `src/modules/community/ui/explore/discover.tsx`, `src/modules/community/ui/detail/public-plan-detail.tsx` and the comment list in `src/modules/planning/ui/plan-place-workspace.tsx`; they are in scope. The navbar avatar is not: its link has its own `aria-label`.
  - `src/app/trips/[tripId]/error.tsx` (copy only)
  - `src/app/ui-kit/page.tsx` (sample date strings only)
  - matching tests
- Acceptance:
  - Trip tabs: on small screens the overflowing tab row shows a fade at the right edge and no browser scrollbar; desktop unchanged; keyboard focus still scrolls tabs into view.
    - Amendment (Orchestrator, during T10): at 390 px the Members tab started off-screen, so `trip-tabs.tsx` becomes a client component that scrolls the current tab clear of the fade on load (horizontal only; the page does not move).
  - Wordmark: inline SVG colored by tokens (`--primary` for "Trip", `--accent-coral` for "Share") so it follows light/dark; decorative inside the labelled brand link; same size as before.
  - Map markers have an accessible name "N. Place name" set as an attribute (no HTML string built from user data).
  - Counts read "1 place / 2 places", "1 person online / 2 people online", "1 expense recorded", "1 person / 3 people".
  - Where a visible name sits next to an `Avatar`, the avatar's hidden name is not announced a second time.
  - Trip error copy no longer says "trip overview" (it covers every tab).
  - ui-kit sample dates follow D1.

## UI-01-T11 — Cleanup from the P0 verifier

- Allowed files: `src/app/trips/[tripId]/_components/overview/trip-overview-data.ts` (+ test), `src/shared/layout/expense-trip-picker.tsx` (+ test), `src/shared/layout/global-navbar.test.tsx`, `src/app/icon.svg`.
- Acceptance:
  - `tripOverviewAccess` (no production caller) and its test are removed.
  - `ExpenseTripPicker` loses the unused `active` prop and its `aria-current` branch, so the picker can never be marked current (D4); its test asserts that instead.
  - Navbar tests gain a `/trips/<id>` row and a check that the mobile picker is never `aria-current`.
  - ~~`src/app/icon.svg` drops the embedded C2PA `<metadata>` block; the rendered icon is unchanged.~~ Not done (Orchestrator, during T11): the block is a C2PA provenance manifest stating that Claude produced the file. Removing AI-provenance data is left to the user, not done as cleanup; the cost is about 9 KB on a cached icon.

## P2 verification follow-ups (Orchestrator, 2026-10-18)

Verifier: PASS for `04eac83..dc405ab` with four Minors and six Notes. Fixed on `ui/ui-01-p1`:

- M1: the remaining hard-coded plurals use the singular for one: "1 saved place" (`plan-place-workspace.tsx`), "1 category" in the Overview spending donut (`trip-overview-bento.tsx`), "1 day · … shared" (`publication-management.tsx`, added to scope).
- M2: on the Plan tab, "Connected" with no synced plan yet counts as still loading (skeleton, no Reconnect until the slow-connect timer). The provider fetches the document after the room connects; the test drives a mocked room through that window.
- M3: `src/test/e2e/plan-flow.spec.ts` (assigned for the end-of-UI-01 E2E run) opens the place from the "Saved places" region, because map markers are now named "N. Place name" as well.
- M4: tests for the singular counts and the hidden avatars on the Plan workspace, realtime boundary, Members page, profile, Explore card and public plan detail.
- N1: the on-load tab scroll reads the scroller's computed `scroll-padding-right` (the 2rem fade) instead of assuming 32 px.
- N3 (added to scope, `expense-dashboard.tsx`): a suggested transfer reads "Linh pays Mai" to screen readers; the arrow stays decorative.
- Not changed: N2 (a marker's native `title` keeps the name from when Leaflet created it; predates UI-01), N4 (keep `public/brand/tripshare-wordmark.svg` and `brand-wordmark.tsx` in sync), N5 (a jsdom "navigation" message from an unchanged test), N6 (`icon.svg` provenance kept, see T11).

## UI-01-T12 — Border-color utilities take effect (user-approved 2026-10-18)

- Cause: since M0 (`ea617c5`), `src/app/globals.css` sets `* { border-color: var(--border); }` outside any cascade layer. Unlayered styles beat every rule in Tailwind's `@layer utilities`, so all `border-<color>` classes render as `--border`.
- Allowed files: `src/app/globals.css` (move that rule into `@layer base`, same selector and value), a new colocated regression test, `docs/plans/22-ui-01-consistency-plan.md`, this file.
  - Amendment (Orchestrator, during T12): `src/app/trips/[tripId]/_components/management/trip-management-dialog.tsx`. The Manage & share trigger in the shared workspace top bar used the Overview-only `--ov-line`/`--ov-panel`/`--ov-blue` variables; on Plan, Expenses and Members they are undefined, so once utilities won, its border fell back to `currentColor` (dark). It now uses the secondary button's global tokens; the Overview maps `--border`, `--surface` and `--ring` to the same `--ov-*` values, so the Overview looks the same.
- Acceptance:
  - Border-color utilities apply: the active trip tab underline is `--primary`, inactive tabs are transparent, `outline` buttons have a primary border, `hero` cards have no visible border, badges, inputs, alerts and the New Trip pill use their own tints, avatars get the `--surface` ring.
  - Elements without a border-color utility keep `var(--border)`; pseudo-elements are unchanged.
  - A computed border-color diff before and after the change, on the affected screens in light and dark, shows only elements that carry a border-color utility. Screenshots of the changed areas are reviewed.
  - `gates` full passes.
- Result (2026-10-18): computed border colors of every bordered element on 11 screens (Explore, a public plan, My Trips, the trip's Overview, Plan, Expenses and Members, profile, new trip, ui-kit, Manage & share dialog), light and dark, before and after. A control run without the change reported no differences. After the change every difference is an element with a border-color class: `border-yellow` (New Trip), `border-surface` (avatar rings), `border-primary/15`, `border-yellow/35`, `border-coral/20` (badges), `border-primary` and `border-transparent` (trip tabs, selected items, outline button), `border-primary-soft` (expense split list), `aria-invalid:border-coral` (invalid input). Screenshots: Members light/dark at 1440, Expenses and ui-kit at 1440, trip tabs at 390.
