# Task Contracts: UI-01 P1 (T5–T9)

Shared header for every contract below:

- Milestone: UI-01 (post-REF-01 maintenance; not M9)
- Role: FRONTEND
- Baseline: branch `ui/ui-01-p1` from `main` @ `e85b32e` (UI-01 P0 merged)
- Parallel group: sequential T5 → T6 → T7 → T8 → T9
- Forbidden for all: `prisma/**`, `src/generated/**`, any `src/modules/*/server/**` or `domain/**` logic, API routes, DTOs, `package.json`, lockfile, `eslint.config.mjs`, `src/shared/layout/**`, global nav; all files not listed under a task's Allowed files
- Frozen contracts: `docs/plans/22-ui-01-consistency-plan.md` (D1–D8, D5 amended), `docs/13-ui-ux-spec.md` §7, AGENTS.md module boundaries
- Required tests for all: colocated component tests for changed behavior; `gates` skill mode `full`; Playwright MCP screenshots at 1440 and 390 for touched screens. `test:e2e` deferred until UI-01 is complete (user decision 2026-10-18), but any E2E selector broken by a change is fixed in the same task.
- Stop conditions for all: needs an API/DTO/schema change, a new dependency, a change to permissions or realtime semantics, or a product decision not recorded in the plan.
- Handoff: `docs/agents/handoff-template.md`.

## UI-01-T5 — Expenses list and mobile order

- Objective: the expense list reads as a list, not as a stack of blue bands; on mobile the "who owes whom" summary comes before the list.
- Allowed files: `src/modules/expenses/ui/expense-item.tsx`, `src/modules/expenses/ui/expense-dashboard.tsx`, `src/modules/expenses/ui/expense-dashboard.test.tsx`, new `src/modules/expenses/ui/category-icon.tsx` (+ test), `src/test/e2e/expense-flow.spec.ts` (selectors only, if broken).
- Acceptance:
  - "View split" is a compact disclosure on the expense row (button with `aria-expanded`, or `<details>` styled inline), no full-width tinted band; split details still reachable by keyboard.
  - Each expense shows a category icon (Accommodation, Transport, Food, Activities, Shopping, fallback) instead of the same receipt icon on every row.
  - Below the `xl` breakpoint, Suggested transfers and Group balances render before the expense list; desktop two-column layout unchanged. DOM/reading order follows the visual order.
  - Amounts, split math and edit/delete permissions unchanged.

## UI-01-T6 — Destination identity (D8)

- Objective: trips and public plans get a recognizable, deterministic visual mark from their destination, without uploads.
- Allowed files: new `src/shared/ui/destination-mark.tsx` (+ test), `src/modules/trips/ui/directory/trip-directory.tsx` (+ test), `src/modules/community/ui/explore/discover.tsx` (+ test).
- Acceptance:
  - The same destination always yields the same color (from the approved palette: Crab, Sand Dollar, Vista Blue, Deep Ocean, Butterscotch) and the same initials (first letters of the first place segment, Vietnamese diacritics kept, e.g. "Đà Nẵng & Hội An, Việt Nam" → "ĐN").
  - Text on the mark meets WCAG AA contrast in light and dark.
  - My Trips thumbnails use the mark instead of the hard-coded emoji list; Explore cards use it instead of the index-based tone and the empty color block shrinks to a compact header.
  - The mark is decorative (`aria-hidden`); names stay in text.

## UI-01-T7 — Overview details

- Objective: Overview cards say more with less.
- Allowed files: `src/app/trips/[tripId]/_components/overview/{trip-overview-bento,trip-overview-styles,trip-overview-data}.tsx|ts` and their tests.
- Acceptance:
  - An ongoing trip shows "Day N of M" in the timeline ring (calendar days in `Asia/Ho_Chi_Minh`, same basis as `todayInHoChiMinh`); upcoming/completed unchanged.
  - Recent expenses use the T5 category icon instead of a category letter; titles truncate later (two lines, or wider column) so "Arashiyama bicycle rental" is readable at 1440.
  - Hero decoration no longer overlaps text, and the orange half-circle is not clipped at the card edge (moved from P2 because the same file is touched).
  - Amendment (Orchestrator, during T7): the small route dot under the text is removed. Re-anchoring the art to keep the sun whole (`xMaxYMid slice`) moved the sun over the destination chip and greeting, so the original `xMidYMid slice` stays: the sun peeking from the right edge is treated as intended design.

## UI-01-T8 — Plan realtime connecting state

- Objective: while the realtime room connects, the Plan tab shows one status and a skeleton instead of a doubled "Connecting…" and an empty area.
- Allowed files: `src/modules/planning/ui/realtime-plan-boundary.tsx`, `src/modules/planning/ui/collaborative-plan-workspace.tsx`, `src/modules/planning/ui/plan-place-workspace.tsx` and their tests.
- Acceptance:
  - One connection indicator (badge) with the Reconnect action only when reconnecting/failed.
  - A day-list skeleton occupies the itinerary area while connecting.
  - Amendment (Orchestrator, during T8): if the first attempt is still pending after 10 s, Reconnect also appears. Without it a network that blocks the realtime socket (seen in the test browser: `realtime-auth` 200 but no room status events) would leave the skeleton with no way to retry, a regression from the previous always-visible Reconnect.
  - No change to realtime authorization, Yjs ownership or write paths. Showing the SQL read-model itinerary read-only while connecting is **out of scope** unless the user approves decision D9 in the plan.

## UI-01-T9 — Publication and public detail

- Objective: owners can open what they shared; the public page stops repeating itself.
- Allowed files: `src/modules/community/ui/publication/publication-management.tsx` (+ test), `src/modules/community/ui/detail/public-plan-detail.tsx` (+ test), `src/test/e2e/community-flow.spec.ts` and `publication-flow.spec.ts` (selectors only, if broken).
- Acceptance:
  - A published plan shows a "View public page" link to `/plans/{id}` in the publication panel; not shown when sharing is stopped.
  - "Shared on 17 Oct 2026, 19:15" no longer wraps between "Shared" and "on" (P2 follow-up folded in).
  - Public detail: the per-day "ITINERARY" eyebrow is removed; the "Places in this itinerary" grid that repeats the day items is removed; the map column stays sticky on wide screens.
  - Privacy allowlist and snapshot data unchanged.
