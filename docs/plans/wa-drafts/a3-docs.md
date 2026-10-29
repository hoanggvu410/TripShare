# WA-A3 — text for shared docs

Draft for the Orchestrator (O2). Not applied by WA-A3: `docs/13-ui-ux-spec.md` is a shared doc.

## 1. `docs/13-ui-ux-spec.md` § 29.1 Plan with AI — replace the "Entry points" paragraph

Insertion point: the paragraph that starts "Entry points: a "Plan with AI" link on Create Trip and
in the My Trips empty state." (currently line 1082). Replace it with:

> Entry points: a "Plan with AI" link on Create Trip, in the My Trips empty state, in the My Trips
> header once the list has trips (wave A), and under the search on Explore for a signed-in visitor
> (wave A; hidden when signed out). All of them are hidden without a valid AI configuration. No
> navbar item.

## 2. `docs/13-ui-ux-spec.md` § 29.1 Plan with AI — Request form, item 1

Insertion point: item "1. **Request form**". Replace "destination;" with the destination
combobox text below, "pace, budget and "Travelling as" as native radio groups;" with the budget
text below, and "an `N/500` counter" with "an `N/200` counter" (A-D3).

> destination as a combobox with suggestions (see "Destination suggestions" below); picking a
> suggestion sends its place as `destinationPlace` (the server then skips its own destination
> lookup); editing the text afterwards drops it, so free text is always sent as text only.

> Budget levels are **Low budget / Medium / Premium** (values `budget | moderate | premium`
> unchanged). Each level shows a short range in VND per person per day (for example
> "500K–2M ₫"), and a line under the group, linked with `aria-describedby`, spells out the chosen
> level, e.g. "In Vietnam: 500,000–2,000,000 ₫/person/day · estimate, flights excluded". Ranges
> come from `PLAN_DRAFT_BUDGET_RANGES_VND`: domestic unless the picked suggestion's country code is
> not `VN` (plan 30 A-D2, A-D6); free text stays domestic.

## 3. `docs/13-ui-ux-spec.md` — new subsection after § 29 Create Trip (before § 29.1)

Insertion point: after the Create Trip "Success" block, before "# 29.1 Plan with AI (AI-01)".

> ### Destination suggestions (wave A)
>
> Used by the Destination field of Create Trip and of Plan with AI. Signed-in users only.
>
> - Combobox (`role="combobox"`, `aria-autocomplete="list"`, listbox "Suggestions"), same keyboard
>   model as the Place search: ↓/↑ move through the options (wrapping), Enter picks the highlighted
>   option, Escape closes the list, Tab leaves it. Enter with no highlighted option submits the
>   form with the typed text.
> - Requests start at 2 characters (at most 80), about 300 ms after typing stops; a new keystroke
>   aborts the previous request so a late answer never replaces newer suggestions.
>   `GET /api/v1/destinations/suggest?q=` → up to 5 suggestions.
> - Each option shows the suggestion's `label` (place name in bold, then province/country) so
>   places with the same name can be told apart; picking fills the field with the `name` only
>   (A-D7). The list floats over the fields below, with the Photon / OpenStreetMap attribution.
> - Free text always works. Create Trip stores the text as `destination`, as before.
> - Failures stay quiet: on 503 (or any other error, or a network failure) a muted hint under the
>   field says "Suggestions unavailable. You can keep typing the destination."; no suggestions
>   gives "No suggestions. You can keep what you typed." Both are a polite live region.

## 4. `docs/13-ui-ux-spec.md` § 23 Explore / Discover — Structure

Insertion point: the Structure block (`Page heading / Large search / Filters / …`). Add after
"Large search":

> Plan with AI link (signed-in and AI configured only; wave A)
