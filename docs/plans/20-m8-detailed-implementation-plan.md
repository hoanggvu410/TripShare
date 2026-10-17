# TripShare — M8 Detailed Implementation Plan

**Contract freeze:** M8-O1, 2026-10-09.
**Baseline:** `main` at `1e31354`.
**Entry gate:** M0–M7 complete; M7 exit gate passed.
**Scope:** Clone a persisted `PUBLISHED` PublicPlan snapshot into a new independent private Trip. M9 is not started.

## 1. Sources and decision audit

Canonical sources, in precedence order for M8:

- `docs/11-community-decisions.md`;
- `docs/02-erd-final.md`, `docs/03-api-routes.md`, `docs/04-auth-permissions.md`, `docs/05-services.md`, and `docs/09-testing-strategy.md`;
- `docs/plans/12-implementation-plan.md` and `docs/plans/15-m4-m8-implementation-plan.md`;
- `docs/13-ui-ux-spec.md`, `docs/ui/component-map.md`, and the approved repository UI foundation;
- migration `20261004000000_public_plan`, the current Prisma schema, and the M6/M7 PublicPlan implementation.

No unresolved M8 product or architecture decision exists. Migration 006 already contains the all-or-none Trip lineage fields, foreign keys, and constraints required by clone. M8 adds no schema change, dependency, provider, queue, worker, repository layer, or M9 hardening behavior.

## 2. Frozen API and validation contract

`POST /api/v1/public-plans/:publicPlanId/clone`

- requires an authenticated user whose current database status is `ACTIVE`;
- reads only a persisted `PublicPlan` whose current status is `PUBLISHED`;
- missing and `UNPUBLISHED` sources both return `404 PUBLIC_PLAN_NOT_FOUND`;
- request body is strict and contains only:

```ts
interface ClonePublicPlanRequest {
  startDate: string; // valid YYYY-MM-DD calendar date, required
  name?: string; // trimmed non-empty; defaults to PublicPlan.title
  currency?: string; // supported ISO 4217 code; normalized uppercase; defaults to VND
}
```

Destination is never accepted from the client; the clone uses `PublicPlan.destination`. Malformed JSON uses the canonical `400 INVALID_JSON` envelope; a valid JSON body that violates the request schema uses `400 VALIDATION_ERROR`. Authentication and disabled-account errors use the existing `AUTH_REQUIRED` and `ACCOUNT_DISABLED` contracts.

Success is `201 Created` with the allowlisted clone result:

```ts
interface CloneTripDto {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: "EDIT";
  currentUserRole: "OWNER";
  attribution: {
    publicPlanId: string;
    authorName: string;
    publicLinkAvailable: true;
  };
}
```

At clone commit time the source is locked and still `PUBLISHED`, so the create response link flag is `true`. Later Trip reads recompute `publicLinkAvailable` from the current source status.

## 3. Frozen transaction and concurrency contract

One PostgreSQL transaction performs all clone work:

1. read the candidate source PublicPlan only to discover its author identity; this read grants no authorization and does not establish clone eligibility;
2. lock/recheck the cloner and source-author User rows in deterministic ID order and require the cloner to remain `ACTIVE`;
3. lock/recheck the source PublicPlan row and require `PUBLISHED`;
4. validate its versioned snapshot;
5. calculate `endDate = startDate + durationDays - 1` using calendar-date arithmetic;
6. create a Trip with `planMode = EDIT`, destination from PublicPlan, and all three lineage fields;
7. create exactly one OWNER TripMember for the cloner;
8. create new Place rows and remap snapshot-local place keys;
9. create new itinerary day/item IDs, map relative days to clone dates, and preserve local `HH:mm`;
10. create a fresh YjsDocument whose remapped canonical state matches the relational itinerary read model.

The User-before-PublicPlan lock order matches account-disable ordering and prevents clone/author-disable deadlocks. The source PublicPlan lock serializes clone against unpublish and source Trip deletion; the cloner lock serializes clone against cloner disable. After every lock, authoritative state is rechecked. The operation either commits every Trip/member/place/itinerary/item/Yjs row or rolls back all of them. It never copies source IDs, source Yjs bytes/room identity, expenses, splits, source members, comments, or private ownership metadata.

Every cloned Trip/Place/Itinerary/ItineraryItem identity is new. Editing or deleting the clone never mutates the PublicPlan or source Trip. Later source unpublish, republish, Trip deletion, or author disable never mutates an existing clone or its author-name snapshot.

## 4. Trip attribution contract

`GET /api/v1/trips/:tripId` returns:

- `attribution: null` for directly created Trips;
- `{ publicPlanId, authorName, publicLinkAvailable }` for clones;
- `publicLinkAvailable = true` only while the current source PublicPlan is `PUBLISHED`;
- no `sourceAuthorId` or other private lineage field.

Trip list behavior and permissions remain unchanged. Attribution grants no source access.

## 5. UI contract

The existing public detail page gains the approved `Clone this Plan` primary action.

- Anonymous users are sent to `/login` with a safe callback to the current public detail.
- Authenticated users open an accessible Clone configuration dialog.
- The dialog contains editable Trip name, required start date, currency defaulting to `VND`, and read-only destination/duration confirmation.
- Submit has visible pending/disabled/error states and calls the frozen clone endpoint.
- Success redirects to the new private Trip overview.
- The Trip overview displays source author attribution; it links to the public plan only when `publicLinkAvailable` is true and otherwise renders the author name without a link.
- Responsive, keyboard, focus-visible, light/dark, and reduced-motion behavior reuse the approved design system. No fake clone count, social data, source membership, or M9 UI is added.

## 6. Dependency DAG

```text
M8-O1 Contract audit and freeze [ORCHESTRATOR, sequential]
  └─ M8-B1 Clone domain/service/API/attribution/tests [BACKEND, exclusive contract owner]
       └─ M8-B2 Safe public-detail auth callback [BACKEND, exclusive auth/security owner]
            └─ M8-F1 Clone dialog/detail/Trip attribution UI [FRONTEND]
            └─ M8-I1 Cross-layer clone E2E/compatibility [FRONTEND, sequential]
                 └─ M8-V1 Independent verification [VERIFIER]
                      └─ M8-B3 Clone/author-disable lock-order remediation [BACKEND]
                           └─ M8-V1-R Independent remediation review [VERIFIER]
                                └─ M8-O2 Full regression, docs/status, closeout [ORCHESTRATOR]
```

M8 remains sequential because the frontend consumes B1's shared DTO/API contract, integration exposes the completed feature, and verification must review the integrated diff. There is no safe schema or shared-contract parallel branch.

## 7. Ownership

- M8-B1 exclusively owns clone request/response DTOs, validation, service, route, Trip attribution mapping, and backend tests.
- M8-B2 exclusively owns the safe internal auth-callback allowlist and its unit test. It adds `/plans` only; external, protocol-relative, API, and unrelated paths remain rejected.
- M8-F1 owns Clone UI components, public-detail integration, Trip Overview attribution presentation, and component tests.
- M8-I1 owns M8 E2E and explicitly assigned compatibility-test changes only.
- M8-B3 owns only clone locking and its concurrency regression test after the independent verifier finding.
- M8-V1 independently reviews the integrated diff and may not silently edit production code.
- Except for the explicit M8-B2 allowlist amendment, no task may modify Prisma schema/migrations, package/config, authentication/security behavior, global navigation/theme/layout, M9 files, or unrelated milestones.

### M8-O1-A1 implementation amendment — 2026-10-09

F1 discovered that the existing safe redirect allowlist accepted `/trips`, `/profile`, and `/invites/accept` but not the now-real public detail route `/plans/:publicPlanId`. Without an allowlist change, anonymous Clone login cannot return to the source detail as required by the frozen UX. This is an implementation dependency, not a new product decision. M8-B2 adds the narrow `/plans` prefix with unit coverage before F1 resumes; all other redirect safety behavior remains frozen.

### M8-O1-A2 verification remediation — 2026-10-10

Independent verification found that locking the source PublicPlan before PostgreSQL acquired the source-author foreign-key lock inverted the account-disable order (`User` then authored `PublicPlan`) and could deadlock. This is a concurrency defect, not a new product decision. M8-B3 must discover the source author without trusting the unlocked source for eligibility, lock the cloner/source-author User rows in deterministic order, then lock and recheck the PublicPlan. It must add a real author-disable race test. The canonical malformed-JSON contract is also corrected to `INVALID_JSON`; schema-valid JSON errors remain `VALIDATION_ERROR`.

## 8. Verification and exit gate

Required evidence covers:

- anonymous `401`, disabled `403`, hidden/missing indistinguishable `404`;
- strict request validation, defaults, custom name/currency, date calculation, and `HH:mm` preservation;
- new IDs and correct snapshot-local place-key remapping;
- Yjs snapshot exactly matches the relational read model;
- cloner is the only initial member and is OWNER; Plan mode is EDIT;
- no expense/split/source member/comment/source Yjs/private ownership copy;
- rollback injection leaves no orphan clone graph;
- clone-vs-unpublish/account-disable behavior respects the locked source/actor checks;
- attribution link follows current source status while name snapshot stays fixed;
- source lifecycle and clone edits remain independent;
- anonymous login redirect, dialog validation/pending/error/success redirect, responsive/accessibility/theme behavior;
- no M9 behavior.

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

Run the repository credential-pattern scan and an M9/scope scan. M8 passes only when all applicable gates pass, docs reflect observed evidence, the worktree is clean, and M9 remains unstarted.

## 9. Completion evidence — 2026-10-10

**M8 EXIT GATE PASSED.** The Orchestrator integrated M8-B1, M8-B2, M8-F1 and M8-I1 in dependency order. M8-V1 found the clone/author-disable lock inversion; M8-B3 remediated it and M8-V1-R independently returned PASS with no remaining findings.

Observed final evidence:

- frozen install and Prisma Client generation: PASS;
- Prettier, ESLint and TypeScript: PASS;
- unit: 26 files, 101 tests PASS;
- PostgreSQL integration: 7 files, 79 tests PASS, including 9 clone tests and the real `banUser` race;
- Liveblocks provider: 2 files, 15 tests PASS on the final retry; the first attempt had one transient C07 socket-disconnect timeout and made no code change;
- production build: PASS on Next.js 16.3.6 in the Linux validation environment;
- Playwright: 9 tests PASS, including the full anonymous-to-authenticated Clone journey, independence, unpublish attribution, mobile navigation and dark theme;
- milestone-range and worktree `git diff --check`: PASS;
- credential-pattern, forbidden schema/migration/package and M9 production-scope scans: zero findings.

No Prisma schema, migration, package, dependency, M9 behavior or `tripshare_dev` reset/change was introduced. M9 remains unstarted.
