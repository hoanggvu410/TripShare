# TripShare UI component map

Planning document only. No application code is implemented by this document.

## Sources and interpretation rules

- Visual source: the six Figma frames listed in `docs/ui/figma-frames.md`.
- Functional source: the Markdown contracts in `docs/01-overview-final.md` through `docs/14-m0-m3-implementation-plan.md`, plus `docs/TRIPSHARE-CODEX-HANDOFF.md` and `docs/13-ui-ux-spec.md`.
- Repository implementation conventions are defined by `README.md` and the root `AGENTS.md`; current Next.js package documentation must be consulted before code changes.
- Figma controls layout, hierarchy, spacing, and styling. Markdown controls routes, data, permissions, feature scope, and flows.
- A visual element that requires unsupported data or behavior is recorded as a conflict; it is not silently converted into a v1 feature.
- The six frames are desktop compositions, not six isolated implementations. Shared navigation, Trip context, tabs, cards, controls, and states must be implemented once and composed by pages.

### Current implementation status

M0.2 completed on 2026-09-27 using the current repository UI as the approved foundation. Development retains the approved mock-backed Trip previews for visual work. Production isolates those previews until real M1+ data/auth exists, and does not expose `/discover`, `/trips/[tripId]/expenses`, `/ui-kit`, or unfinished navigation. Useful Discover/Expenses components remain unmounted for their later milestones rather than being deleted.

### Frame-to-screen normalization

| Figma frame | Node | Size | Canonical application screen |
|---|---:|---:|---|
| `01 — Dashboard` | `1:2` | 1280 × 1351 | Trip Overview, `/trips/[tripId]` |
| `02 — Trip Overview` | `1:561` | 1280 × 1545 | Your Trips, `/trips` |
| `03 — Plan` | `1:1603` | 1280 × 1069.5 | Plan, `/trips/[tripId]/plan` |
| `04 — Expenses` | `1:1020` | 1280 × 1369.5 | Expenses, `/trips/[tripId]/expenses` |
| `05 — Explore` | `1:2010` | 1280 × 2123 | Discover, `/discover` |
| `06 — Members & Collaboration` | `1:2497` | 1280 × 1263.75 | Members, `/trips/[tripId]/members` |

The first two Figma names do not match the locked information architecture. The mapping above follows the content of the frames and the Markdown route contract.

## 1. Design tokens

Figma exposes no published variables for these frames. The tokens below therefore normalize repeated literal values observed across the six frames. Values marked **unconfirmed** need a design decision before implementation.

### Colors

#### Light theme

| Token | Value | Use |
|---|---:|---|
| `color.canvas` | `#F7F6F1` | App background |
| `color.surface` | `#FFFFFF` | Cards, navbar, inputs, sheets |
| `color.surfaceMuted` | `#F5F5F4` | Subtle controls and grouped regions |
| `color.text` | `#171717` | Primary text |
| `color.textSecondary` | `#717272` | Supporting text; Figma also uses `#71717A` and `#737373` |
| `color.textMuted` | `#A3A3A3` | Placeholder and tertiary metadata |
| `color.brand` | `#006B5E` | Primary actions, active navigation, selected state |
| `color.brandSoft` | `#E6F1F0` | Selected/active backgrounds |
| `color.accentWarm` | `#FFDD72` | New Trip and sparse warm emphasis |
| `color.border` | `#EAE8E0` | Default outline/divider |
| `color.borderStrong` | `#E8E5DD` | Elevated card or section boundary |
| `color.success` | `#059669` | Positive balance/success |
| `color.warning` | `#F59E0B` | Pending/attention |
| `color.danger` | `#F43F5E` | Destructive/negative state |
| `color.info` | `#0EA5E9` | Informational/category state |

Semantic colors must be paired with text or an icon. The Markdown palette specifies different danger/success values (`#DC2626`, `#16A34A`); the table uses the recurring Figma values and records this as a conflict below.

#### Dark theme

No dark Figma frame exists. Until dark designs are supplied, use the Markdown contract as the provisional functional palette, not as visually verified output:

| Token | Provisional value |
|---|---:|
| `color.canvas.dark` | `#111412` |
| `color.surface.dark` | `#181C1A` |
| `color.surfaceMuted.dark` | `#202522` |
| `color.text.dark` | `#F5F5F1` |
| `color.textSecondary.dark` | `#C7CAC5` |
| `color.textMuted.dark` | `#949892` |
| `color.brand.dark` | `#42B8A7` |
| `color.brandSoft.dark` | `#153E38` |
| `color.border.dark` | `#2D332F` |
| `color.success.dark` | `#4ADE80` |
| `color.warning.dark` | `#FBBF24` |
| `color.danger.dark` | `#F87171` |
| `color.info.dark` | `#60A5FA` |

### Typography

The frames use multiple unrelated families: Nimbus Sans, Inter, Plus Jakarta Sans, and a small amount of Playfair Display. The Markdown specification locks Geist. Because Figma is the styling source of truth but is internally inconsistent, `font.sans` remains **unconfirmed**; do not ship a mixed family per screen.

The following scale preserves the recurring Figma geometry while giving components semantic roles:

| Token | Size / line height | Typical use |
|---|---:|---|
| `type.displayEditorial` | `60 / 60` | Discover hero only; responsive reduction required |
| `type.pageTitleLg` | `36 / 40` | Your Trips/Discover large title |
| `type.pageTitle` | `30 / 36` | Trip title |
| `type.sectionTitle` | `24 / 32` | Major section heading |
| `type.cardTitleLg` | `20 / 28` | Prominent card/summary heading |
| `type.cardTitle` | `16 / 24` | Card title and dialog title |
| `type.body` | `14 / 20` | Primary readable body copy |
| `type.bodySm` | `12 / 16` | Dense card body and metadata |
| `type.label` | `11 / 16` | Control label/status metadata |
| `type.caption` | `10 / 15` | Tertiary metadata only |

Weights: 400 regular, 500 medium, 600 semibold, 700 bold, with 800 reserved for the Discover editorial heading. Do not use 10–12px text for critical actions or long-form body copy.

### Spacing

Use an 8px-oriented scale with the smaller values needed by the compact Figma controls:

| Token | Value |
|---|---:|
| `space.0` | `0` |
| `space.0_5` | `2px` |
| `space.1` | `4px` |
| `space.1_5` | `6px` |
| `space.2` | `8px` |
| `space.2_5` | `10px` |
| `space.3` | `12px` |
| `space.4` | `16px` |
| `space.5` | `20px` |
| `space.6` | `24px` |
| `space.8` | `32px` |
| `space.10` | `40px` |
| `space.12` | `48px` |
| `space.16` | `64px` |

Use 14px and other odd values only as measured component internals; they are not general layout tokens. Desktop page gutters in the frames are 20–40px, with most content constrained inside 1200–1232px.

### Radius

| Token | Value | Use |
|---|---:|---|
| `radius.xs` | `4px` | Tags, small indicators |
| `radius.sm` | `6px` | Compact controls |
| `radius.control` | `8px` | Inputs and buttons |
| `radius.card` | `12px` | Standard cards/list containers |
| `radius.cardLg` | `16px` | Hero and major panels |
| `radius.nav` | `24px` | Floating navbar/search composition |
| `radius.pill` | `9999px` | Chips, avatars, badges, segmented controls |

### Shadows

| Token | Value | Use |
|---|---|---|
| `shadow.xs` | `0 1px 1px rgba(0,0,0,.05)` | Controls and flat cards |
| `shadow.sm` | `0 1px 2px rgba(0,0,0,.05)` | Inputs/dropdowns |
| `shadow.card` | `0 2px 10px rgba(0,0,0,.03), 0 1px 3px rgba(0,0,0,.02)` | Standard elevated card |
| `shadow.elevated` | `0 4px 20px -2px rgba(23,23,23,.05), 0 2px 6px -1px rgba(23,23,23,.03)` | Floating navbar/hero search |
| `shadow.focus` | `0 0 0 2px #FFFFFF, 0 0 0 4px rgba(0,107,94,.35)` | Keyboard focus; exact opacity unconfirmed |

### Borders

- Default: `1px solid color.border`.
- Strong section/card boundary: `1px solid color.borderStrong`.
- Selected control: brand foreground or `1px solid color.brand`; never color alone.
- Destructive boundary: danger color with matching label/icon.
- Dashed empty/create card: `1px dashed color.borderStrong`.
- Focus: visible two-layer ring with at least 3:1 contrast against adjacent colors.

### Breakpoints and containers

| Token | Range | Intended behavior |
|---|---:|---|
| `mobile` | `< 640px` | Compact header; single-column content |
| `tablet` | `640–1023px` | Reduced columns/switchable panes |
| `desktop` | `>= 1024px` | Desktop navigation and multi-column layouts |
| `wide` | `>= 1440px` | Center the 1280px Figma composition; do not stretch cards indefinitely |

The requested 1024px tablet viewport sits exactly on the Markdown desktop boundary. This map treats the 1024px review target as the tablet composition; the final media-query boundary requires confirmation.

## 2. Component hierarchy

### Primitive UI components

```text
Typography
  Text, Heading, CurrencyText, DateText
Actions
  Button, IconButton, LinkButton, SplitButton
Inputs
  Input, SearchInput, Textarea, Select, DatePicker, Switch
Navigation
  Tabs, Tab, SegmentedControl, FilterChip, Breadcrumb
Surfaces
  Card, Divider, ScrollArea, Popover
Identity and status
  Avatar, AvatarGroup, Badge, StatusBadge, RoleBadge, Progress
Feedback
  Skeleton, Spinner, EmptyState, ErrorState, PermissionState, Toast
Overlays
  Dialog, ConfirmationDialog, Drawer, MobileSheet, DropdownMenu, Tooltip
Map primitives
  MapCanvas, MapMarker, RouteLine, MapControls, MapLegend
```

Primitive variants must come from the token set rather than page-local colors, radii, or shadows.

### Shared application layout

```text
RootLayout
  ThemeProvider
  ToastProvider
  PublicAppShell | AuthenticatedAppShell
    GlobalNavbar
      BrandLink
      GlobalNavLinks
      NewTripButton
      ProfileMenu
    MobileHeader + MobileMenu
    MainContent
    AppFooter (presence and content unconfirmed)

TripWorkspaceShell
  TripHeader
    BackLink
    TripIdentity
    TripMetadata
    AvatarGroup
    ShareAction
    TripMoreMenu
  TripTabs
  TripPageContent
```

`GlobalNavbar`, `TripHeader`, and `TripTabs` are shared components. Figma variations are visual inconsistencies, not permission to duplicate them per page. The Figma reference/current approved implementation contains Discover, Dashboard, Your Trips, New Trip, and Profile, but production navigation is milestone-aware: M0–M3 expose only implemented Trip/Profile flows, and Discover returns only when M6 Community has real implementation. Dashboard links to the current Trip Overview at `/trips/[tripId]`; it is not a separate `/dashboard` route.

### Trip domain components

```text
Trips
  TripCard, TripCardGrid, TripRoleBadge, TripDateRange
  TripHeroCard, TripSummaryMetric, PublicationMenu
Plan
  DaySelector, DayItinerary, ItineraryCard, TransitRow
  PlanModeBadge, PlanModeControl, PlaceDrawer, CommentThread
  TripMap, PlaceMarker, SelectedPlacePreview, AddPlaceAction
Expenses
  ExpenseSummary, ExpenseList, ExpenseCard, ExpenseFilters
  ExpenseFormDialog, SplitEditor, BalanceList, SettlementList, SettlementRow
Members
  MemberList, MemberCard, InviteMemberDialog, InviteLinkPanel
  LeaveTripAction, RemoveMemberDialog
Community
  PublicPlanCard, PublicPlanGrid, PublicPlanFilters
  PublicPlanItinerary, ClonePlanDialog
```

`TripCard` and `PublicPlanCard` are separate domain components: private trips emphasize ownership and work state, while public plans emphasize destination, author, duration, and description.

### Page-specific compositions

| Screen | Page-specific composition |
|---|---|
| Your Trips | `TripsDirectoryHeader`, `TripsMetricsRow`, `TripStatusFilters`, `CreateTripPromptCard` |
| Trip Overview | `TripOverviewBento`, `UpcomingItinerarySummary`, `TravelCompanionsSummary`, `ExpenseSummaryCard`, `TripRouteSummary` |
| Plan | `PlanWorkspace`, `ItineraryPane`, `MapPane`, `PlanResponsiveViewToggle` |
| Expenses | `ExpenseDashboard`, `ExpenseMetricsRow`, `ExpenseAndSettlementGrid`, `SpendingCategorySummary` only if supported by existing expense data |
| Discover | `DiscoverHero`, `DiscoverSearchBar`, `LatestPlansSection`, `DiscoverCreatorCallout` only when its publish action is permission-aware |
| Members | `MembersToolbar`, `MemberPermissionHelp` |

## 3. Page-to-component matrix

Legend: ● primary, ○ shared/secondary, — absent.

| Component | Your Trips | Trip Overview | Plan | Expenses | Discover | Members |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `GlobalNavbar` / mobile equivalent | ● | ● | ● | ● | ● | ● |
| `AppFooter` | ○ | ○ | ○ | ○ | ○ | ○ |
| `TripWorkspaceShell` | — | ● | ● | ● | — | ● |
| `TripHeader` | — | ● | ● | ● | — | ● |
| `TripTabs` | — | ● | ● | ● | — | ● |
| `PageHeader` | ● | — | — | — | ● | — |
| `TripCardGrid` / `TripCard` | ● | — | — | — | — | — |
| `CreateTripPromptCard` | ● | — | — | — | — | — |
| `TripHeroCard` | — | ● | — | — | — | — |
| `TripRouteMap` / `TripMap` | — | ● | ● | — | — | — |
| `UpcomingItinerarySummary` | — | ● | — | — | — | — |
| `DaySelector` | — | — | ● | — | — | — |
| `ItineraryCard` | — | ○ | ● | — | ○ on public detail, not Discover list | — |
| `PlaceDrawer` / `CommentThread` | — | — | ● | — | — | — |
| `ExpenseSummary` | — | ○ | — | ● | — | — |
| `ExpenseList` / `ExpenseCard` | — | — | — | ● | — | — |
| `BalanceList` / `SettlementList` | — | — | — | ● | — | — |
| `PublicPlanFilters` | — | — | — | — | ● | — |
| `PublicPlanGrid` / `PublicPlanCard` | — | — | — | — | ● | — |
| `MemberList` / `MemberCard` | — | ○ summary only | — | — | — | ● |
| `InviteMemberDialog` / `InviteLinkPanel` | — | — | — | — | — | ● OWNER only |
| `Skeleton`, `EmptyState`, `ErrorState` | ● | ● | ● | ● | ● | ● |

## 4. Component variants and states

### Variants

| Component | Required variants |
|---|---|
| `Button` | primary, secondary, outline, ghost, destructive; sm/md/lg; icon-leading/icon-only |
| `Card` | flat, bordered, elevated, interactive, hero, dashed-create |
| `Badge` | neutral, brand, success, warning, danger, info; status/role/read-only |
| `Tabs` / `FilterChip` | default, active, selected, disabled; scrollable on narrow screens |
| `TripCard` | owner/member; upcoming/ongoing. Do not add a persisted Draft status until the data contract supports it |
| `ItineraryCard` | default, hover, selected, dragging, read-only/disabled |
| `ExpenseCard` | creator/non-creator; expandable detail; positive/negative split summary |
| `MemberCard` | owner, member, current user; OWNER-only actions separated from identity |
| `PublicPlanCard` | compact/editorial; no persisted cover-image requirement |
| `Dialog` / `Drawer` | form, detail, confirmation; drawer becomes full-screen sheet on mobile |

### State contract

| State | Visual and behavioral contract |
|---|---|
| Default | Neutral surface/border and normal elevation; actions reflect server-known permission. |
| Hover | Subtle surface or border emphasis and 150–250ms transition; never reveal the only label for an action. Exact colors are not present in Figma and require confirmation. |
| Active | Pressed control gets a small tonal/elevation change; active navigation uses brand color and a non-color indicator. |
| Selected | `brandSoft` background plus brand border/text; synchronize selected list item and map marker. |
| Disabled | Lower emphasis, no pointer/drag affordance, semantic `disabled`/`aria-disabled`, and an explanation when permission-related. |
| Loading | Layout-matching skeletons for cards, itinerary rows, lists, and maps; avoid a full-screen spinner when partial content can render. |
| Empty | Explain what is empty and offer the next permitted action. Hide the CTA when the user lacks permission. |
| Error | Inline field errors for validation; contained retry state for page/section fetch failure; toast only for transient mutation/sync failures. |

Additional required states from the Markdown contract:

- `read-only`: visible badge, edit controls hidden/disabled, no drag cursor; comments remain available to a MEMBER in Plan VIEW mode.
- `permission-denied`: direct explanation without rendering actions known to fail.
- `dragging`: lifted itinerary card, preserved placeholder, keyboard-operable alternative where feasible.
- `sync-warning`: non-blocking warning that local Yjs state is retained and server sync will retry.
- `success`: mutation confirmation via toast or inline acknowledgment.

Permissions remain server-authoritative. Client states only prevent misleading affordances.

## 5. Proposed Next.js route structure

```text
src/app/
  layout.tsx
  (auth)/
    login/page.tsx
    register/page.tsx
    verify-email/page.tsx
    forgot-password/page.tsx
    reset-password/page.tsx
  (public)/
    discover/page.tsx
    plans/[publicPlanId]/page.tsx
  (protected)/
    layout.tsx
    trips/page.tsx
    trips/new/page.tsx
    trips/[tripId]/
      layout.tsx                 # TripWorkspaceShell
      page.tsx                   # Overview
      plan/page.tsx
      expenses/page.tsx
      members/page.tsx
    profile/page.tsx
    invites/accept/page.tsx
```

Drawers/dialogs for Place, Expense, member confirmation, publication, and compact settings should remain contextual UI, not dedicated routes unless deep-linking is later explicitly required. There is no v1 `/dashboard`, `/archive`, `/notifications`, global `/search`, `/packing`, or Trip `/settings` route.

## 6. Responsive behavior

All viewports reuse the same component tree and data contracts.

| Area | 1440px desktop | 1024px tablet review target | 390px mobile |
|---|---|---|---|
| Container | Center a max-width 1280px composition with about 80px outer space; internal gutters 24–40px. | 24px gutters; reduce gaps and columns without shrinking touch targets. | 16px gutters; edge-to-edge sections only for map/scroll regions when useful. |
| Global navigation | Floating rounded navbar. M0–M3: implemented Trip/Profile flows only; M6+ may add Discover when backed by real Community data. | Keep a compact desktop row if it fits; remove decorative/search controls and milestone-inactive items. | Compact header with menu button, brand, avatar; menu follows the same milestone gates. |
| Your Trips | Four metric cards; three-column Trip card grid. | Metrics 2×2; Trip cards two columns. | Metrics become compact 2×2 or horizontal scroll; Trip cards one column; filters scroll horizontally. |
| Trip shell | Full Trip header and horizontal tabs. | Wrap metadata/actions carefully; keep tabs one row and horizontally scrollable if needed. | Stack title/meta and actions; avatars truncate; tabs horizontally scroll with visible active tab. |
| Trip Overview | Asymmetric bento: hero/metrics above, map and itinerary as primary lower row. | Two-column reduced bento; preserve hero, route, itinerary priority. | Single column: hero, route map, upcoming itinerary, expense summary, companions. No desktop bento geometry. |
| Plan | Itinerary about 50–55%, map 45–50%. | Prefer switchable Map/List panes or a reduced split; exact behavior is unconfirmed. | Map/List segmented toggle; one pane at a time or map then list. Place drawer becomes full-screen sheet. |
| Expenses | Summary row, then list about 58% and settlement/balances about 42%. | Summary wraps; content may use a 60/40 split only if readable, otherwise stack. | Summary → Add Expense → expense list → balances → suggested transfers; no wide table. |
| Discover | Large editorial hero/search and multi-column public-plan grid. | Reduce hero type and use two-column grid; filters wrap/scroll. | One-column cards, horizontal destination/duration chips, full-width search, optional filter sheet. |
| Members | Member list about 2/3 and supporting panel about 1/3. | Narrow two-column or stack supporting panels below the list. | Toolbar/actions stack; one-column cards; OWNER actions in overflow/dialog; permission help below list. |

Touch targets should approach 44×44px, drawers/dialogs must trap focus, and reduced-motion preferences must be honored.

## 7. Implementation order

This order follows both component dependency and the product milestones. States, responsiveness, accessibility, and light/dark token usage are acceptance criteria for each slice, not a final cleanup-only task.

1. Resolve the blocking visual ambiguities: canonical font, 1280-to-1440 container behavior, dark theme, shared footer, and exact interactive state colors.
2. Build tokens and primitive UI components, including skeleton/error/empty/permission patterns.
3. Build `AuthenticatedAppShell`, `GlobalNavbar`, mobile navigation, and profile menu using the v1 navigation contract.
4. Build `TripWorkspaceShell`, `TripHeader`, and `TripTabs` once; add permission-aware action slots.
5. M1 auth/profile screens using the shared primitives.
6. M2 Your Trips, Create Trip, Trip detail shell, and Members management. Keep TripCard avatars optional until the DTO conflict is resolved.
7. M3 Plan read layout, Leaflet map, Place selection/drawer, and comments. Do not expose itinerary writes yet.
8. M4 enable Yjs itinerary editing, drag/drop, presence, Plan VIEW/EDIT states, and sync warnings.
9. M5 implement Expenses and settlement, then connect their summaries into Trip Overview.
10. Complete Trip Overview bento with real Plan/member/expense summaries only; omit unsupported readiness/weather/budget-limit widgets.
11. M6 add OWNER-only publish/republish/unpublish controls to Trip Overview.
12. M7 build Discover and Public Plan Detail using only public-safe snapshot fields and supported filters.
13. M8 build Clone configuration and redirect to the new private Trip.
14. M9 run cross-screen responsive, dark-mode, accessibility, permission, and state hardening.
15. M10 optionally add route preview/apply controls only after required v1 is stable.

## 8. Missing or ambiguous details requiring confirmation

### Repository/process

1. `AGENTS.md` is absent, so no repository-specific agent instructions could be applied.
2. The repository is not currently recognized as a Git worktree from `D:\tripshare`; change review must use direct file inspection until that is resolved.

### Visual system

3. All six Figma frames are 1280px wide, while the requested desktop target and Markdown baseline are 1440px. This map proposes a centered 1280px composition at 1440px, but that behavior is not shown in Figma.
4. Figma has no published design variables. Colors, spacing, radii, and shadows above are normalized from literal values.
5. Typography conflicts: Figma mixes Nimbus Sans, Inter, Plus Jakarta Sans, and Playfair Display; Markdown locks Geist. A single canonical family must be selected.
6. Figma body/metadata text frequently uses 10–12px, while the Markdown scale recommends 14–16px body text. Accessibility and fidelity need an explicit resolution.
7. No dark, tablet, mobile, hover, focus, loading, empty, error, permission-denied, drawer, dialog, or form-state frames are supplied. Their behavior is derived from Markdown, not visually verified.
8. Global navbar and footer geometry/content vary between frames. Confirm whether a global footer is part of the application shell.

### Navigation and scope conflicts

9. Dashboard is the current Trip Overview at `/trips/[tripId]`, not a separate `/dashboard` route. The implemented repository UI is the approved visual foundation. M0 cleanup preserves that visual system while hiding/removing Discover route/navigation exposure until M6 Community has real implementation. Archive, global Search, and Notifications remain excluded from v1 and must not ship even if their spacing influences the Figma navbar composition.
10. Figma Plan includes Packing and Settings tabs. The v1 Trip tabs are only Overview, Plan, Expenses, and Members.
11. The Figma Plan shows route preview/route lines. Route optimization is M10 and its controls must be hidden before that feature is enabled.
12. The exact 1024px breakpoint is inconsistent: Markdown starts desktop at 1024px, while this task calls 1024px tablet.

### Data and permission conflicts

13. Figma private Trip cards and public plan cards use distinct cover photos. V1 has no Trip/PublicPlan cover field or upload subsystem. Curated decoration may not imply persisted per-plan media; confirm the acceptable static treatment.
14. Your Trips cards show member avatars, but the locked Trip list DTO does not include a member array/avatar data. `docs/14-m0-m3-implementation-plan.md` identifies this as C09. Do not add N+1 member fetches or expose private fields to reproduce the mockup.
15. Figma shows private Trip states such as Draft, readiness/progress, and Unpublished. The corresponding private Trip status/readiness contracts do not exist in v1.
16. Dashboard/Trip Overview contains Weather, Budget, and Trip Readiness widgets. Weather, budget limits, and readiness are explicitly deferred. Expense totals and itinerary/member summaries are valid replacements only where real v1 data supports them; otherwise the layout needs a confirmed simplified composition.
17. Members Figma presents per-person “Can edit” and “View only” roles. The data model has OWNER/MEMBER plus one Trip-wide `planMode`; per-member Plan permissions are unsupported.
18. Members Figma shows pending invite rows, resend/revoke, join requests, and a public-join toggle. V1 uses a generic multi-use signed token with expiry, no `TripInvitation` persistence, and no per-token revoke. Only issue/copy link and accept flows are supported.
19. Members Figma includes Companion Readiness, which is deferred.
20. Expenses Figma shows Settle Up, Pay, Remind, View History, CSV export, budget percentage, and a currency selector. The v1 contract computes balances and suggested transfers only; it has no payment, reminder, settlement history, export, budget-limit, or multi-currency switching behavior.
21. Discover Figma shows Featured/Trending ranking, favorites, likes/views/clones, tags, travel style, budget filters, cover images, and popular-style sorting. V1 supports latest sorting, text search, destination, and duration only.
22. The Discover “Publish a Plan” CTA must be OWNER-aware and route to an existing Trip publication flow; public users cannot publish an arbitrary plan directly.
23. Plan cards show thumbnails and transit/routing details not guaranteed by the Place/Itinerary contract. Do not add photo, routing, or transport-provider fields without a contract change.
24. Figma does not show the required Place comments drawer, Expense create/edit split form, publication dialog, Public Plan Detail, Clone configuration, or destructive confirmations.

### Existing approved contract decisions

25. `docs/14-m0-m3-implementation-plan.md` C01–C10 govern the M0–M3 baseline and must not be reopened by UI work. D-M4-03 supersedes C07's old Place hard-delete lifetime invariant from M4: current authoritative reference blocks archive, while later archived same-Trip references render a safe removed-place state. Other decisions cover Google identity unlink/rebind, auth DTOs, invite URL normalization, date/currency mutation rules, canonical Yjs shape/order, Trip list/member author DTOs, and Create Trip/Plan field mismatches.
