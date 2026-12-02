# WJ-J4 planning + expenses in Vietnamese: progress notes

Branch `wave-j/j4` in `D:/tripshare-worktrees/wave-j-j4`, from `c9e52c7`. Date 2026-12-02.

## Progress log

- Commit 1 (expenses): `src/modules/expenses/ui/messages.ts` (`expenseMessages`, `expenseApiErrorText`,
  `categoryLabel`, `localizeExpenseNames`, `CATEGORY_PRESETS`); dashboard, settle-up, expense-item
  (`locale` prop, server-safe), Expenses page (`generateMetadata`, `formatDateRange`), loading
  (`"use client"`, `useMessages`: loading.tsx gets no params).
  - `vitest run src/modules/expenses/ui --maxWorkers=1`: 4 files, 43 tests passed.
  - `eslint src/modules/expenses/ui src/app/[lang]/trips/[tripId]/expenses`: clean.

## Decisions inside the contract

- API errors (J-D6): English keeps exactly today's text (server message for expenses). Vietnamese
  maps known codes; unknown codes keep the server message.
- Category labels are display only (`categoryLabel`); stored values, filters and icons use the
  stored text. `accommodation` (seed/AI value) also shows "Lưu trú".
- Former-member labels come from the server in English (`{name} (left)`, `Former member`,
  `Traveler`). In `vi` the Expenses page rebuilds them (`localizeExpenseNames`); `en` unchanged.
- Non-glossary words: "Traveler" → "Lữ khách", "Former member" → "Thành viên cũ".
