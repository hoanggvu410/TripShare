# TripShare — M7 Detailed Implementation Plan

**Contract freeze:** M7-O1, 2026-10-06.  
**Baseline:** `main` at `f1bc287`.  
**Entry gate:** M0–M6 complete; M6 exit gate passed.  
**Scope:** Explore and public read of persisted `PUBLISHED` PublicPlan snapshots. M8 Clone is not started.

## 1. Sources and decision audit

Canonical sources, in precedence order for M7:

- `docs/11-community-decisions.md`;
- `docs/02-erd-final.md`, `docs/03-api-routes.md`, `docs/04-auth-permissions.md`, `docs/05-services.md`, and `docs/09-testing-strategy.md`;
- `docs/plans/12-implementation-plan.md` and `docs/plans/15-m4-m8-implementation-plan.md`;
- `docs/13-ui-ux-spec.md`, `docs/ui/component-map.md`, and the approved repository UI foundation;
- current Prisma schema and M6 PublicPlan implementation.

No unresolved M7 product or architecture decision exists. The older UI wording that said Discover may be exposed when M6 starts conflicted with the later locked boundary: Discover activates only with real list/detail in M7. M7 closeout corrects that stale wording. The Public Plan detail design names Clone as its primary CTA, but clone behavior is explicitly M8; M7 must not expose an inert or fake Clone action.

## 2. Scope

M7 implements:

- anonymous public list of `PUBLISHED` PublicPlans;
- anonymous public detail from the persisted snapshot;
- PostgreSQL full-text search over title, destination, and description;
- exact case-insensitive destination and exact positive duration filters;
- deterministic latest keyset pagination;
- real `/discover` and `/plans/[publicPlanId]` pages;
- Discover navigation on desktop and mobile;
- loading, empty, invalid-query, not-found, responsive, light/dark, and keyboard-accessible states.

M7 does not implement:

- clone API, form, CTA, redirect, or lineage writes;
- any migration or Prisma schema change;
- public reads from private Trip, Yjs, Liveblocks, members, expenses, or comments;
- cover/media, likes, public comments, tags, featured/popular ranking, social graph, AI/vector search, Redis, queue, worker, or admin behavior.

## 3. Frozen public contracts

### 3.1 DTOs

List item:

```ts
interface PublicPlanListItemDto {
  id: string;
  title: string;
  description: string | null;
  destination: string;
  durationDays: number;
  author: { name: string };
  publishedAt: string;
}
```

List response:

```ts
interface PublicPlanListDto {
  items: PublicPlanListItemDto[];
  nextCursor: string | null;
}
```

Detail is the list metadata plus `snapshot: PublicPlanSnapshotV1`. It contains no `status`, private/source IDs, `createdAt`, `updatedAt`, or management metadata.

### 3.2 List request

`GET /api/v1/public-plans`

- `q?`: trimmed PostgreSQL `plainto_tsquery('simple', q)` token search;
- `destination?`: trimmed case-insensitive exact match;
- `durationDays?`: positive integer exact match;
- `cursor?`: opaque versioned base64url cursor containing only `(publishedAt, id)`;
- `limit?`: integer 1–50, default 20;
- fixed order `(publishedAt DESC, id DESC)`.

Malformed cursor returns `400 INVALID_CURSOR`. Invalid numeric/query input returns the existing `400 VALIDATION_ERROR` envelope. The service fetches `limit + 1`, returns at most `limit`, and derives `nextCursor` from the last returned item only when another item exists. Changing search/filter starts from no cursor; the UI does not reuse a cursor across another query.

### 3.3 Detail request

`GET /api/v1/public-plans/:publicPlanId`

- public, no session or Trip membership required;
- reads only the `PublicPlan` row and validates the stored versioned snapshot;
- missing and `UNPUBLISHED` both return `404 PUBLIC_PLAN_NOT_FOUND`;
- never queries or joins the source Trip, membership, expense, comment, YjsDocument, or Liveblocks room.

### 3.4 Error and caching behavior

Routes use the existing error envelope. Public GET route handlers remain request-time/non-forced-cache reads so unpublish and republish visibility is current without introducing a cache invalidation contract.

## 4. Backend design

Extend the M6 PublicPlan domain/service with a deny-by-default public select and explicit mapping functions. List uses parameterized PostgreSQL SQL so the existing expression GIN index and keyset predicate are used. Detail uses a PublicPlan-only query with `status = PUBLISHED` and validates `snapshot` through `publicPlanSnapshotV1Schema`.

The cursor codec is strict and versioned. It rejects invalid base64url, invalid JSON, extra/missing fields, invalid ISO timestamps, and empty IDs. No new dependency is needed.

No migration is created. Migration `006_public_plan` already owns the search/filter/keyset indexes required by M7.

## 5. UI design

### `/discover`

- Server Component reads URL search params and calls the public service directly.
- Reuse `GlobalNavbar`, `PageContainer`, approved semantic tokens, existing Discover editorial components, Geist, Lucide, and current design primitives.
- Replace mock DTOs/data with frozen public DTOs and real PostgreSQL results.
- Search and filters submit canonical query parameters. Destination is a text value and duration a positive numeric value; no incomplete facet/count data is fabricated.
- Results use real metadata only. Pagination exposes a real “Load more” link preserving current filters and using `nextCursor`.
- Empty and invalid-query states are accessible and contain a safe reset action.

### `/plans/[publicPlanId]`

- Server Component reads `params` asynchronously per Next.js 16 conventions and calls the public detail service.
- Missing/hidden plans render the same `notFound()` result.
- Editorial metadata, relative-day itinerary, place cards, and a read-only OpenStreetMap view come only from the persisted public snapshot.
- No clone action appears before M8. No private workspace controls or realtime state appear.

### Navigation

`Discover` becomes a default GlobalNavbar item for desktop and mobile with prefix-active matching. Existing authenticated pages inherit it. Public Explore/detail pages render the same navbar without pretending the anonymous reader is signed in.

## 6. Dependency DAG

```text
M7-O1 Contract audit and freeze [ORCHESTRATOR, sequential]
  └─ M7-B1 Public read contracts/service/routes/tests [BACKEND, exclusive contract owner]
       ├─ M7-F1 Discover list/navigation [FRONTEND]
       └─ M7-F2 Public detail/read-only map [FRONTEND]

M7-F1 + M7-F2
  └─ M7-I1 Integration/E2E and compatibility cleanup [FRONTEND, sequential]
       └─ M7-V1 Independent verification [VERIFIER]
            └─ M7-O2 Full regression, docs/status, closeout [ORCHESTRATOR]
```

F1 and F2 may run in parallel only after B1 is merged because they import its frozen DTOs and service behavior. Their write sets are disjoint. Navigation exposure, integrated E2E, final docs, and milestone declaration remain sequential.

## 7. Ownership

- M7-B1 exclusively owns shared PublicPlan DTO/validation/cursor/API contracts and backend tests for its task lifetime.
- M7-F1 owns Discover components/page and GlobalNavbar changes.
- M7-F2 owns new public-detail components/page and read-only public map.
- M7-I1 owns M7 E2E plus explicitly assigned compatibility-test updates after both UI branches merge.
- No M7 task may modify Prisma schema, migrations, auth/security behavior, package/config, M8 clone code, or unrelated milestone files.

## 8. Verification and exit gate

Targeted evidence must cover:

- anonymous list/detail without private membership;
- only `PUBLISHED` rows visible;
- list has no snapshot; detail is allowlisted;
- missing/hidden indistinguishable as `404 PUBLIC_PLAN_NOT_FOUND`;
- FTS and combined destination/duration filters;
- default/max/invalid limit and positive duration validation;
- malformed cursor as `INVALID_CURSOR`;
- deterministic same-timestamp ordering and no duplicate across pages;
- republish changing latest position;
- no source Trip/Yjs/Liveblocks/private joins in public read path;
- desktop/mobile navigation, list/detail, empty/filter/pagination, light/dark, no overflow, no hydration errors;
- no M8 route/action/behavior.

Final commands:

```text
corepack pnpm install --frozen-lockfile
corepack pnpm exec prisma generate
corepack pnpm format:check
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test:unit
corepack pnpm test:integration
corepack pnpm test:provider:liveblocks
corepack pnpm build
corepack pnpm test:e2e
git diff --check
```

Run the repository credential-pattern scan and a scope scan for clone/M8 exposure. M7 passes only when all gates pass, docs reflect observed evidence, the worktree is clean, and M8 remains unstarted.

## 9. Completion evidence

**Completed 2026-10-07. M7 EXIT GATE PASSED.**

- Public API integration coverage passed for visibility, privacy allowlists, search/filter combinations, cursor validation, deterministic pagination, republish ordering, and hidden/missing equivalence.
- Discover and public detail use real persisted public data with responsive loading, empty, invalid, error, not-found, light/dark, keyboard and reduced-motion behavior.
- Independent verification found no remaining Blocker, Major, or Minor issue after reduced-motion remediation.
- Final gates passed: 92 unit tests, 70 PostgreSQL integration tests, 15 Liveblocks provider tests, 9 Playwright E2E tests, production build, frozen install, Prisma generate, format, lint, typecheck, diff, credential-pattern and M8 scope scans.
- No Prisma schema or migration change was made. M8 route, action, clone CTA, lineage writes and behavior remain unimplemented.
