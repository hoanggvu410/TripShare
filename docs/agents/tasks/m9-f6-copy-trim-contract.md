# Task Contract: M9-F6 — Trim helper copy across the UI

- Milestone: M9 (UI polish requested by the user 2026-10-21; no feature change)
- Role: FRONTEND
- Baseline: `main` @ the commit that adds this file; branch `agent/m9/f6-copy-trim`
- Objective: the app reads cleaner. Remove explanatory sub-lines that restate what the UI already shows, and shorten the rest. A first-visit onboarding guide will come later, so screens do not need to teach.

## User examples (do these)

- "Back to My Trips" → "Back" (`src/modules/trips/ui/trip-header.tsx:47`, `src/app/trips/[tripId]/_components/workspace/trip-workspace-shell.tsx:42`)
- Remove: "Every expense shows who paid and how it was split." (`src/modules/expenses/ui/expense-dashboard.tsx:440`), "Your total share across all expenses" (`:298`), "Based on current balances" (`:308`), "Suggested transfers are calculated from current group balances." (`src/modules/expenses/ui/settle-up.tsx:167`).

## Rules for everything else

- **Remove** section sub-descriptions under headings, card helper lines, page intros and hints that repeat the heading or describe obvious behavior (e.g. "Track each expense and see who owes whom.", "See where the stops … are located.").
- **Shorten** what must stay to a few words (button labels, empty states, confirmations): e.g. "No transfers are needed right now." → "All settled", "Tick a transfer once the money is sent. Only the payer or the receiver can tick it." → remove (the disabled reason below covers it) or ≤ 6 words.
- **Keep** (may shorten, never remove): error and failure messages; empty states (shortened); the reason a control is disabled for this user (e.g. "Only A or B can mark this" — keep, short); destructive-action confirmations; legal/attribution text (OpenStreetMap, CARTO, Photon); `sr-only` text, `aria-*` labels and accessible names (they are not visual clutter); form field labels and validation messages; dates, amounts, counts.
- English only; sentence case as today. Do not change layout, spacing tokens, components, logic, routes, data or APIs. Do not add new copy.
- Scope: user-facing screens — auth, Explore/discover, public plan detail, My Trips, new trip, trip workspace (Overview, Plan, Expenses, Members), Manage & share (cover, plan mode, publication, invite), Profile, navbar. Not `src/app/ui-kit/**`.

## Allowed files

- `src/app/**/*.tsx` and `src/modules/*/ui/**/*.tsx`, `src/shared/ui/**/*.tsx`, `src/shared/layout/**/*.tsx` — copy strings only
- their colocated tests, and `src/test/e2e/*.spec.ts` — only where an assertion depends on removed/changed copy (update the expected text; never delete an assertion that checks behavior)
- `docs/13-ui-ux-spec.md` — where it quotes changed copy

## Forbidden

- `prisma/**`, `src/modules/*/server/**`, `src/modules/*/domain/**`, API routes, DTOs, server error messages, `package.json`, lockfile, config, `.github/**`, `.env*` (never read)

## Required

- `gates` skill mode `full`. Do not run `test:e2e`; do not start/stop processes (the Orchestrator runs E2E and screenshots).
- Handoff includes a table: file:line | before | after (or "removed") | rule applied. Group by screen.

## Stop conditions

- A string that is also a server/API message or used as an accessible name in a way that a change would break an a11y test meaningfully → keep it and list it.
- Any need to change layout or logic to remove a line → list it instead.
