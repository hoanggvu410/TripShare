# TripShare — UI/UX Specification

This document is the UI/UX source of truth for TripShare v1.

Primary goals:

- consistent product identity across all screens;
- travel-oriented visual language without looking like a booking/OTA site;
- productivity-first private Trip workspace;
- discovery-first Community/Explore experience;
- responsive desktop/tablet/mobile behavior;
- implementation-ready guidance for Codex/Next.js.

---

# 1. Product UI direction

Design concept:

```text
Modern travel productivity
+
Bento dashboard
+
Community travel discovery
```

Reference principles:

- Trip Overview layout: asymmetric bento cards;
- Functionality/IA: Stippl-like trip workspace organization;
- Itinerary interaction: card-based day planning;
- Visual polish: Tripsy-like spacing, hierarchy, icon consistency.

Do NOT copy any reference pixel-for-pixel.

TripShare should feel like one coherent product.

---

# 2. Design principles

## 2.1 Clarity over density

Avoid:

- admin-dashboard density;
- too many widgets;
- crowded sidebars;
- excessive metadata.

Each screen must have one clear primary task.

## 2.2 Contextual complexity

Use:

- global navbar for app navigation;
- Trip tabs for Trip-level navigation;
- drawer/dialog for contextual editing.

Do not use a permanent desktop sidebar.

## 2.3 Travel-first identity

Visual language should prioritize:

- destination imagery;
- maps;
- itinerary;
- people;
- trip progress.

Avoid styling that resembles:

- banking dashboard;
- enterprise admin panel;
- flight-booking portal.

## 2.4 Consistent interaction

Equivalent actions should look and behave the same everywhere:

- primary CTA;
- secondary CTA;
- destructive action;
- disabled action;
- dropdown/menu;
- modal/drawer.

---

# 3. Navigation architecture

## 3.1 Global desktop navbar

Use a floating top navbar across all primary desktop pages.

Structure:

```text
TripShare logo

Your Trips

+ New Trip

Profile
```

Add `Discover` only in M7 when real public-plan list/detail is available. Do not expose a mock/dead `/discover` route through M6.

Rules:

- top navigation is the global navigation source of truth;
- active item uses primary teal state;
- no permanent desktop sidebar;
- navbar remains visually consistent across Explore, Your Trips and Trip workspace when those areas are enabled;
- global Search, Notifications and Archive are not present in v1 navigation.

Recommended behavior:

- fixed or sticky near top;
- rounded container;
- subtle border/shadow;
- warm surface background.

## 3.2 Trip context navigation

Inside a Trip:

```text
Global navbar
      ↓
Trip header
      ↓
Trip tabs
      ↓
Page content
```

Trip header includes:

```text
Trip name
destination
date range
member avatars
Share
more actions
```

Trip tabs:

```text
Overview
Plan
Expenses
Members
```

Rules:

- tabs are horizontal;
- active tab visually clear;
- no Trip-specific navigation sidebar.

---

# 4. Mobile navigation

Desktop-first, fully responsive.

On mobile:

- collapse global navbar into compact header;
- use hamburger/menu for global navigation;
- keep profile/avatar accessible;
- Trip tabs become horizontally scrollable;
- no permanent mobile sidebar.

Suggested mobile header:

```text
☰  TripShare                         Avatar
```

Menu contains:

```text
Your Trips
New Trip
Profile
```

Add Discover to the mobile menu under the same M7 real-list/detail gate as desktop.

---

# 5. Theme system

TripShare supports:

```text
Light mode
Dark mode
```

Default:

- use the operating-system preference when available;
- fall back to light mode when no preference is available.

Theme selection:

- allow explicit user toggle.
- persist the explicit choice on the device; v1 does not require a server-side theme preference.

All components must support both themes.

Do not create separate layouts for dark mode.

---

# 6. Color system

> **Updated 2026-10-23 (UI-02, `docs/plans/28-ui-02-travel-ticket-theme-plan.md`).** The source of
> truth is `src/app/globals.css`; the tables in §6.1–6.2 below are the original suggestion and are
> superseded. Current roles ("Travel ticket" theme):
>
> | Role | Light | Dark |
> | --- | --- | --- |
> | `background` (paper) | `#FFF9F6` | `#131B2D` |
> | `surface` | `#FFFFFF` | `#1D2940` |
> | `surface-muted` | `#FCF3EE` | `#202F4C` |
> | `surface-raised` (ticket stub, sand) | `#FCDED6` | `#2A3B5B` |
> | `text` (ink) | `#131B2D` | `#FFF9F6` |
> | `primary-fill` (buttons) | `#204ECF` | `#204ECF` |
> | `stamp` (coral text, active nav, stamp) | `#C14530` | `#F26749` |
> | `board` / `board-raised` (departure board) | `#131B2D` / `#1D2940` | `#0D1424` / `#18233A` |
> | `board-accent` (times) | `#EA9836` | `#EA9836` |
>
> `src/app/globals-css.test.ts` checks WCAG AA (4.5:1 text, 3:1 control borders) for every pair in
> both themes. Display type: Bricolage Grotesque, with the condensed `font-condensed` utility
> (width axis 75) for times, cities and figures.

## 6.1 Light theme

Suggested tokens:

```text
background          #F7F6F1
surface             #FFFFFF
surface-muted       #F2F1EC

primary             #006B5E
primary-hover       #005348
primary-soft        #DDF3EF

accent-yellow       #FFDD72
accent-blue         #9EAEFF
accent-purple       #641452
accent-mint         #BFE8DC

text-primary        #171717
text-secondary      #5F6368
text-muted          #7A7A76

border              #E9E7E0

success             #16A34A
warning             #F59E0B
danger              #DC2626
info                #38BDF8
```

Accent colors must be used sparingly.

## 6.2 Dark theme

Suggested tokens:

```text
background          #111412
surface             #181C1A
surface-muted       #202522

primary             #42B8A7
primary-hover       #63C8B9
primary-soft        #153E38

accent-yellow       #E8C85A
accent-blue         #8696E8
accent-purple       #8B4B88
accent-mint         #518C7F

text-primary        #F5F5F1
text-secondary      #C7CAC5
text-muted          #949892

border              #2D332F

success             #4ADE80
warning             #FBBF24
danger              #F87171
info                #60A5FA
```

Requirements:

- preserve semantic meaning;
- maintain WCAG contrast;
- avoid pure black surfaces;
- destination imagery may use overlays for readability.

---

# 7. Typography

Updated 2026-10-17 (UI-01-T0, `docs/plans/22-ui-01-consistency-plan.md` D5). Supersedes the earlier single-font Geist note; the repository previously used Be Vietnam Pro + Lora.

Fonts, loaded with `next/font/google` as variable fonts with `latin` + `vietnamese` subsets (no extra package):

```text
Display   Bricolage Grotesque   token --font-display   utility font-display
Sans      Plus Jakarta Sans     token --font-sans      default for body
```

Tokens are defined by role in `src/app/globals.css` (`@theme inline`), never bound to `h1`–`h6` selectors. No serif or monospace font is used.

Font by placement:

```text
font-display   Explore hero, trip name (TripHeader and Overview hero),
               page title (h1), section title (h2) — only at about 20px and up
font-sans      card/dialog titles (h3), member names, labels, body, buttons,
               any h1/h2 rendered below 20px (e.g. Overview bento card titles)
money          font-sans + tabular-nums
```

Spacing: Plus Jakarta Sans has a narrow word space (~0.17em), so `body` sets `word-spacing: 0.06em`. Avoid tracking tighter than `-0.015em` on sans text below 24px.

Suggested scale:

```text
Display / hero     32–40px
Page title         28–32px
Section heading    18–22px
Card title         15–18px
Body               14–16px
Metadata           12–14px
```

Rules:

- avoid excessive bold text;
- use hierarchy through size/weight/spacing;
- destination/hero titles may be visually stronger.

---

# 8. Spacing and geometry

Spacing system:

```text
4
8
12
16
24
32
40
48
```

Radii (UI-02, `--radius-*` in `src/app/globals.css`):

```text
button / input  14px  (rounded-control)
standard card   16px  (rounded-card)
ticket / hero   24px  (rounded-card-lg)
```

The global navbar is a plain bar (no pill container, no blur): text links, the current area
underlined in `stamp`, one primary "New Trip" button.

Use restrained shadows.

Preferred card treatment:

```text
surface
+ subtle border
+ soft shadow
```

Avoid heavy glassmorphism.

---

# 9. Iconography

Use one icon family:

```text
Lucide Icons
```

Rules:

- do not mix unrelated icon sets;
- icons support text, not replace critical labels;
- destructive actions must not rely on color alone.

---

# 10. Image strategy

No general file/image upload subsystem in v1.

Use:

- static brand/illustration assets;
- curated decorative destination imagery outside PublicPlan data;
- neutral placeholders where a visual is useful.

Do not design UI requiring user-uploaded Trip photos.

Trip and PublicPlan expose an optional curated cover key (`coverKey`, M9-F5, `docs/plans/26-m9-trip-covers-plan.md`), never an image URL or upload. The key points to a photo from the static catalog in `src/shared/covers/catalog.ts` (`public/covers/<key>-800.webp` for cards and thumbnails, `<key>-1600.webp` for banners). The shared `TripCover` component (`src/shared/ui/trip-cover.tsx`) renders it inside a fixed frame and falls back to the M9-F4 marble `DestinationMark` in the same frame when the key is `null`, no longer in the catalog, or the file is missing or fails to load, so a fallback never shifts the layout. Covers on cards and thumbnails are decorative (`alt=""`, the name is in text); only the public plan banner uses the catalog `alt`. Images below the first screen load lazily.

OAuth avatar may be displayed separately from destination imagery.

Future media upload can be added later without changing core layout.

---

# 11. Screen inventory

## Authentication

```text
Login
Register
Verify Email
Forgot Password
Reset Password
```

## Global

```text
Your Trips
Profile
```

`Explore / Discover` joins this sitemap only in M7 with real public-plan list/detail; it is not exposed through M6.

## Trip

```text
Overview
Plan
Expenses
Members
```

## Community

```text
Public Plan Detail (Like, views/clones, comments)
Clone flow
```

Public Plan Detail (Đợt B): nút **Like** cạnh "Use this itinerary" (khách: liên kết đăng nhập; đã đăng nhập: nút bật/tắt `aria-pressed`, cập nhật lạc quan và hoàn tác khi lỗi), dòng "N views · N clones", và mục **Comments** dưới lịch trình (ô nhập 1000 ký tự kèm dòng "Comments are public. Don't share personal information.", danh sách mới nhất trước với "Load more comments", nút xóa có xác nhận cho người viết và tác giả plan, tên "Deleted user" in nghiêng). Explore: thẻ hiện like/bình luận/xem/clone và có nút sắp xếp "Newest" / "Most liked".

## Creation

```text
Create Trip
Plan with AI (draft → review → create Trip)
```

---

# 12. Authenticated landing and Trip dashboard

Authenticated landing:

```text
Explore (/discover)
```

Decision 2026-10-17: after a successful sign-in without a return URL, TripShare lands on Explore (`/discover`). `/trips` is My Trips and remains reachable from the navbar.

UI-02 (user, 2026-10-24) supersedes the rest of that decision: `/` always shows the landing page; an authenticated visitor sees "My Trips" instead of the sign-in buttons. Sau đăng xuất: `/` (landing). `/login` and `/register` render the landing page with the sign-in or sign-up popup open, whether typed, redirected or reached by a client-side navigation; closing a directly opened popup goes to `/`.

There is no separate global Dashboard in v1. Selecting a Trip opens its Trip Overview, which acts as that Trip's bento dashboard.

Trip Overview visual model:

- bento dashboard;
- clean and asymmetric;
- not overloaded.

Keep:

```text
Trip hero
Expenses
Trip route map
Travel companions
Upcoming itinerary
```

Do NOT add back:

- Recent Trips;
- Next Flight.

Primary hierarchy:

```text
Trip hero
Route map
Upcoming itinerary
```

Secondary:

```text
Expenses
Members
```

Trip Overview should not duplicate full Plan or Expense screens.

Archive, Notifications, global Search, Weather, Packing List, Budget limits and Trip Readiness are deferred until after v1. Do not render empty, disabled or mock-data versions in production v1.

---

# 13. Trip Overview

Trip Overview is the Trip-level bento dashboard.

Header:

```text
Trip name
destination
date range
member avatars
Share
more menu
```

Tabs:

```text
Overview | Plan | Expenses | Members
```

Overview cards should summarize, not become full CRUD surfaces.

---

# 14. Plan page

Primary task:

```text
collaborative itinerary planning
```

Desktop layout:

```text
┌───────────────────────┬─────────────────────────┐
│                       │ Day tabs / itinerary    │
│         MAP           │                         │
│                       │ draggable activity cards│
│                       │                         │
└───────────────────────┴─────────────────────────┘
```

Recommended widths:

```text
Map:
45–50%

Itinerary:
50–55%
```

Required Plan UI concepts:

- day selector;
- itinerary cards;
- add place/activity;
- drag/drop;
- cross-day movement;
- edit mode state;
- VIEW mode state;
- route preview;
- route apply;
- selected place state.

Do not use a global sidebar.

---

# 15. Itinerary cards

Each itinerary card may show:

```text
time
place/activity name
short metadata
thumbnail
optional note
drag handle
context menu
```

States:

```text
default
hover
selected
dragging
disabled/read-only
```

Keep cards compact.

Do not show every field at once.

Detailed editing goes into contextual drawer/dialog.

---

# 16. Plan contextual drawer

Use right-side drawer for:

```text
place details
notes
comments
editing
delete action
```

Rules:

- drawer is temporary/contextual;
- it does not replace main navigation;
- closing drawer returns user to current Plan context.

On mobile:

- drawer may become full-screen sheet.

---

# 17. Plan VIEW mode

MEMBER + VIEW must clearly see read-only status.

Use:

- small read-only badge;
- disabled edit controls;
- no draggable cursor;
- no editable affordance.

Still allow:

- viewing;
- comments where permitted;
- route preview.

Do not rely only on backend rejection for UX feedback.

---

# 18. Route optimization UI

> **Dropped (2026-10-25):** route optimization (M10) is no longer on the roadmap — user decision, replaced by AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Kept below as design history; not to be implemented.

This section belongs to optional milestone M10 after required v1 is stable. Do not expose Optimize, route preview or route apply controls before that feature is enabled.

Preview flow:

```text
Choose start
→ Optimize
→ Preview route
→ compare distance
→ Apply
```

Show:

```text
original distance
optimized distance
improvement %
optimized order
```

Apply button:

- enabled for OWNER;
- enabled for MEMBER + EDIT;
- disabled/hidden for MEMBER + VIEW.

Preview should not silently mutate itinerary.

---

# 19. Expenses page

Purpose:

```text
track expenses
understand balances
simplify settlement
```

Desktop structure:

```text
summary cards

┌──────────────────────────┬─────────────────────┐
│ Expense list             │ Settlement          │
│                          │ Who owes whom       │
└──────────────────────────┴─────────────────────┘
```

Summary cards may show:

```text
Total Spend
Your Balance
Expense count
```

Core actions:

```text
Add Expense
Edit own Expense
Delete own Expense
View split details
```

Avoid spreadsheet-heavy UI.

---

# 20. Expense item

Display:

```text
category icon
title
payer
date
amount
split summary
creator actions when allowed
```

Expandable detail may show:

- participants;
- split method;
- individual amounts.

Use drawer/dialog for create/edit Expense.

Wave H (plan 37 H-D3, H-D4, H-D5):

- The edit menu shows for the creator, or for the trip OWNER when the creator is no longer a member (orphaned Expense). The same rule guards the edit and delete handlers (`canEditExpense`; the page passes `isOwner`).
- Former members appear as `"{name} (left)"` (server label) in the list, the split detail and Settle up.
- The edit form lists the edited Expense's former payer and split users as extra rows and payer option, with their original amounts, so an unchanged save keeps balances. They are never offered in a new Expense or another Expense's edit. At 390 px a long name truncates, so `(left)` can be cut in the form row; the checkbox's accessible name keeps it.

---

# 21. Settlement UI

Show two concepts separately:

```text
Balances
Suggested transfers
```

Transfer row:

```text
From User
→
To User
Amount
```

Do not claim:

```text
minimum possible transfers
```

UI wording should use:

```text
Simplified settlement
Suggested transfers
```

---

# 22. Members page

Layout:

- lightweight card/list;
- not admin-heavy.

Member item:

```text
avatar
name
role
status
actions
```

OWNER actions:

- invite;
- remove member.

MEMBER:

- no owner controls.

OWNER:

- cannot leave.

Member:

- may leave.

Use confirmation dialog for destructive actions.

Wave H (plan 37 H-D1, H-D6): the members page reads the Settle up balance (only for a supported currency) and passes each member's balance to the dialogs.

- Remove dialog: the description always ends with `They can't rejoin with an old invite link.` With a balance, a coral note below the header: `{name} still owes {money}.` or `{name} is still owed {money}.` + `It stays in Settle up after they leave.`; the button becomes `Remove anyway` (pending `Removing…`) and sends `?confirmBalance=1`.
- Leave dialog: with a balance, `You still owe {money}.` or `Others still owe you {money}.` + `It stays in Settle up after you leave.`; button `Leave anyway` (pending `Leaving…`).
- If the server answers 409 `OUTSTANDING_BALANCE` (the page did not know the balance), the dialog shows the server message in its alert, refreshes the page and switches to the "anyway" button; the next click sends the flag.
- `{money}` is `formatMoney(amount, currency)`. The note is part of the dialog's accessible description.

Invite links open only `/invites/accept?token=...`. Preserve that local return URL through login/register, then show an explicit **Join** confirmation before calling the membership POST. Do not add `/join?...` as a second flow.

A member the OWNER removed cannot use an invite link created before the removal: the accept page shows `You were removed from this trip. Ask the owner for a new invite link.` in its error slot (403 `MEMBER_REMOVED`). A link created after the removal works.

---

# 23. Explore / Discover

Purpose:

```text
discover reusable community travel plans
```

This screen should be more editorial than the private Trip workspace.

Structure:

```text
Page heading
Large search
Filters
Latest plans
Community plan list/grid
```

Do not use a sidebar.

Public Plan card prioritizes:

```text
plan title
destination
duration
author
short description
latest publish/republish context
```

The card opens with a large 16:9 cover on top, like a travel-guide card (M9-F5): the PublicPlan's curated cover at 800 px, or the destination marble in the same 16:9 frame when there is none.

Updated 2026-10-22 (M9-F7): rounded cover with a slight zoom on hover; a "⋯" menu button on the cover's top-right corner (Share: Web Share API or copy link; Clone: the clone dialog, or login with a callback when signed out); below it the title on one line, the description clamped to two lines, then the author avatar and name with the share date on the right. No destination/duration line, verified mark, likes, views or follow. Grid: 1 / 2 / 3 / 4 columns (mobile / sm / lg / xl); the first row loads covers eagerly.

Optional visible action:

```text
View Plan
```

Clone may appear on detail page instead of every card.

---

# 24. Explore search/filter UX

Updated 2026-10-22 (M9-F7): one centered search box (placeholder "Search a destination") with a Search button under "Where to next?", and up to four suggested destinations as chips below it (most-published destinations, topped up with a fixed list). There are no separate destination or duration inputs; old `?destination=` / `?durationDays=` links still work and show removable filter chips. Do not add interest/tag, popular or featured ranking.

Do not overfill toolbar.

Filters on mobile:

- horizontal chips;
- optional filter sheet.

---

# 25. Public Plan Detail

Purpose:

```text
preview a stable community plan
before cloning
```

Unlike private workspace, this page is editorial.

Structure:

```text
Plan title
author
destination
duration
description

Clone this Plan CTA

Day-by-day itinerary
Map
Place cards
```

When the PublicPlan has a catalog cover, a 1600 px banner (16:9 on mobile, 5:2 from `sm`) sits on top of the header with the catalog `alt` text (M9-F5). Without a cover, or with a key no longer in the catalog, the header stays as before. If the photo file is missing or fails, the marble fills the banner frame.

Do not show:

- original Trip members;
- Expenses;
- ExpenseSplits;
- private comments;
- Yjs/realtime status.

Primary CTA:

```text
Clone this Plan
```

---

# 26. Clone flow

Clone requires authenticated ACTIVE user.

Suggested UX:

```text
Public Plan
   ↓
Clone this Plan
   ↓
Clone configuration
   ↓
Create private Trip
```

Before clone creation, user may need to set:

- new Trip name;
- destination confirmation;
- dates.

Exact clone date behavior is governed by Community spec.

After success:

```text
redirect to new private Trip
```

Do not edit PublicPlan directly.

---

# 27. Your Trips

Purpose:

```text
manage the user's private/current trips
```

Use card/grid layout.

Trip card:

```text
trip name
destination
dates
member avatars
current user role
```

The row thumbnail is the Trip's curated cover at 800 px (`object-cover` in the fixed square thumbnail frame), or the destination marble when the Trip has no cover (M9-F5).

Differentiate from Explore:

- private/productivity-focused;
- less editorial;
- show ownership/member context.

---

# 28. Archive after v1

Archive is a planned post-v1 feature. It is not part of the v1 navigation, schema, API or production UI.

Future design must first decide whether archive is:

- a Trip-wide lifecycle controlled by OWNER; or
- a per-user organization preference.

Archive must remain distinct from hard-delete Trip, `User.status` and `PublicPlan.status`.

---

# 29. Create Trip

Use a dedicated page or multi-step form.

Do NOT use a small modal.

Recommended steps:

```text
1. Basic info
2. Destination + dates
3. Currency
4. Review
```

Keep initial creation short.

`destination` is a required human-readable Trip field. It is not a persisted cover/media reference or a normalized Place relation.

Create Trip must not accept `planMode`; the service always creates `EDIT`. OWNER may change Plan mode after creation. Date inputs represent calendar dates and submit `YYYY-MM-DD`, never UTC-midnight timestamps.

Do not require itinerary content before Trip creation.

Success:

```text
create Trip
→ redirect to new Trip Overview/Plan
```

---

# 29.1 Plan with AI (AI-01)

Route `/trips/new/draft` (authenticated `ACTIVE` user). Shown only when the server has a valid AI
configuration (`isPlanDraftEnabled()`: an AI key and valid `AI_*` settings); otherwise the route is
404 and no entry point is rendered.

Entry points: a "Plan with AI" link on Create Trip and in the My Trips empty state. No navbar item.

The draft is generated from destination, days and interests by a third-party AI provider (default
Google Gemini `gemini-3.5-flash-lite`, free tier only; fallback `gemini-3.1-flash-lite`). Every place is checked on LocationIQ, with Photon as fallback (Wave E); a small attribution line under the draft ("Places checked with LocationIQ and OpenStreetMap · © OpenStreetMap contributors", LocationIQ linked) and under assistant place cards ("Search by LocationIQ.com · © OpenStreetMap contributors"), `text-xs text-muted-foreground`, link opens a new tab. No private
Trip data is sent.

One client flow, four states, one `h1` each:

1. **Request form** — destination; days stepper 1–7 (number input with "Fewer days" / "More days"
   buttons); interests as checkbox chips (1–5; the rest are disabled at 5, "N of 5 chosen");
   pace, budget and "Travelling as" as native radio groups; optional note with an `N/500` counter.
   The D9 privacy notice sits directly under the note field and is linked to it with
   `aria-describedby`. Its text is fixed (plan 29 D9): "Your request is sent to a third-party AI
   provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter
   personal information in the note." A ticket on the right (above the form on mobile) previews the
   request, like Create Trip. Validation uses the frozen `planDraftRequestSchema`; errors are inline
   and focus moves to the first invalid field.
2. **Waiting** — the current step as a polite status ("Finding <destination>", "Asking the AI
   for a plan", "Checking places on the map: 5 of 12"; Wave G, plan 36 G-D8), a three-step
   "Progress" list (done steps ticked), "Usually takes under a minute", skeleton day boards and a
   map placeholder; focus
   moves to the heading; **Cancel** aborts the request (AbortController) and returns to the filled
   form, or to the previous draft when regenerating.
3. **Preview** — yellow "AI draft — check opening hours before you go" badge, title, facts
   (destination as the user typed it, days, stops), actions **Create trip** (dialog), **Generate
   again**, **Edit request**; a "Check before you create" panel with one line for places that
   couldn't be placed on the map ("N suggested places couldn't be placed on the map." and a link
   to the list), days with no stops left and interests with no stops; then the shared snapshot
   body (trip notes, day-by-day departure boards, map) used by Public Plan Detail; then, when
   any place was dropped, the section "Suggested, but not on the map" (Wave F, plan 35 F-D6,
   approved by the user 2026-11-15): the dropped places grouped by day, each with its reason
   (not found on the map / too far from the destination) and the note "Add them yourself after
   you create the trip."; then the LocationIQ attribution line. Dropped places are never part
   of the itinerary or the created Trip. A draft is shown whenever at least one place was found.
4. **Failed** — for 502 and 503 (and network errors): title, plain explanation, **Try again**,
   **Edit request**, and "Back to your last draft" when one exists.

Errors by code:

| Code                                          | Where                                                                                  |
| --------------------------------------------- | -------------------------------------------------------------------------------------- |
| 422 `DESTINATION_NOT_FOUND`                   | destination field marked invalid, focused, with the message                            |
| 429 `RATE_LIMITED`                            | alert above the submit button: "Try again in about N minutes/hours" from `Retry-After` |
| 400 / 401 / 403                               | alert above the submit button (401 adds a Sign in link)                                |
| 502 `AI_DRAFT_FAILED`                         | Failed state with Try again and a neutral message (below)                              |
| 503 `AI_UNAVAILABLE`, `GEOCODING_UNAVAILABLE` | Failed state, message per code (AI busy or out of free quota / map search unavailable) |

502 covers an unusable or cut-off answer, a refusal and too few places found on the map, so the
message does not name one cause: "We couldn't turn the AI's answer into a usable plan this time.
Trying again usually helps."

Create trip dialog (after the Clone dialog): Trip name (default: draft title), Departure date,
Currency (VND / USD / EUR / JPY, as on Create Trip). `POST /api/v1/plan-drafts/trips`, then redirect
to `/trips/[id]/plan`. 400 / 401 / 403 / 429 stay in the dialog as an alert.

Storage (D5, changed 2026-11-02 by the user): the request and the latest draft live in page state
only. Nothing is stored: leaving the page, reloading it or opening "Plan with AI" again starts with
an empty form. (Earlier versions kept them in `sessionStorage` under `tripshare-plan-draft`; that
key is ignored now.) The draft is sent only to `POST /api/v1/plan-drafts/trips`.

---

# 29.2 Ask TripShare (assistant, Wave C)

Entry (changed 2026-11-03 at the user's request): a round 56 px button with the TripShare mark (aria-label "Ask TripShare") at the bottom right of `/discover` and `/trips` (shown only when AI is configured). A guest taps it and is sent to sign-in with `callbackUrl` back to the page. A signed-in user opens a Messenger-style chat window (`role="dialog"` "TripShare assistant", not modal): 25 rem wide and up to 40 rem tall at the bottom right on desktop, nearly full width (8 px gutters) on a phone. There is no overlay and no focus trap, so the page underneath stays usable while it is open; Esc or the X closes it and focus returns to the round button.

Window, top to bottom: header (TripShare mark, "TripShare assistant", "New chat" and "Close panel" icon buttons); a compact "Trip" row (select "No trip (general questions)" or one of the user's trips, with the note "The assistant will read this trip's places, days and notes."; changing it starts a new chat); the conversation (suggested questions when empty); a pill message box focused on open (Enter sends, Shift+Enter newline, Enter during IME composition does not send) with a round Send, which becomes Stop while the reply streams; under it the line "AI can make mistakes. Check opening hours and prices before you go."

Reply: text appears as it streams; then place cards (name, address, "Open map" to OpenStreetMap). With a picked trip each card shows "Add to {trip}" (adds to the place list only, not scheduled), then "Added" + "Open plan"; "Already in this trip" when it has it; "View-only: ask the trip owner to add it." when the user cannot edit. Errors (429 with minutes, 503, stopped reply) show inline with Retry. Closing the panel or reloading clears everything: nothing is stored in the browser or on the server.

---

# 29.3 Trip photos (Wave D)

**Public plan page:** when the plan has photos, the postcard at the top right is replaced by a pile of prints (`PhotoStack`, hero size): white frame, 4:3 photo, one caption line, a "2 / 5" counter at the bottom right, two prints peeking out underneath. The whole pile is one button ("Photo 2 of 5. Show next photo"): click, Enter, Space or → lifts the top print up and away (about 380 ms, a small lift and tilt, then it fades) while the next one is already in place; ← goes back; the last wraps to the first. Taps during the flip are ignored. `prefers-reduced-motion` only fades (150 ms). One photo is a plain print, not a button. A photo that fails to load shows the destination marble in the same frame. The caption of the visible photo is announced politely.

**Covers:** the first photo is the cover on the Explore card, My Trips cards and the Overview ticket thumbnail; without photos the curated cover or the marble stay.

**Overview:** a "Photos" panel sits right under the ticket (so it is near the top on a phone): the stack (compact size), "3 / 10", "Tap the photos to flip through them." and, for the owner, "Manage photos". An owner with no photos sees a dashed "Add photos from this trip" card with "Add photos" (opens the manager with the file picker). Members see the panel only when there are photos, without controls. With no photo store configured and no photos nothing is shown. Closing the manager after a change refreshes the page so the ticket thumbnail follows.

**Manager dialog ("Trip photos"):** "Add photos" (multiple files, handled one at a time with "Preparing…", "Uploading…", "Added" or the error per file; a rate limit or a lost store stops the batch), "3 / 10", the note "Photos are resized and location data is removed. When you share this trip to Explore, its photos are public.", then a grid (2 columns at 390 px, 3 on desktop): photo 1 is labelled "Cover"; each photo has "First" (Make first), "Caption" (inline field, 80 characters) and "Delete" (inline confirmation "Delete this photo? It is removed from the trip and from Explore."). The browser resizes each photo to at most 1600 px and re-encodes it (WebP, JPEG where WebP is missing), which drops EXIF.

**Share section:** "N photos will be public on Explore." and, when the photos differ from the last share, "Photos changed since you last shared. Update to show them."

---


# 30. Small edit flows

Use drawer/dialog for:

- Add/Edit Place;
- Expense create/edit;
- Comment-related contextual actions;
- Member confirmation;
- destructive confirmation;
- compact settings.

Do not create unnecessary dedicated pages.

---

# 31. Profile

Keep lightweight.

Include:

- avatar;
- name;
- email;
- device-local theme toggle;
- log out.

Name, email and avatar are read-only on this screen in v1. There is no self-service account deletion, email change or server-side theme preference in v1.

`User.name` may be null. Display provider/local name when available; otherwise use a safe presentation-only fallback such as email local-part/initials. Do not persist a fabricated name or expose the full private email outside contexts that require it.

Do not create admin-style settings console.

---

# 32. Required UI states

Every data-driven screen/component must define:

```text
loading
empty
success
validation error
API error
permission denied
read-only
disabled
```

---

# 33. Loading state

Use skeletons that match final layout.

Examples:

- card skeleton;
- itinerary row skeleton;
- Trip grid skeleton.

Avoid full-screen spinner when partial loading is possible.

---

# 34. Empty state

Empty states must explain:

- what is empty;
- what the user can do next.

Example:

```text
No expenses yet.
Add your first shared expense.
[ Add Expense ]
```

Avoid decorative empty-state copy without action.

---

# 35. Validation state

Inline validation near field.

Use:

- concise message;
- danger color;
- accessible error association.

Do not rely on toast alone for form validation.

---

# 36. API error

Use:

- inline error where possible;
- toast for transient operation error;
- retry CTA for recoverable page-level failures.

Do not expose backend stack traces.

---

# 37. Permission denied

Use clear messaging.

Examples:

```text
You can view this Plan, but editing is disabled.
```

```text
Only the Trip owner can remove members.
```

Do not show controls that will always fail when role is already known.

---

# 38. Toasts

Use toast for:

- successful mutation;
- transient error;
- background sync issue.

Auth maintenance uses the shared Sonner/shadcn toast surface for success, error, warning, and info feedback. Toast intent may survive a redirect only as an allowlisted `sessionStorage` key; never place raw provider errors, tokens, or user-facing message text in the URL. Toast does not replace field-level validation or a focused error summary.

Examples:

```text
Expense added
Plan published
Member removed
Unable to save changes
```

Do not use toast for long-form confirmation.

---

# 39. Confirmation dialogs

Required for destructive/high-impact actions:

```text
Delete Trip
Remove member
Leave Trip
Delete Expense
Delete Place when destructive
Unpublish PublicPlan
```

Button order:

- safe/cancel;
- destructive clearly marked.

When leaving or removing would leave an unsettled balance, the destructive button reads `Leave anyway` / `Remove anyway` and the amount is shown above the buttons (Wave H). Delete Expense still has no confirmation step (backlog, pre-existing).

---

# 40. Realtime collaboration UX

Show presence subtly:

- member avatars;
- online indicator;
- editing presence if implementation supports it.

Do not overload UI with cursors/labels unless useful.

Realtime error:

- show non-blocking sync warning;
- preserve local interaction when Yjs state is still valid.

Example:

```text
Changes saved locally. Server sync will retry.
```

---

# 41. Dark mode requirements

All screens must:

- preserve hierarchy;
- avoid low-contrast borders;
- use adapted map style if feasible;
- maintain readable text over images;
- preserve semantic status colors.

Dark mode is functional, not just inverted colors.

---

# 42. Accessibility

Target:

```text
WCAG 2.1 AA baseline
```

Requirements:

- sufficient color contrast;
- keyboard navigation;
- visible focus states;
- semantic buttons/links;
- form labels;
- accessible modal focus trapping;
- ESC closes dismissible dialogs;
- alt text for meaningful images;
- decorative images use empty alt;
- errors associated with fields;
- no color-only state communication.

Interactive target size:

- approximately 44x44px on touch devices where practical.

---

# 43. Keyboard behavior

Support:

- Tab navigation;
- Shift+Tab;
- Enter/Space activation;
- ESC for modal/drawer;
- keyboard-operable menus.

Drag/drop must have a non-pointer fallback where feasible.

---

# 44. Responsive breakpoints

Suggested:

```text
mobile      < 640px
tablet      640–1023px
desktop     >= 1024px
wide        >= 1440px
```

Use responsive behavior, not separate page implementations.

---

# 45. Trip Overview responsive behavior

Desktop:

- bento grid.

Tablet:

- reduce columns;
- preserve card hierarchy.

Mobile:

- single/2-column stack depending width;
- hero first;
- map and itinerary prioritized;
- secondary metrics below.

Do not preserve desktop bento geometry at the cost of usability.

---

# 46. Plan responsive behavior

Desktop:

```text
map | itinerary
```

Tablet:

- reduced split or switchable panes.

Mobile:

```text
Map
↓
Itinerary
```

Optional mobile toggle:

```text
Map | List
```

Trip tabs remain horizontally scrollable.

---

# 47. Expense responsive behavior

Desktop:

```text
Expense list | Settlement
```

Mobile:

```text
Summary
Expense list
Settlement
```

Do not force a wide table.

---

# 48. Explore responsive behavior

Desktop:

- multi-column visual grid.

Tablet:

- fewer columns.

Mobile:

- one/two-column card grid;
- horizontal filter chips;
- large search remains accessible.

---

# 49. Component inventory

Reusable UI primitives:

```text
AppNavbar
MobileMenu
TripHeader
TripTabs
PageHeader

Button
IconButton
Input
SearchInput
Select
DatePicker
FilterChip

Card
MetricCard
DestinationCard
TripCard
MemberCard
ItineraryCard
ExpenseCard
SettlementRow

Avatar
AvatarGroup
Badge
StatusBadge

Dialog
Drawer
DropdownMenu
Tooltip
Toast

Skeleton
EmptyState
ErrorState
PermissionState
```

Prefer shadcn/ui primitives where appropriate.

---

# 50. Trip Overview components

Suggested:

```text
TripHeroCard
ExpenseSummaryCard
TripRouteMap
TravelCompanionsCard
UpcomingItineraryCard
```

Avoid creating a giant monolithic Trip Overview component.

---

# 51. Map design

Use Leaflet + OpenStreetMap.

M3 uses a fixed broad default viewport centered at approximately `16.0544, 108.2022` with zoom 5 when a Trip has no Places. This is only an empty-map starting view; it does not claim that `Trip.destination` was geocoded.

Map UI:

- clean controls;
- custom TripShare marker style;
- selected marker state;
- route line;
- fit bounds to active route.

Keep map controls minimal.

Do not visually imitate Google Maps branding.

---

# 52. Motion

Use restrained motion.

Recommended:

- 150–250ms transitions;
- card hover;
- drawer transition;
- tab indicator;
- drag feedback;
- button press.

Avoid:

- large parallax;
- excessive page transitions;
- constant animations.

Respect:

```text
prefers-reduced-motion
```

---

# 53. Content tone

The v1 product UI and transactional authentication emails use English only. Keep user-facing copy centralized so another locale can be introduced later without changing domain or API contracts.

Tone:

- concise;
- friendly;
- travel-oriented;
- non-corporate.

Examples:

```text
Create a Trip
Explore Plans
Clone this Plan
Add Place
Invite People
Settle Up
```

Avoid overly playful copy in error/security flows.

---

# 54. Date/time formatting

Use locale-aware formatting.

Examples:

```text
Mar 10 – Mar 17, 2027
Day 1
09:30
```

Do not duplicate timezone complexity unless feature requires it.

---

# 55. Money formatting

Use Trip currency.

Examples:

```text
₫1,200,000
$120.50
```

Business values come from decimal-safe backend logic.

UI must not independently recalculate settlement using JS floating-point arithmetic.

---

# 56. Community vs private visual distinction

Private Trip workspace:

- productivity;
- maps;
- planning;
- metrics.

Community:

- destination;
- inspiration;
- readable itinerary preview.

Community v1 creates editorial emphasis with typography, layout, destination metadata, the detail map and, since M9-F5, an optional curated cover photo (marble fallback). There is no user-uploaded media.

Use same design system, different content emphasis.

---

# 57. Approved repository UI foundation

The UI currently in the repository was implemented by Codex from the Figma PNG 2x references and reviewed/approved by the user. It is the approved visual/UI foundation and current visual source of truth. Mock content does not make the visual design temporary.

M0.2 validates, cleans and normalizes this existing foundation. It does not wait for another export, redesign the UI or rebuild approved pages from scratch unless technically necessary.

M0.2 completed on 2026-09-27. The implementation retains the approved visual structure, uses one shared navbar/container/Trip header/Trip tabs/token foundation, hides milestone-inactive navigation, and limits mock-backed Trip screens to development. Production does not expose Discover, Expenses, the UI kit, or mock Trip pages before their implementation milestones.

During cleanup and later feature connection:

- keep visual structure;
- refactor repeated components;
- remove or isolate mock data that falsely represents implemented functionality;
- merge component, theme and routing architecture with the repository;
- remove duplicate design-system foundations;
- connect real APIs;
- connect Auth;
- connect Prisma-backed routes;
- connect Liveblocks/Yjs where applicable;
- preserve established backend/domain decisions.

Do not allow UI cleanup or later wiring to invent:

- alternative auth model;
- duplicate state store;
- REST writes for ItineraryItem;
- new backend schema;
- fake API architecture.

---

# 58. Implementation stack guidance

Preferred UI stack:

```text
Next.js App Router
TypeScript
Tailwind CSS
shadcn/ui
Lucide Icons
Leaflet
```

Use server/client components according to actual interaction needs.

Do not make all pages client components by default.

---

# 59. Design consistency checklist

Every screen must use the same:

- navbar;
- typography;
- spacing scale;
- card radius;
- icon family;
- primary color;
- button hierarchy;
- input style;
- loading patterns;
- error patterns.

Do not design each page independently.

---

# 60. Deferred and out-of-scope v1 UI

## Planned after v1

These features remain valid product directions, but they have no required v1 route, component, schema or API:

```text
Archive
Notifications
global Search
Weather
Packing List
Budget limits
Trip Readiness
```

Do not ship mock data, dead navigation items or disabled production controls for them. Add each feature through its own contract, migration and vertical slice when it enters scope.

Expected dependency order:

```text
Archive
→ Budget
→ Packing List
→ Trip Readiness
→ Notifications
→ global Search
→ Weather
```

Trip Readiness should be a transparent derived value after its contributing signals are defined. Weather will require location/timezone rules and an external provider. Global Search must enforce private membership and public publication visibility.

## Outside the planned v1 product

Do not design full feature flows for:

```text
general file upload
photo gallery
DM/chat between users
social follow graph
algorithmic social feed
complex notifications center
admin dashboard
AI chatbot implementation
AI recommendation panel
```

AI UI should be added when AI feature architecture is finalized.

---

# 61. Locked UI/UX decisions

```text
Desktop navigation:
floating top navbar

Authenticated landing:
/ shows the landing page with a "My Trips" button (UI-02, 2026-10-24); after sign-in without a return URL: Explore (/discover); My Trips (/trips) reachable from the navbar

Desktop sidebar:
none as global navigation

Global Dashboard:
none; Trip Overview is the Trip-level bento dashboard

Archive / Notifications / global Search:
post-v1, absent from v1 navigation

Trip navigation:
horizontal tabs

Context editing:
drawer/dialog

Trip Overview:
bento dashboard layout

Plan:
map + itinerary

Expenses:
financial dashboard

Explore:
editorial/community plan grid

Public Plan:
editorial detail page

Create Trip:
dedicated/multi-step page

Responsive:
desktop-first, responsive tablet/mobile

Mobile global navigation:
hamburger/menu

Dark mode:
supported

Accessibility:
WCAG 2.1 AA baseline

Media:
curated cover key on Trip/PublicPlan (M9-F5, OWNER picks from a static catalog, marble fallback); no upload subsystem in v1

Community discovery:
latest + text search + destination/duration filters; no featured or tags; cards show the curated cover (M9-F5)

Route optimization UI:
dropped 2026-10-25 (plan 29 D10); not built

Icons:
Lucide

Typography:
Bricolage Grotesque (--font-display) + Plus Jakarta Sans (--font-sans), see §7 (2026-10-17)

Product language:
English only in v1; copy remains localization-ready

Profile:
read-only identity + device-local theme + log out; no self-service delete/email change

UI base:
shadcn/ui + Tailwind

Approved UI foundation:
current repository UI is the visual source of truth
validate/cleanup/normalize in M0.2; one design system only

Discover navigation:
hidden through M6; expose only in M7 when real public-plan list/detail is implemented
```

---

# 62. V1 application routes

Public routes:

```text
/login
/register
/verify-email
/forgot-password
/reset-password
/discover
/plans/[publicPlanId]
```

Protected routes:

```text
/trips
/trips/new
/trips/new/draft          (only when an AI key is configured, AI-01)
/trips/[tripId]
/trips/[tripId]/plan
/trips/[tripId]/expenses
/trips/[tripId]/members
/profile
/invites/accept
```

`/discover` (Explore) is the authenticated landing (decision 2026-10-17). `/trips` is My Trips, reachable from the navbar. `/trips/[tripId]` is Trip Overview. V1 has no `/dashboard`, `/archive`, `/notifications` or global `/search` route.

Route availability is milestone-aware: `/discover` and `/plans/[publicPlanId]` are v1 Community routes exposed only from M7, after real public list/detail exists. Existing Discover visual components remain approved design references; their prior presence was not evidence that Community implementation was complete.

---

# 63. Screen, data and permission contract

| Screen             | Primary API/data                                         | Access                                                 |
| ------------------ | -------------------------------------------------------- | ------------------------------------------------------ |
| Your Trips         | `GET /api/v1/trips`                                      | authenticated `ACTIVE` user                            |
| Create Trip        | `POST /api/v1/trips`                                     | authenticated `ACTIVE` user                            |
| Trip Overview      | Trip detail, members, itinerary summary, expense summary | Trip member                                            |
| Plan               | places, itinerary read model, realtime auth              | Trip member; writes follow role + `planMode`           |
| Expenses           | expenses and live settlement                             | Trip member; mutation ownership follows API contract   |
| Members            | members, invite, remove, leave                           | Trip member; OWNER-only controls hidden from MEMBER    |
| Explore            | `GET /api/v1/public-plans`                               | public                                                 |
| Public Plan Detail | `GET /api/v1/public-plans/:publicPlanId`                 | public when `PUBLISHED`                                |
| Clone              | `POST /api/v1/public-plans/:publicPlanId/clone`          | authenticated `ACTIVE` user                            |
| Plan with AI       | `POST /api/v1/plan-drafts`                               | authenticated `ACTIVE` user; hidden without an AI key  |
| Create from draft  | `POST /api/v1/plan-drafts/trips`                         | authenticated `ACTIVE` user                            |
| Profile            | Auth session identity and device-local theme             | authenticated `ACTIVE` user; no profile mutation in v1 |

Every protected screen must handle `ACCOUNT_DISABLED` by ending access to protected content and returning the user to authentication. Client-side role state only controls affordances; the server remains authoritative.

---

# 64. Publish, republish and unpublish UI

Publication controls live in the Trip Overview more menu or a clearly labeled OWNER action. MEMBER does not see publication management controls.

Publish/republish uses a dialog or drawer with:

```text
title        required; prefill Trip.name
destination  required; prefill Trip.destination
description  optional; prefill Trip.description
```

There is no cover/media field in the publish form: publish and republish copy the Trip's current cover key (M9-F5). First publish creates the public plan. Republish updates the existing snapshot and keeps the same PublicPlan ID. Private edits do not update the public snapshot until OWNER explicitly republishes.

Unpublish requires confirmation. It removes the plan from Explore, public detail and clone while retaining the hidden snapshot for later republish.

When the Trip cover differs from the PublicPlan cover, the publication panel shows "Republish to update the public cover." It disappears once republish copies the current cover.

## 64.1 Cover photo picker (M9-F5)

"Manage & share" has a "Cover photo" card above Trip settings: the current cover (16:9 preview, marble when none) and its label ("No cover" for `null` or a key no longer in the catalog). The card reads the cover from `GET /api/v1/trips/:tripId` when the dialog opens (loading skeleton; error with Try again).

- OWNER sees "Change cover", which opens "Choose a cover photo": native radio inputs in one group, "No cover" first, then one labelled fieldset per catalog group, each option a 16:9 thumbnail with its label. Arrow keys move the selection; focus starts on the selected option; the focus ring and a check mark show on the tile.
- "Save cover" is enabled only when the choice differs and sends `PUT /api/v1/trips/:tripId/cover`. While it runs, the preview shows the choice and the controls are disabled ("Saving…"). On success the picker closes, focus returns to "Change cover" and a status line confirms the change, without a reload. On error the preview rolls back, the picker stays open with the API message in an alert, and the choice is kept for a retry. Cancel discards the choice.
- MEMBER sees the cover and "Only the owner can change the cover." with no controls. "Manage & share" itself is OWNER-only in the workspace; the server enforces OWNER on `PUT /cover`.

## Wave G additions (plan 36, 2026-11-22)

- **Destination suggestions:** one line per place (no duplicates, no wards or communes, no
  airports); islands, archipelagos and bays are offered; nothing is offered whose name does not
  contain what was typed (from 3 letters). An empty list is allowed: the field still takes free
  text.
- **Static public pages:** `/`, `/login`, `/register` and `/plans/[publicPlanId]` are served
  from the CDN. Signed-in buttons on the landing page come from a hint cookie before paint, so a
  signed-in visitor does not see "Sign in" first. On a public plan the navbar shows the generic
  account icon until the session answers, then the avatar; the Like button of a signed-in viewer
  is shown greyed (not clickable) until their own like state arrives.
- **Plan tab while connecting:** instead of the skeleton, the saved plan from the database is
  shown read-only ("View only" badge) with the note "Showing the saved plan. You can edit it once
  you are connected."; the live plan replaces it when realtime is synced. A trip without saved
  days keeps the skeleton.
