# TripShare — Codex Handoff Context

Use this file as the authoritative handoff context for continuing TripShare planning/spec work in Codex CLI.

The repository contains numbered domain docs through `docs/plans/12-implementation-plan.md`.

For original locked decisions, use this handoff. For Community/Auth/Settlement decisions made afterward, the finalized domain docs, `11-community-decisions.md` and `plans/12-implementation-plan.md` supersede the corresponding unresolved sections here.

Do not silently invent unresolved product/architecture decisions. If a decision is not locked below and materially affects schema/API/architecture, ask the user before changing it.

---

# 1. Project

TripShare is a graduation/portfolio web app for collaborative group-trip planning.

Target:
- real deployment;
- ~20–30 users initially;
- production-oriented architecture;
- strong technical depth;
- implementation assisted heavily by AI/Codex.

Primary stack:

```text
Next.js App Router
TypeScript
PostgreSQL
Neon
Prisma
Auth.js / NextAuth
Yjs
Liveblocks
Leaflet + OpenStreetMap
Vitest
Playwright
GitHub Actions
Vercel
Sentry
```

Architecture is a Next.js monolith with service layer.

Do not introduce microservices, repository layer, Redis, durable queue, or worker infrastructure unless a later requirement justifies them.

---

# 2. Documentation style

Docs are primarily for AI/Codex, not tutorial material.

Requirements:
- concise;
- explicit contracts;
- implementation-oriented;
- minimal repetition;
- clear invariants;
- clear ownership/source-of-truth rules;
- avoid long educational explanations.

---

# 3. Current docs

Repository contains approximately:

```text
docs/01-overview.md
docs/02-erd.md
docs/03-api-routes.md
docs/04-auth-permissions.md
docs/05-services.md
docs/06-debt-simplification.md
docs/07-realtime-sync.md
docs/08-route-optimization.md
docs/09-testing-strategy.md
docs/10-deployment.md
```

These docs were produced before the newest scope expansion.

The next task is to update them where necessary to include the new Community layer.

---

# 4. Product scope — latest decision

Do NOT wait until the old v1 is fully implemented before adding Community design.

The official v1 should now contain:

## v1 Core

```text
Authentication
Trip
Trip membership
Places
Collaborative Plan
Yjs/Liveblocks realtime
Expense Tracking
Debt Settlement
```

## v1 Community

```text
Publish Plan
Explore Public Plans
Clone Public Plan
```

## v1 Stretch

```text
Route Optimization
```

## Later / v1.x

```text
AI semantic search
AI chatbot
AI plan recommendation
AI place recommendation
```

AI is intentionally deferred until core + community are stable.

However, Community data must be designed so AI can index/search it later without redesigning private Trip architecture.

---

# 5. Product direction

Do not turn TripShare into a full social network.

Preferred direction:

```text
Community Travel Plans
```

not:

```text
Facebook-style travel social network
```

For v1, prioritize:

```text
Publish
Explore
Clone
```

Potential blog/posts/likes/comments/follow/feed ranking are NOT currently locked into v1.

Do not add them automatically.

---

# 6. Core domain decisions

## 6.1 Plan and Expense are separate areas

UI/product concept:

```text
Plan tab
Expense Tracking tab
```

`Trip.planMode` affects Plan only.

It must NOT affect Expense Tracking.

## 6.2 Trip Plan mode

```text
Trip.planMode = VIEW | EDIT
default = EDIT
```

Only OWNER may switch mode.

Permissions:

```text
OWNER:
always Plan read/write

MEMBER + EDIT:
Plan read/write

MEMBER + VIEW:
Plan read-only
except:
- create comment
- delete own comment
- route preview
```

## 6.3 Trip creation

`Trip.destination` is a required human-readable string used by Trip UI and publication prefill. It is not a Place relation or media field. A cloned Trip takes destination from `PublicPlan.destination`.

Creating a Trip must atomically create:

```text
Trip
OWNER TripMember
empty YjsDocument
```

`Trip.createdBy` corresponds to OWNER.

No ownership transfer in v1.

OWNER cannot leave Trip.

OWNER may delete Trip.

## 6.4 Membership

Roles:

```text
OWNER
MEMBER
```

OWNER:
- invite;
- remove members;
- change plan mode;
- delete Trip.

MEMBER:
- may leave Trip.

On leave/remove:

```text
delete TripMember
retain historical domain data
```

Historical:
- Expense;
- ExpenseSplit;
- Comment;
- Place;
- other historical references

must not be erased because membership changed.

No notification/activity subsystem in v1.

---

# 7. Invite model

v1 invite is a reusable signed token.

Token contains at least:

```text
tripId
expiry
```

It may be used by multiple authenticated users until expiry.

No `TripInvitation` table in v1.

No per-token revoke/audit in v1.

Do not assume email delivery is implemented.

---

# 8. Authentication

Methods:

```text
Google OAuth
Email + Password
```

Anyone may register.

Email/password:
- email verification required before login;
- forgot/reset password included;
- reset token is one-time + expiry.

Google OAuth:
- if provider email is verified and matches existing email/password User,
  auto-link to same User.
- if that local password/email credential was never verified, auto-link must invalidate/remove the password credential and old verification/reset tokens; password can be re-established only through verified recovery/reset.

No email-change feature in v1.

JWT session is preferred.

JWT stores identity/minimal identity only.

Do NOT store dynamic Trip permissions in JWT.

Every protected request must query current DB state for dynamic authorization.

---

# 9. User lifecycle

User status:

```text
ACTIVE
DELETED
BANNED
```

## ACTIVE

Normal account.

## DELETED

Soft-deleted:
- cannot login;
- historical User row remains;
- original email may be registered again;
- unused AuthTokens are invalidated;
- OAuth Account records are unlinked/deleted so the same Google identity may create/link a new User ID.

Implementation decision:

```text
replace deleted user's email with generated unique tombstone email
```

Do not hard-delete User row.

## BANNED

- cannot login;
- keep original email;
- keep OAuth Account identity;
- original email cannot be reused.
- provider identity cannot be reused.

Every protected request must reject:

```text
User.status != ACTIVE
```

Generic API response may use:

```text
ACCOUNT_DISABLED
```

Do not expose whether account is DELETED vs BANNED unnecessarily.

No ADMIN role/UI/API in v1.

Admin-like intervention may be done directly in DB.

---

# 10. Authorization semantics

If authenticated user requests Trip resource but is not a member:

```text
403
```

Do NOT hide it as 404.

Dynamic checks may include:

```text
User.status
TripMember.role
Trip.planMode
resource ownership
```

Authorization order used in existing docs:

```text
authenticate
check User ACTIVE
load resource
check Trip membership
check role / planMode
check resource ownership
business validation
```

---

# 11. Comments

Comments belong to Place.

Rules:

```text
any current Trip member:
create comment

comment creator:
delete own comment

owner:
no override delete permission
```

No comment edit in v1.

---

# 12. Expense Tracking

Plan mode has no effect on Expenses.

Any current Trip member may create an Expense.

Only:

```text
Expense.createdBy
```

may update/delete that Expense.

OWNER does not override creator ownership.

`Expense.createdBy` and `Expense.paidBy` are distinct.

`paidBy` does not have to be part of the split participants.

Supported split types:

```text
EQUAL
PERCENTAGE
CUSTOM
```

---

# 13. Settlement / debt simplification

No `SettlementRecord` in v1.

Settlement is calculated live from:

```text
Expense
ExpenseSplit
```

Algorithm:

```text
calculate net balances
→ largest debtor ↔ largest creditor greedy matching
```

Do NOT claim global minimum transaction count.

Money:
- Prisma Decimal / decimal-safe arithmetic;
- never JavaScript floating-point `number` for money business logic.

Each Trip has one currency.

Currency precision uses mapping:

```text
VND = 0
JPY = 0
USD = 2
EUR = 2
...
```

Do not force 2 decimals for all currencies.

EQUAL rounding:
- distribute remainder using the exact client-supplied `userIds/splits` order.

PERCENTAGE:
- percentages sum to 100;
- normalize deterministic rounding so split amounts sum to Expense amount.

CUSTOM:
- supplied amounts must sum to Expense amount.

Historical users:
- left member remains in settlement if historical balance exists;
- DELETED user remains in settlement if historical balance exists.

Zero-balance user:
- included in balances;
- omitted from transfers.

Baseline transaction metric:

Count one raw repayment obligation when:

```text
split.userId != expense.paidBy
AND split.amount > 0
```

Do not count self-payment.

---

# 14. Realtime architecture

Realtime is for collaborative Plan.

Provider:

```text
Liveblocks
```

CRDT:

```text
Yjs
```

Locked topology:

```text
1 Trip = 1 Liveblocks room
1 Trip = 1 Yjs document
```

Yjs is authoritative collaborative state.

PostgreSQL:

```text
Itinerary
ItineraryItem
```

is a relational/materialized read model.

Do NOT introduce independent REST write CRUD for `ItineraryItem`.

Allowed collaborative write path:

```text
Client
→ Yjs
→ Liveblocks
→ persistence/materialization
→ PostgreSQL read model
```

---

# 15. Realtime authorization

Backend service:

```text
realtimeService
```

derives permissions from current DB state.

Mapping:

```text
OWNER:
read + write

MEMBER + EDIT:
read + write

MEMBER + VIEW:
read only
```

When owner changes:

```text
EDIT → VIEW
```

active MEMBER should lose write permission and re-auth/refresh access.

OWNER retains write permission.

Removed member loses realtime access.

Disabled User loses realtime access.

Do not cache permission in v1.

---

# 16. Realtime persistence

Persistence debounce:

```text
2 seconds
```

Flow:

```text
Yjs update
→ debounce
→ persist Yjs snapshot
→ materialize Itinerary/ItineraryItem
```

Snapshot + materialization occur in the same sync cycle.

Failure rule:

```text
Yjs remains source of truth
do not rollback realtime edit
```

Retry:

```text
attempt 1
500ms
attempt 2
1s
attempt 3
2s
```

After retries exhausted:
- report to Sentry;
- retry on a later sync opportunity.

No durable queue/worker in v1.

No:
- Redis;
- Celery;
- BullMQ;
- dedicated worker;
- custom WebSocket server.

---

# 17. Places and itinerary

`Place` contains:

```text
latitude
longitude
```

This is enough for v1 route optimization.

Itinerary:

```text
Unique(tripId, dayIndex)
Unique(tripId, date)
```

Service invariant:

```text
Trip.startDate <= Itinerary.date <= Trip.endDate
```

All three fields are calendar dates backed by PostgreSQL `DATE` (`DateTime @db.Date` if Prisma requires) and serialized as `YYYY-MM-DD`, never UTC-midnight timestamps.

M3 Place deletion baseline uses relational `409 PLACE_IN_USE` guard and `ItineraryItem.placeId onDelete: Restrict`; DELETE never mutates Yjs. **D-M4-03 supersedes the old physical-delete/lifetime C07 contract from M4 onward:** migration `004_place_archive` adds nullable `Place.archivedAt`. Check current authoritative Yjs under per-Trip serialization; current reference → `409 PLACE_IN_USE`, otherwise archive row and keep Comments/User history. Archived Place is hidden from normal catalog/detail/PATCH/new selection, cannot be restored in v1, and its ID is never reused. Later archived same-Trip Yjs reference is a valid tombstone with safe removed-place presentation, not a dangling FK or resurrection; nonexistent/cross-Trip references remain invalid. Trip deletion may physically cascade both active/archived Places after itinerary projection removal. Strict room cutover remains for permission revocation/fail-closed reconnect, not preventing all archived IDs in Yjs. M4 production implementation remains pending, but C07 is no longer a decision blocker.

One Yjs document across the whole Trip allows cross-day drag/drop.

---

# 18. Route optimization

> **Dropped (2026-10-25):** route optimization (M10) is no longer on the roadmap — user decision, replaced by AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Kept below as design history; not to be implemented.

Stretch feature.

Algorithm:

```text
Nearest Neighbor
+
2-opt
```

User selects start Place.

No fixed end Place.

Distance:

```text
Haversine(latitude, longitude)
```

No external routing API.

Do NOT consider:
- traffic;
- opening hours;
- road distance;
- time window;
- visit duration;
- multi-day optimization.

API is preview-only.

Response includes:

```text
optimizedOrder
originalDistanceKm
optimizedDistanceKm
improvementPercent
```

Route must never return worse than original input.

Apply flow:

```text
preview
→ user clicks Apply
→ client writes optimized order into Yjs
→ normal realtime sync
```

Permissions:

```text
OWNER:
preview + apply

MEMBER + EDIT:
preview + apply

MEMBER + VIEW:
preview only
```

No hard place-count limit in v1.

---

# 19. Services architecture

Function-based services.

No class requirement.

No repository layer in v1.

Services may call Prisma directly.

Existing service model:

```text
authService
tripService
memberService
placeService
commentService
itineraryService
realtimeService
itinerarySyncService
expenseService
settlementService
routeOptimizationService
```

`itineraryService`:
- reads relational/materialized itinerary;
- not the collaborative write source.

`realtimeService`:
- authorization gateway for room access.

`itinerarySyncService`:
- Yjs snapshot persistence;
- relational materialization.

`settlementService`:
- self-queries DB;
- read + calculate only;
- no settlement persistence.

`routeOptimizationService`:
- compute preview only;
- no order persistence.

Do not introduce large generic `planService` unless future design clearly needs it.

---

# 20. API conventions

Base:

```text
/api/v1
```

Success returns resource directly.

No generic success envelope.

Error shape:

```json
{
  "error": {
    "code": "...",
    "message": "..."
  }
}
```

Typical:
- create: 201;
- delete: 204;
- calendar dates: `YYYY-MM-DD`; timestamps: ISO 8601 datetime;
- money: decimal strings.

Existing core routes include:

```text
GET    /api/v1/trips
POST   /api/v1/trips
GET    /api/v1/trips/:tripId
PATCH  /api/v1/trips/:tripId
DELETE /api/v1/trips/:tripId

PATCH  /api/v1/trips/:tripId/plan-mode

GET    /api/v1/trips/:tripId/members
POST   /api/v1/trips/:tripId/invites
POST   /api/v1/invites/accept
DELETE /api/v1/trips/:tripId/members/:userId
POST   /api/v1/trips/:tripId/leave

GET/POST      /api/v1/trips/:tripId/places
GET/PATCH/DELETE /api/v1/trips/:tripId/places/:placeId

GET/POST /api/v1/trips/:tripId/places/:placeId/comments
DELETE   /api/v1/trips/:tripId/places/:placeId/comments/:commentId

GET  /api/v1/trips/:tripId/itinerary
POST /api/v1/trips/:tripId/realtime-auth

POST /api/v1/trips/:tripId/itineraries/:itineraryId/route-preview

GET/POST /api/v1/trips/:tripId/expenses
GET/PATCH/DELETE /api/v1/trips/:tripId/expenses/:expenseId

GET /api/v1/trips/:tripId/settlement
```

No REST write CRUD for `ItineraryItem`.

---

# 21. Testing

Stack:

```text
Unit:
Vitest

Integration:
Vitest + real PostgreSQL test DB

E2E:
Playwright
```

Do not mock Prisma for integration tests.

Realtime E2E:
- use two Playwright browser contexts;
- simulate two users.

Every PR CI should run:

```text
lint
typecheck
unit
integration
E2E
build
```

No global coverage percentage target.

Prioritize:
- critical business logic;
- permission boundaries;
- algorithms;
- transactions;
- failure paths.

---

# 22. Deployment

Production:

```text
App:
Vercel

Database:
Neon PostgreSQL

CI:
GitHub Actions

CD:
Vercel automatic deployment

Monitoring:
Sentry + Vercel logs
```

Environments:

```text
development
test
production
```

No staging environment in v1.

Use Prisma migrations.

Do not use `prisma db push` as production migration process.

No production background infrastructure:
- Redis;
- worker;
- queue;
- Kubernetes;
- custom WebSocket server.

---

# 23. File upload / media

Current decision:

```text
No file/image upload in v1 core.
```

Do not add:
- Attachment;
- Media;
- TripPhoto;
- upload storage integration

unless the new Community design explicitly requires and the user approves it.

OAuth avatar is not equivalent to a general media-upload subsystem.

---

# 24. New Community scope — design constraints

The next major documentation task is to design:

```text
Publish Plan
Explore Public Plans
Clone Public Plan
```

## Critical architectural decision already locked

Do NOT expose a live private Trip directly as the public object.

Preferred model:

```text
Private Trip
→ Publish
→ PublicPlan snapshot
```

The public artifact should be separate from the live collaborative Trip.

Architecture requirements:
- public readers must not access private Trip/member/expense state;
- public content should not unexpectedly change because Yjs private edits continue;
- cloning should operate from stable public data;
- future AI indexing should operate on public content;
- Expenses must never be published/cloned by default.

The snapshot may be immutable or versioned/re-published, but the exact update/version lifecycle is NOT yet locked.

Ask the user before deciding that lifecycle.

---

# 25. PublicPlan requirements already implied

At minimum, a PublicPlan will likely need public/indexable information such as:

```text
title
description
destination
duration / date-independent day count
author
publishedAt
itinerary snapshot
place snapshot
```

This is NOT a final schema.

Do not create tables/JSON structure until asking/deciding:
- normalized tables vs JSON snapshot;
- publication update/version behavior;
- whether cover image exists;
- whether public plan includes exact dates or only relative days;
- discoverability fields/tags;
- public visibility lifecycle.

---

# 26. Clone constraints

Clone should create a new private Trip owned by the cloning user.

Conceptual flow:

```text
PublicPlan
→ clone
→ new Trip
→ OWNER TripMember
→ YjsDocument
→ Plan/Place initial state
```

Do not clone:
- Expenses;
- ExpenseSplits;
- Trip members;
- comments from private Trip;
- private metadata.

Exact handling of:
- Trip dates;
- place IDs;
- itinerary IDs;
- Yjs initialization;
- author attribution

is not yet fully locked.

Ask before finalizing schema/API.

---

# 27. Explore requirements

Explore should focus on Community Plans.

Do not automatically add:
- follow system;
- DMs;
- notification feed;
- algorithmic social feed;
- full blogging platform.

Explore may later support:
- search;
- destination filter;
- duration filter;
- latest/popular sort.

Exact v1 filters/ranking are not yet locked.

Ask before specifying them.

---

# 28. Future AI compatibility

AI implementation is later.

Current architecture should make this possible:

```text
PublicPlan
→ searchable/indexable text
→ embeddings
→ vector search
→ LLM
→ answer/recommendation + citations
```

AI should primarily read:

```text
public/community data
```

not arbitrary private Trip data.

Do not add vector DB/indexing implementation to v1 docs yet unless explicitly requested.

Potential future AI capabilities:

```text
semantic search for plans
chatbot querying public plans
plan recommendation
place recommendation
```

These are later-phase features.

---

# 29. Important unresolved decisions

Do NOT silently decide these:

## Community — resolved after handoff

`docs/11-community-decisions.md` and the finalized contracts in `docs/02`–`docs/05`/`docs/09` supersede the unresolved checklist that originally appeared here. The locked implementation order is now in `docs/plans/12-implementation-plan.md`.

## Auth — resolved after handoff

The user selected:

```text
Auth.js Account table for Google OAuth linking
+ one shared AuthToken table
  type = EMAIL_VERIFY | PASSWORD_RESET
+ hashed one-time token + expiry + usedAt
+ JWT sessions; no Session table in v1
+ Argon2id password hashing; benchmark on Vercel runtime
+ Resend for verification/reset email delivery
```

Additional locked auth lifecycle:

```text
User.name nullable; no fabricated persisted name from email
DELETED = tombstone email + invalidate token + unlink/delete OAuth Account
BANNED = retain email + OAuth Account identity
verified Google auto-link to unverified local User invalidates password/token state
```

M1 may use DB cooldown for resend/reset. Edge/provider rate limiting is required before public production but does not block local/test development; do not add Redis/worker/queue solely for auth rate limiting. Real Google OAuth and Resend delivery smoke may remain pending without credentials/domain and do not block independent M2 local/test work, but production readiness stays incomplete.

## Realtime

Exact SDK-specific mechanism for invalidating Liveblocks write permission on `EDIT → VIEW` should follow the current Liveblocks SDK during implementation.

## Settlement — resolved after handoff

For equal creditor/debtor balances, the normative deterministic tie-break is `userId ASC` on each side.

## UI/UX — resolved after handoff

`docs/13-ui-ux-spec.md` is the UI source of truth. V1 uses English copy, Geist, Your Trips as the authenticated landing and Trip Overview as the Trip-level bento dashboard. Profile has read-only identity, device-local theme and log out; there is no self-service account deletion/email change.

Superseded 2026-10-17: authenticated landing = Explore (/discover), xem docs/13 §12.

Archive, Notifications, global Search, Weather, Packing List, Budget limits and Trip Readiness are planned after v1 and must not appear as dead controls or mock-data production screens.

The current repository UI was implemented from the Figma PNG 2x references and approved by the user. It is the approved visual/UI foundation and current visual source of truth. M0.2 audits, cleans and normalizes this foundation without redesign: preserve approved layouts/navbar/page structure, consolidate duplicate component/theme/routing primitives and remove or isolate mock behavior that falsely represents completed functionality. Existing Discover visual components may remain unused, but `/discover` and its navigation are not exposed before M7; Discover returns only when real public-plan list/detail is implemented.

CI supports both `push` and `pull_request` to `main`; PR/feature branch workflow is optional for larger/risky changes. Required lint, typecheck, unit, integration, E2E and build checks remain mandatory.

---

# 30. Implementation handoff status

Documentation design is complete through `docs/13-ui-ux-spec.md`. Implementation should now follow:

```text
M0 Bootstrap — COMPLETE (2026-09-27)
M1 Data + Auth — COMPLETE
M2 Trip + Membership — COMPLETE
M3 Place + Plan foundation — COMPLETE
M4 Yjs realtime — COMPLETE
M5 Expense + Settlement — COMPLETE (2026-10-04)
M6 Publish Plan — COMPLETE (2026-10-05)
M7 Explore Public Plans — COMPLETE (2026-10-07)
M8 Clone Public Plan — COMPLETE (2026-10-10)
M9 Hardening + Release
M10 Route Optimization (optional stretch) — dropped 2026-10-25, replaced by AI-01 (plan 29 D10)
Future AI (later phase)
```

M0.1–M0.4 passed their local exit gates. The approved repository UI remains the visual foundation; M0 cleanup consolidated shared navigation/tabs/tokens and retained useful later-milestone components without routing them. `/discover` remained hidden through M6 and is now the real M7 public list; `/trips/[tripId]/expenses` is the real M5 screen.

M0–M8 are COMPLETE locally/automated as of 2026-10-10. M4 Liveblocks/Yjs behavior and webhook recovery remain intact. M5 provides exact private Expense CRUD and deterministic live settlement. M6 adds migration `006_public_plan`, privacy-safe authoritative Plan publication, ACTIVE OWNER publication management and atomic lifecycle handling. M7 adds anonymous `PUBLISHED` public list/detail APIs, PostgreSQL search/filter/keyset pagination, responsive Discover/detail pages and Discover navigation. M8 adds authenticated atomic PublicPlan clone into an independent private Trip, fresh remapped SQL/Yjs identities, safe attribution, clone configuration UI and source/clone lifecycle independence. The verifier-discovered clone/author-disable lock inversion was remediated with deterministic User-before-PublicPlan locking and a real `banUser` race regression. Final M8 gates passed with 101 unit, 79 PostgreSQL integration, 15 Liveblocks provider and 9 Playwright tests, plus frozen install, Prisma generate, format/lint/typecheck/build/diff/credential/M9-scope scans. M8 added no schema, migration or dependency; M9 was not started. `tripshare_dev` was not reset or modified. Real Google callback/link and Resend delivery smoke remain pending external credentials/domain; remote CI has not run because no remote repository is configured.

---

# 31. Codex behavior requirements

When continuing the project:

```text
- read existing docs before editing;
- preserve locked decisions;
- keep docs concise;
- avoid tutorial prose;
- avoid speculative architecture;
- ask before adding new subsystem;
- update cross-file references when a decision changes;
- detect contradictions across docs;
- prefer production-oriented contracts;
- do not widen scope silently.
```

If existing docs conflict with this handoff, report the conflict and update them to this latest state.
