# WJ-X1 handoff: Explore "Filters" menu (branch `wave-j/x1`)

The People/Budget chip rows under the search are gone. A "Filters" menu button now sits in the "Community itineraries" heading row, left of the Sort button.

- Button: `SlidersHorizontal` icon, "Filters" (vi "Bộ lọc"), count badge when People/Budget is on. Accessible name "Filters, N active" (vi "Bộ lọc, N đang bật").
- Panel: `role="menu"` with two `role="group"` blocks (People, Budget). Options are `<Link role="menuitemradio" aria-checked>`; the choice stays in the URL; other params and sort are kept, cursor dropped. "Clear filters" (`menuitem`) drops People and Budget only. It appears while one is on.
- Keyboard: ArrowDown/Right and ArrowUp/Left, Home/End, Esc returns focus to the button, Tab and outside click close. ArrowUp/Down on the button opens it.
- Look: 1.5px `--border-strong` edge on both controls, dashed panel and idle chips, selected chip `bg-foreground` plus a check, condensed uppercase group labels. Mobile (<sm): heading full width, controls on their own row, panel `w-[min(23rem,100vw-2rem)]` anchored left. sm+: anchored right.
- Search form still carries hidden `people`/`spend`. Active-filter row (remove buttons, "Clear filters"), empty states and `aria-current` on suggestions are unchanged.
- Kept SortMenu separate. Both menus share `use-popover-menu.ts` (hook plus control class). SortMenu behaviour is unchanged apart from Left/Right arrows and the 1.5px edge.

Removed: `DiscoverFilterChips`, the hero `filters` prop. New: `DiscoverFilterMenu` (server, builds links/labels), `FiltersMenu` (client), `LatestPlansSection.filtersMenu` slot.
vi: budget group label is now "Mức chi" (was "Chi phí"); the "Bỏ lọc chi phí …" remove label is unchanged.
