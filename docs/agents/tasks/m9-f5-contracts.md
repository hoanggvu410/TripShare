# Task Contracts: M9-F5 trip cover photos (B1 backend, F1 frontend, A1 assets)

Shared header:

- Milestone: M9 (approved feature-freeze exception, user 2026-10-20)
- Source of truth: `docs/plans/26-m9-trip-covers-plan.md` (frozen 2026-10-20: C1–C9, §3 design, §3.1 key list)
- Baseline: `main` @ the commit that adds this file
- Branches: `agent/m9/f5-b1-cover-backend` (from baseline), then `agent/m9/f5-f1-cover-ui` (from `main` after B1 merges). Sequential: B1 → F1; A1 later when the user's photos arrive.
- Forbidden for all: `package.json`, lockfile, `eslint.config.mjs`, `.github/**`, migrations other than the new one, `.env*` (never read), M9 tasks outside F5, any file not listed under the task.
- Required for all: `gates` skill mode `full`. Backend also `node scripts/check-test-db.mjs` then `corepack pnpm test:integration` on `tripshare_test`. Do not run `test:e2e` and do not start/stop/kill dev servers or processes (the Orchestrator runs E2E at integration).
- Stop conditions: any change to a frozen decision, route, error code, permission or key list; a new dependency; writes outside the allowlist.
- Handoff: `docs/agents/handoff-template.md`.

## M9-F5-B1 — Cover data, endpoint, publish/clone

- Role: BACKEND, exclusive owner during F5 of `prisma/schema.prisma`, the new migration, `src/generated/prisma/**`, and the Trip/PublicPlan DTO additions.
- Allowed files:
  - `prisma/schema.prisma`, new `prisma/migrations/<timestamp>_trip_cover/migration.sql` (timestamp after `20261019000000`, repo convention)
  - new `src/shared/covers/catalog.ts` (+ `catalog.test.ts`): pure, no module imports; exports `COVER_GROUPS`, `COVERS` (`{ key, label, group, alt }` for exactly the 26 keys in plan 26 §3.1, English labels as listed, a short English `alt` each), `COVER_KEYS`, `isCoverKey(value)`, `coverImagePath(key, size: 800 | 1600)` → `/covers/<key>-<size>.webp`
  - `src/modules/trips/domain/**` (validation `updateTripCoverSchema = { coverKey: catalog key | null }`, DTO field), `src/modules/trips/server/trip-service.ts` (projection/DTO + `updateTripCover`), `src/modules/trips/server.ts`
  - new `src/app/api/v1/trips/[tripId]/cover/route.ts` (`PUT`, `assertSameOrigin`, `requireApiUser`, `parseJsonBody`)
  - `src/modules/community/domain/dto.ts`, `src/modules/community/server/public-plan-service.ts` (copy on publish/republish; expose in list SQL, detail and management DTO), `src/modules/community/server/clone-plan-service.ts` (copy to the new Trip)
  - `src/test/integration/{trip,public-plan,clone-plan}.integration.test.ts`
  - any existing unit test/fixture that breaks only because a DTO gained `coverKey` (fixture-only edits)
  - docs: `docs/02-erd-final.md`, `docs/03-api-routes.md`, `docs/05-services.md`, `docs/11-community-decisions.md`
- Frozen: plan 26 §3.2–3.3 exactly. `Trip.coverKey` and `PublicPlan.coverKey` are `VARCHAR(64) NULL`, no DB CHECK. `PUT /api/v1/trips/:tripId/cover` body `{ coverKey: string | null }` → `200` Trip DTO; OWNER only (MEMBER/non-member `403 FORBIDDEN`, missing trip `404 TRIP_NOT_FOUND`, disabled user `403 ACCOUNT_DISABLED`, bad key `400 VALIDATION_ERROR`), independent of `planMode`. Publish/republish copies the Trip's current `coverKey`; changing the Trip cover later does not change the PublicPlan until republish; clone copies `PublicPlan.coverKey`. Existing DTO fields unchanged; `coverKey: string | null` added to Trip DTO, `PublicPlanListItemDto` (and therefore detail) and the publication management DTO.
- Required tests: catalog unit (26 unique keys, all groups valid, path helper); validation unit; integration: owner set/clear, member/non-member/disabled 403, VIEW mode allowed for owner, unknown key 400, publish copies, republish updates, later trip change does not leak to public until republish, clone copies, Explore list and detail return `coverKey`, privacy tests still pass. Migration: `prisma format`/`validate`/`generate`, `migrate deploy` on `tripshare_test`, `migrate diff` no drift.

## M9-F5-F1 — Picker and display

- Role: FRONTEND
- Dependencies: B1 merged.
- Allowed files: `src/app/trips/[tripId]/_components/management/**` (+ tests), new `src/shared/ui/trip-cover.tsx` (+ test) for the shared cover image with marble fallback, `src/shared/ui/destination-mark.tsx` only if the fallback needs a prop, `src/modules/trips/ui/directory/**`, `src/modules/community/ui/explore/**`, `src/modules/community/ui/detail/**`, `src/modules/community/ui/publication/**` (republish hint) and their tests, page files under `src/app/**` only to pass `coverKey` through, `src/test/e2e/{publication-flow,community-flow}.spec.ts` (new steps), `docs/13-ui-ux-spec.md`, `docs/01-overview-final.md`.
- Frozen: plan 26 §3.4. Picker in "Manage & share" for OWNER only (MEMBER sees the cover without controls), radio-group grid by group with labels and "No cover", keyboard usable, pending/error states, saves via `PUT /cover` and updates without reload. My Trips thumbnail (800), Explore card with a large 16:9 cover on top like the reference (800), public detail banner (1600, `alt` from catalog). Unknown key, missing file or image error → marble `DestinationMark` in the same fixed frame (no layout shift). Decorative `alt=""` where the name is in text; `loading="lazy"` below the fold. Republish hint "Republish to update the public cover" when the Trip and PublicPlan covers differ. No likes/views/share UI.
- Note: until A1 lands, `public/covers/` has no files, so every cover falls back to marble; component tests must cover both the image path and the fallback.
- Required tests: component tests (owner/member, select, clear, error rollback, fallback on error, republish hint); E2E steps written for owner picks cover → publish → Explore card shows the cover `src` (or fallback when the file is missing); typecheck/lint/format on specs.

## M9-F5-A1 — Photo assets (after the user provides photos)

- Role: FRONTEND
- Input: user photos in `D:\tripshare-covers-raw\`, file names = catalog keys (any image extension).
- Allowed files: `public/covers/<key>-800.webp`, `public/covers/<key>-1600.webp`, `src/shared/covers/catalog.test.ts` (assert files exist for provided keys and sizes ≤ 120 KB / ≤ 250 KB).
- Process: one-off script outside the repo using the already-installed `sharp` (no `package.json` change): center-crop 16:9, resize 800×450 and 1600×900, WebP quality ~75, strip metadata. Report keys without a photo; never invent images. No credits file (plan 26 C8).

## M9-F5-A1 amendment (user decision 2026-10-20, plan 26 C10)

The user supplied 12 photos in `D:\tripshare-covers-raw\` with their own names. The catalog is replaced by exactly these 12 keys (file → key, label, group); the 26-key list in plan 26 §3.1 is void.

| Source file | key | label | group |
|---|---|---|---|
| `coastal-beach.jpg` | `coastal-beach` | Coastal beach | `sea` |
| `simon-spring-3ZSpxUASAQ4-unsplash.jpg` | `tropical-beach` | Tropical beach | `sea` |
| `coral-sea.jpg` | `coral-sea` | Coral reef | `sea` |
| `mountain-sea.jpg` | `mountain-lake` | Mountain lake | `nature` |
| `fuji-mountain.jpg` | `fuji-mountain` | Mount Fuji | `nature` |
| `sunset-valley.jpg` | `sunset-valley` | Sunset valley | `nature` |
| `effel-tower.jpg` | `eiffel-tower` | Eiffel Tower | `landmarks` |
| `opera-sydney.jpg` | `opera-sydney` | Sydney Opera House | `landmarks` |
| `great-wall.jpg` | `great-wall` | Great Wall | `landmarks` |
| `santorini.jpg` | `santorini` | Santorini | `landmarks` |
| `hoian-lantern.jpg` | `hoian-lantern` | Hội An lanterns | `culture` |
| `mountain-temple.jpg` | `mountain-temple` | Mountain temple | `culture` |

Groups (order): `sea` Beaches & sea, `nature` Mountains & nature, `landmarks` Landmarks, `culture` Culture. Write an accurate short English `alt` per photo after looking at it.

Allowed files for this amendment (owner: FRONTEND, exclusive for the catalog during A1): `public/covers/<key>-{800,1600}.webp`; `src/shared/covers/catalog.ts` + `catalog.test.ts` (catalog content and file/size assertions for all 12 keys); every unit, integration and E2E test that references a removed key (replace with a key from the new list; assertions otherwise unchanged); `docs/03-api-routes.md`, `docs/13-ui-ux-spec.md` and plan 26 §3.1 only where they list example or catalog keys. Processing per the A1 section (sharp outside the repo, 16:9 center crop, 800×450 and 1600×900 WebP ~q75, metadata stripped, ≤ 120 KB / ≤ 250 KB — lower quality per image if needed). Required: gates full + `node scripts/check-test-db.mjs` + `corepack pnpm test:integration`.
