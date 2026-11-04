# Task Contracts: Wave D (O1, B1, B2, F1, F2, E1, V1, O2)

## Shared header (applies to every task below)

- Milestone: Wave D / PHOTO-01, plan `docs/plans/33-wave-d-trip-photos-plan.md` (must be FROZEN by the user before O1 starts). Parent: `main`.
- Branch/worktree: one branch `wave-d/wd` in `D:/tripshare-worktrees/wave-d` (create from `main`; `corepack pnpm install --frozen-lockfile`; the user copies **both** `.env.local` and `.env.test.local` in; check with `node scripts/check-test-db.mjs`). Tasks run **sequentially**: O1 → B1 → B2 → F1 → F2 → E1 → V1 → O2.
- Frozen contracts (read-only after O1; a needed change stops the task with a decision request): plan 33 §2 (D-D1…D-D15), §4.1 (Prisma model, `trips/domain/photos.ts` exports, rate limits, env names, error codes and texts), §4.2 (`PhotoStorage` interface), §4.3 (service signatures, route table and order), §4.4 (DTO fields `coverPhoto`, `photos`, `publishedPhotoIds`, `PhotoViewDto`).
- Forbidden for all (unless the block owns it): `package.json`, lockfile, `prisma/**`, `src/generated/**`, `eslint.config.mjs`, `.github/**`, `playwright.config.ts`, `vitest*.mts`, `next.config.js`, theme tokens, `src/shared/layout/**`, `src/auth.ts`, shared docs `docs/0x`, runbooks.
- Dependency: only `@vercel/blob` (O1 adds it, exact version). `@vercel/blob` is imported only in `src/shared/storage/photo-storage.ts`. No other new dependency (no `sharp`, no image library, no drag-and-drop library).
- Migration: only O1's `20261105000000_trip_photo`, applied to `tripshare_test` and `tripshare_dev`. Never to Neon (the user does that).
- No real Blob calls in any test or task; tests use the memory store, E2E uses the `local` driver. No browser storage in `trips/ui/photos`.
- Test database: one task at a time. `node scripts/check-test-db.mjs` before any integration/E2E run; port 3000 free before E2E. Vitest `--maxWorkers=1` or 2; one heavy job at a time; E2E one or two spec files per command (the dev machine blue-screens under heavy load). Write partial results to the handoff file as you go.
- Start by reading only: `docs/agents/STATUS.md`, `docs/agents/REPO-MAP.md` (after `node scripts/repo-map.mjs --check`), plan 33 TL;DR + §2 + §3 + your §4 subsection + your §6 test list, this block. Next.js 16: read the route-handler guide in `node_modules/next/dist/docs/01-app/` before writing a route.
- Gates before handoff: `gates` skill quick mode (typecheck, lint, format, unit, client boundary, module-exception count 1/1), plus the commands named in the block.
- Shared docs are written only by O2; other tasks put doc text + insertion point in `docs/plans/wd-drafts/<id>-docs.md` if needed.
- Stop conditions: any new dependency beyond `@vercel/blob`; change to a frozen contract, route, error code or permission; writing outside the allowlist; a product decision not in plan 33; Next.js 16 or Vercel Blob behaviour that differs from plan 33 §3.
- Handoff: `docs/agents/handoff-template.md`, ≤ 40 lines plus one table; long evidence in `docs/plans/wd-drafts/<id>-handoff.md`. Every "PASS" names the command and its observed result. Commits: `feat(wd-<id>): …`, explicit paths only, end with the attribution line from the session's system-reminder.

## WD-O1 — Frozen contracts (ORCHESTRATOR-owned; may be run by an agent acting for the Orchestrator)

- Dependencies: plan 33 FROZEN.
- Allowed files: `package.json` + `pnpm-lock.yaml` (`@vercel/blob`); `prisma/schema.prisma` + `prisma/migrations/20261105000000_trip_photo/migration.sql` (§4.1 model and CHECKs; generated client via `corepack pnpm db:generate`); new `src/modules/trips/domain/photos.ts` + `photos.test.ts`; `src/shared/http/rate-limit.ts` (3 entries); `src/shared/env/schema.ts` (+ its test) and `.env.example`; new `src/shared/storage/photo-storage.ts` (interface, `isPhotoStorageEnabled`, `getPhotoStorage`, `createMemoryPhotoStorage`, placeholder drivers with `// WD-B1 replaces this placeholder.`); `playwright.config.ts` (`PHOTO_STORAGE_DRIVER: "local"` in `webServer.env`); the shared error-code list if the repo has one.
- Acceptance: `prisma migrate deploy` on `tripshare_test` succeeds and `migrate status` is clean; §4.1 unit tests pass (`sniffImageType`, `hasImageMetadata` with crafted JPEG/WebP bytes including an EXIF APP1 segment and an `EXIF` RIFF chunk, `fitWithin`, the three schemas); all existing unit tests pass; typecheck/lint/format clean; client boundary 0 leaks.

## WD-B1 — Storage drivers, photo service and routes (BACKEND)

- Dependencies: WD-O1.
- Allowed files: `src/shared/storage/photo-storage.ts` (+ test; replace the placeholders); `src/shared/http/route.ts` (export `readLimitedBytes`) + test; new `src/modules/trips/server/trip-photo-service.ts`; `src/modules/trips/server.ts` (export line); `src/modules/trips/server/trip-service.ts` (`deleteTrip` only: collect keys, delete after the cutover); new routes `src/app/api/v1/trips/[tripId]/photos/route.ts`, `.../photos/[photoId]/route.ts`, `.../photos/order/route.ts`, `src/app/api/v1/dev-photos/[...key]/route.ts`; new `scripts/photo-orphans.mjs` + `.d.mts` + unit test; new `src/test/integration/trip-photo.integration.test.ts`.
- Required: §4.2, §4.3, §4.6 exactly (POST order: origin → user → storage present (503, not counted) → user limits → global limit → limited body → service; OWNER-only writes with 404/403 as `requireMembership`; DB row deleted before the file; delete failures only logged; logs carry no URL or caption).
- Acceptance: §6 "B1" tests pass; `rg "WD-B1 replaces" src` prints nothing; gates quick green; `test:integration` for the new file passes, then the full integration suite once.

## WD-B2 — Publish, public reads, DTOs (BACKEND)

- Dependencies: WD-B1.
- Allowed files: `src/modules/community/server/public-plan-service.ts` (+ tests), `src/modules/community/domain/dto.ts`, `src/modules/trips/server/trip-service.ts` (DTO projection only: `coverPhoto`), `src/modules/trips/domain/*` DTO types if needed, `src/shared/ui/trip-cover.tsx` (+ test, `photo` prop), new `src/test/integration/trip-photo-publication.integration.test.ts`, existing clone integration test (one assertion: 0 photos).
- Required: §4.4 exactly; one grouped query for Explore list cover photos; public DTOs never contain user ids, `storageKey` or `uploadedBy`; `clone-plan-service.ts` and `snapshot-trip.ts` unchanged (photos are not cloned).
- Acceptance: §6 "B2" tests pass; existing community and clone integration tests still pass; gates quick green.

## WD-F1 — PhotoStack and cover slots (FRONTEND)

- Dependencies: WD-B2.
- Allowed files: new `src/shared/ui/photo-stack.tsx` + test; `src/modules/community/ui/detail/public-plan-detail.tsx` (+ test); `src/modules/community/ui/explore/discover.tsx`; `src/modules/trips/ui/directory/trip-directory.tsx`; `src/app/trips/[tripId]/_components/overview/trip-overview-bento.tsx` (ticket thumbnail `photo` prop only); a CSS addition for the flip keyframes in `src/app/globals.css` **only if** Tailwind classes cannot express it (say so in the handoff).
- Required: §4.5 "F1" exactly (labels, keys, counter, flip and reduced-motion behaviour, single-photo and error states). Use existing tokens and `shadow-card`; no new shared primitives beyond `PhotoStack`.
- Acceptance: §6 "F1" tests pass; `community-flow`, `publication-flow`, `trip-flow` E2E still pass; screenshots of a public plan with 3 photos at 1440 and 390, light and dark, before and after one flip, attached to the handoff draft.

## WD-F2 — Photos panel, photos dialog, client resize, publish dialog (FRONTEND)

- Dependencies: WD-F1.
- Allowed files: new `src/app/trips/[tripId]/_components/overview/trip-photos-panel.tsx` + test; `trip-overview-bento.tsx` (mount the panel first in the `aside`) and the overview page that loads data (`src/app/trips/[tripId]/page.tsx` or its loader) to pass `initialPhotos`, `canManage`, `enabled`; new `src/modules/trips/ui/photos/{trip-photos-dialog.tsx,prepare-photo.ts,photos-api.ts}` + tests; `src/modules/community/ui/publication/publication-management.tsx` (+ test) and its caller if a prop is needed.
- Required: §4.5 "F2" exactly (panel states, dialog actions and texts, sequential uploads with per-photo state, error texts by code, privacy note, publish dialog lines). Use existing `Dialog`, `Button`, `toast`.
- Acceptance: §6 "F2" tests pass; `plan-flow`, `publication-flow`, `trip-flow` E2E still pass; screenshots of the panel (owner with photos, owner empty, member) and the dialog at 1440 and 390, light and dark.

## WD-E1 — End-to-end flow (FRONTEND or VERIFIER acting for the Orchestrator)

- Dependencies: WD-F2.
- Allowed files: new `src/test/e2e/trip-photos-flow.spec.ts` (fixtures: read WebP files from `public/covers/`; no new binary fixtures unless the handoff explains why).
- Required: §6 "E1" scenario exactly, including the guest flip with keyboard, the delete-after-publish check and the no-`Exif` check.
- Acceptance: the spec passes twice in a row (separate commands); `assistant-flow`, `community-flow` still pass.

## WD-V1 — Independent verification (VERIFIER, read-only for source)

- Dependencies: WD-E1.
- Scope: diff `main..wave-d/wd` against plan 33 §2, §4, §6 and this file.
- Required checks: plan 33 §6 "V1" list. Run heavy suites one at a time; if a session is cut off, the Orchestrator finishes the remaining specs and records it.
- Output: PASS/FAIL with findings by severity, each with file:line and the command that showed it; notes in `docs/plans/wd-drafts/v1-docs.md` (written as you go).

## WD-O2 — Docs and release (ORCHESTRATOR)

- Dependencies: WD-V1 PASS, and the user's two actions in plan 33 §7 (Blob store connected, Neon migration applied).
- Work: plan 33 §8 docs; results in plan 33; merge `wave-d/wd` into `main`; push (allowed by `.claude/settings.json`) only after telling the user it deploys; smoke per plan 33 §7; `plan-closeout`.
