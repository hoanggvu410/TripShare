# TripShare — M6 Detailed Implementation Plan

**Contract freeze:** `M6-FREEZE-01`, 2026-10-04

**Baseline:** M0–M5 complete; M6 not started when this freeze was written.

**Authority:** `docs/11-community-decisions.md`, `docs/02-erd-final.md`, `docs/03-api-routes.md`, `docs/04-auth-permissions.md`, `docs/05-services.md`, `docs/09-testing-strategy.md`, and the later milestone boundary in `docs/plans/15-m4-m8-implementation-plan.md`.

## 1. Decision audit and scope

No unresolved product or architecture decision blocks M6. The following stale wording is resolved by the later approved plan rather than reopened:

- the M6 heading in `docs/plans/12-implementation-plan.md` must say migration `006_public_plan`, not `005`;
- Discover navigation and `/discover` remain disabled through M6 and activate only with real public list/detail in M7.

M6 implements only OWNER publication management:

- migration `006_public_plan`;
- public-safe snapshot v1 projector;
- first publish, republish, management read, and idempotent unpublish;
- source Trip deletion and author `DELETED`/`BANNED` lifecycle integration;
- Trip Overview OWNER publication UI;
- unit, PostgreSQL integration, component, and E2E coverage.

M6 explicitly excludes Explore/Discover navigation, `/discover`, public list/detail routes or pages, clone, attribution presentation, cover/media, likes, public comments, AI/vector search, admin, queue, worker, Redis, and any REST itinerary mutation.

## 2. Migration `006_public_plan`

Add enum `PublicPlanStatus { PUBLISHED, UNPUBLISHED }` and model `PublicPlan`:

- stable `id`;
- nullable unique `sourceTripId`, `onDelete: Restrict`;
- required `authorId`, `onDelete: Restrict`;
- required `authorNameSnapshot`;
- required `title`, optional `description`, required `destination`;
- positive `durationDays`;
- `status`, JSON `snapshot`, `publishedAt`, `createdAt`, `updatedAt`.

Add nullable Trip lineage fields `sourcePublicPlanId`, `sourceAuthorId`, and `sourceAuthorNameSnapshot`, with `Restrict` FKs for the first two. They remain unwritten until M8 but ship in this cohesive Community migration.

Raw SQL invariants and indexes:

- `CHECK (durationDays > 0)`;
- `CHECK (status <> 'PUBLISHED' OR sourceTripId IS NOT NULL)`;
- all three Trip lineage fields are all-null or all-present;
- latest keyset index `(status, publishedAt DESC, id DESC)`;
- destination/duration/latest expression index;
- duration/latest index;
- `simple` full-text GIN expression index over title, destination, description;
- `(authorId, status)` lifecycle index.

Migrations 001–005 are immutable. Verify a fresh 001→006 path and an upgrade 005→006 path on dedicated `tripshare_test`; never destructively reset `tripshare_dev`.

## 3. Snapshot/projector contract

The authoritative input is the current Liveblocks/Yjs Plan fetched through the existing serialized sync path. Publishing never accepts snapshot, IDs, duration, author, status, or timestamps from the client.

Snapshot v1 is:

```ts
type PublicPlanSnapshotV1 = {
  schemaVersion: 1;
  places: Array<{
    key: string;
    name: string;
    address: string | null;
    latitude: number;
    longitude: number;
    category: string | null;
  }>;
  days: Array<{
    dayIndex: number;
    notes: string | null;
    items: Array<{
      placeKey: string;
      order: number;
      startTime: string | null;
      notes: string | null;
    }>;
  }>;
};
```

Projection rules:

- `days` preserve continuous 1-based relative order; exact dates and source day/item IDs are removed;
- `durationDays = snapshot.days.length` and must be positive;
- only Places referenced by an itinerary item are included, in deterministic first-reference order, with deterministic snapshot-local keys `place_1`, `place_2`, ...;
- every item `placeKey` resolves inside `snapshot.places`;
- item order remains zero-based and `startTime` is optional local `HH:mm` only;
- a missing, cross-Trip, or archived referenced Place fails closed with `409 INVALID_PUBLICATION_SNAPSHOT`; it is never silently exposed or dropped;
- all data is deny-by-default allowlisted.

The snapshot never contains private Trip/Place/Itinerary/ItineraryItem IDs, calendar dates, creator/owner fields, Trip members, expenses/splits, private comments, Yjs bytes, Liveblocks room/auth/metadata, credentials, or unrelated Place catalog entries.

## 4. API and DTO freeze

### Request

`POST /api/v1/trips/:tripId/publication`

```ts
type PublishPlanRequest = {
  title: string;
  description?: string | null;
  destination: string;
};
```

The request is strict. `title` and `destination` are trimmed and non-empty; `description` is trimmed and nullable/optional. No client field may set snapshot or server metadata.

### Management DTO

```ts
type PublicPlanManagementDto = {
  id: string;
  title: string;
  description: string | null;
  destination: string;
  durationDays: number;
  author: { name: string };
  status: "PUBLISHED" | "UNPUBLISHED";
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
  snapshot: PublicPlanSnapshotV1;
};
```

`sourceTripId` and `authorId` are never returned. Because `User.name` is nullable while the approved public DTO requires a string, publication snapshots use the current trimmed name or the existing neutral UI fallback `Traveler`; this is presentation normalization, not identity fabrication in the User row.

### Routes and statuses

- `POST`: first publish returns `201`; republish/reactivate returns `200` with the management DTO.
- `GET /api/v1/trips/:tripId/publication`: returns `200` for both statuses; never-published returns `404 PUBLICATION_NOT_FOUND`.
- `DELETE /api/v1/trips/:tripId/publication`: returns `204`; repeated unpublish returns `204`; never-published returns `404 PUBLICATION_NOT_FOUND`.

All three routes require authenticated `ACTIVE` Trip OWNER. Mutations require the existing same-origin/CSRF guard and body-size/error envelope conventions. MEMBER/non-member access is denied without leaking publication content.

M6 does not implement `GET /api/v1/public-plans`, `GET /api/v1/public-plans/:id`, or clone.

## 5. Publication and lifecycle behavior

Publish flow:

1. require an active actor with OWNER access;
2. run the existing authoritative itinerary sync/fetch path;
3. validate/project the public snapshot and load only referenced Place rows;
4. recheck active OWNER permission inside the publication database transaction;
5. atomic upsert by unique `sourceTripId` writes metadata and snapshot together.

First publish creates `PUBLISHED` with `publishedAt = now`. Republish/reactivation preserves `id` and `createdAt`, replaces metadata/snapshot/author-name, sets `PUBLISHED`, and advances `publishedAt`/`updatedAt`. Concurrent first publishes converge to one row; a unique race is retried/read as republish rather than creating a second publication. Private edits never update PublicPlan automatically.

Unpublish changes only status and `updatedAt`; it retains source linkage, metadata, snapshot, and `publishedAt`.

Source Trip hard delete, inside the existing deletion transaction/cutover callback, first sets its publication to `UNPUBLISHED` and `sourceTripId = null`, then removes the private read model and Trip. Failure rolls back the database changes.

`softDeleteUser` and `banUser`, inside the existing account lifecycle transaction, set every authored publication to `UNPUBLISHED`. The existing permission cutover remains responsible for realtime revocation. No admin route is added.

## 6. Concurrency, transactions, and failures

- Provider fetch and PostgreSQL cannot share a transaction. A successful publish represents the validated authoritative snapshot fetched for that operation; later private edits require explicit republish.
- Metadata and snapshot are one PostgreSQL write. A failure leaves the prior publication unchanged.
- Authorization is checked before provider work and rechecked in the write transaction.
- Unique `sourceTripId` plus an upsert/race-safe retry guarantees one publication per live source Trip.
- Provider/sync failure returns the existing fail-closed error and performs no PublicPlan write.
- Invalid canonical/public projection returns `409 INVALID_PUBLICATION_SNAPSHOT` and performs no write.
- Lifecycle operations remain atomic with their database-side publication changes.

No distributed transaction, new coordination schema, repository layer, cache, queue, or worker is introduced.

## 7. UI scope

Trip Overview adds an OWNER-only publication management card using the approved tokens, Geist, Lucide, Card/Button/Input/Dialog primitives, responsive layout, focus-visible behavior, and light/dark theme.

States:

- loading management state;
- never published with prefilled Trip name/destination/description;
- published with status and publish timestamp plus republish/unpublish controls;
- unpublished with retained metadata plus republish control;
- pending/disabled mutation state;
- inline API error and retry-safe controls;
- accessible confirmation before unpublish.

MEMBER sees no publication control. The component calls only the three Trip-scoped management routes. No Discover navigation, public page, fake data, or Coming Soon surface is added.

## 8. Tests

Unit/component:

- strict request validation and projector determinism/allowlist;
- relative days, local times, place-key mapping, invalid/archived reference rejection;
- UI empty/published/unpublished/loading/error/disabled flows and accessible dialog/form behavior.

PostgreSQL integration:

- schema checks, FKs, unique nullable linkage, and lineage all-or-none constraint;
- ACTIVE OWNER first publish; MEMBER/non-owner denied;
- first publish/republish/reactivate stable ID and createdAt, updated content/timestamps;
- concurrent first publish yields one row;
- unpublish idempotency and OWNER hidden management read;
- private post-publish edit does not mutate snapshot;
- snapshot privacy assertions;
- provider/projector/database failure preserves prior state;
- Trip delete nulls source and hides atomically;
- DELETED/BANNED unpublish authored rows atomically.

E2E:

- OWNER publishes from Trip Overview, sees published state, unpublishes, and republishes;
- MEMBER does not see management controls;
- no Discover navigation or `/discover` exposure.

## 9. Dependency DAG and ownership

```text
M6-O1 plan/contract freeze
  -> M6-B1 schema + migration 006 (exclusive shared owner)
      -> M6-B2 projector + service + API + lifecycle + backend tests
      -> M6-F1 management component (parallel with B2; frozen HTTP contract only)
          M6-B2 + M6-F1 -> M6-F2 Trip Overview integration + E2E
              -> M6-V1 independent review and gates
                  -> M6-O2 remediation, final gates, docs/status
```

Schema/migration, shared PublicPlan DTOs, and auth/lifecycle files each have one Backend owner. Navigation remains unchanged. Parallel tasks have disjoint file allowlists and do not share database mutation during execution.

## 10. M6 exit gate

M6 passes only when:

- migration 006 succeeds fresh and from migration 005 on `tripshare_test`;
- publish/republish/unpublish, authorization, privacy projector, concurrency, lifecycle rollback, and UI/E2E tests pass;
- existing M0–M5 behavior and M4 provider boundary remain green;
- install, Prisma generation, format, lint, typecheck, unit, integration, build, E2E, diff check, and credential scan pass;
- approved UI remains responsive and theme-safe with no hydration error;
- Discover/public list/detail/clone remain absent;
- docs 12/13/15 and the handoff reflect observed M6 status without claiming M7/M8.

## 11. Completion evidence

**M6 EXIT GATE PASSED — 2026-10-05.**

- Migration `006_public_plan` passed fresh `001→006` and upgrade `005→006` verification in isolated schemas on `tripshare_test`; it was also applied non-destructively to the normal test schema. `tripshare_dev` was not reset or modified for M6.
- First publish (`201`), stable-ID republish/reactivation (`200`), management read, idempotent unpublish (`204`), concurrent publish, privacy projection, rollback behavior, and Trip/account lifecycle passed PostgreSQL tests.
- Behavioral database tests cover positive duration, PUBLISHED source linkage, nullable unique source semantics, lineage all-or-none, and every frozen Restrict FK.
- Trip Overview exposes management only to OWNER. Playwright verified publish → unpublish → republish, MEMBER-hidden controls, no Discover navigation, 390px no-overflow behavior, dark theme, and no hydration error.
- Final gates passed: frozen install, Prisma generation, format, lint, typecheck, 79 unit tests, 65 PostgreSQL integration tests, 15 Liveblocks provider tests, production build, 8 Playwright tests, credential scan, and `git diff --check`.
- At the M6 closeout, M7 Explore/public list/detail and M8 Clone had not started. M7 subsequently completed on 2026-10-07; M8 remains unstarted.
