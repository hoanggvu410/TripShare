# WJ-J4 planning + expenses in Vietnamese: progress notes

Branch `wave-j/j4` in `D:/tripshare-worktrees/wave-j-j4`, from `c9e52c7`. Date 2026-12-02.

## Commits

- `06fe937` feat: expenses UI + Expenses page (`src/modules/expenses/ui/messages.ts`, dashboard,
  settle-up, expense-item, page, loading, `expenses-vi.test.tsx`).
- `e71cda9` feat: planning UI + Plan page (`src/modules/planning/ui/messages.ts` and 13 UI files,
  page, loading).
- `636f44d` test: `planning-vi.test.tsx`, `realtime-plan-vi.test.tsx`.

## Evidence (all `--maxWorkers=1`, file-scoped)

- `vitest run src/modules/expenses/ui`: 4 files, 43 tests passed (3 existing English files unchanged).
- Planning existing tests, two batches: `plan-item-row, saved-place-picker, realtime-plan-boundary,
  plan-preview` 4 files / 30 passed; `place-search, plan-place-workspace, destination-combobox,
  place-map` 4 files / 32 passed.
- `vitest run planning-vi.test.tsx realtime-plan-vi.test.tsx`: 2 files, 12 passed.
- `corepack pnpm typecheck` exit 0; `corepack pnpm lint` exit 0; `corepack pnpm format:check`
  "All matched files use Prettier code style!"; `node scripts/check-client-boundary.mjs`
  "checked 71 client entry files, 0 server leak(s)".

## Decisions inside the contract

- API errors (J-D6): English keeps exactly today's text (expenses: server message; planning:
  status-based text). Vietnamese maps known codes (expenses: INVALID_SPLIT, INVALID_AMOUNT,
  EXPENSE_NOT_FOUND, NOT_RESOURCE_OWNER, FORBIDDEN, …; planning: PLACE_IN_USE, PLAN_READ_ONLY,
  RATE_LIMITED), else the status text (planning) or the server message (expenses).
- Category labels are display only (`categoryLabel`); stored values, filters and icons use the
  stored text. `accommodation` also shows "Lưu trú".
- Former-member labels come from the server in English (`{name} (left)`, `Former member`,
  `Traveler`). In `vi` the Expenses page rebuilds them (`localizeExpenseNames`); `en` unchanged.
- Realtime status is now a key (`RealtimeStatus`) rendered through the dictionary.
- `loading.tsx` (plan, expenses) became `"use client"`: loading files receive no params.
- `ExpenseItem` and `ItineraryItem` take `locale?: Locale` (server-safe, like `Brand`).
- English constants kept for tests (`STOP_REMOVED_MESSAGE`, `PLAN_TIME_HINT/ERROR`,
  `ADD_NEW_PLACE_LABEL`, `PLACE_SEARCH_MESSAGES`, `DESTINATION_SUGGEST_MESSAGES`) now read
  `planningMessages.en`.
- Non-glossary words: "Traveler" → "Lữ khách", "Former member" → "Thành viên cũ".

## Left in English, and why

- `HH:MM` placeholder (format token). Server error messages for unknown codes (J-D6).
- Leaflet tile attribution (`shared/ui/map-tiles`, J1's area).
- Pre-existing, both locales: `MapContainer` drops `aria-label` (react-leaflet forwards only
  `className`, `id`, `placeholder`, `style`), so the map has no accessible name.
