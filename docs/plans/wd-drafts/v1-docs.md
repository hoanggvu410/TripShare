# WD-V1 notes (in progress)
## Gates (observed)
- typecheck exit 0; lint exit 0; format:check exit 0; client boundary 0 leaks (59 entries); git diff --check main..wave-d/wd clean
- unit --maxWorkers=1: 104 files, 937/937 passed
- module exception count: collaboration/realtime-service.ts 1, trips/trip-service.ts 1 (planning/ui/place-map-loader.tsx 1 is planning's own, pre-existing)
- "WD-B1 replaces" in src: 0; @vercel/blob in src: only photo-storage.ts (+ its test mock); scripts/photo-orphans.mjs by design
- build: exit 0
## Code review notes (so far)
- dev-photos route 404 unless isLocalPhotoStorage(); resolvePhotoStorageDriver ignores local in production (logs photo_storage_local_ignored). OK.
- logs: logLine carries tripId/sizeBytes/contentType/durationMs/count only. OK.
- no browser storage in trips/ui/photos (rg: 0).
- Public DTOs: PhotoViewDto {url,width,height,caption}; SQL selects only those. OK. Minor: real Blob URLs embed trips/<tripId>/<photoId> in the pathname, so a public plan's photo URL reveals the source tripId (test uses fake URLs so does not cover).
- Upload route order matches plan; rate limits count before ownership is checked (frozen order) so a non-owner can burn own + global quota (Minor).
- sniff/metadata: JPEG marker walk, WebP chunk walk + VP8X flags correct; only EXIF/XMP APP1 are checked (APP13 IPTC, COM not) per contract.
## Integration (observed)
- `corepack pnpm test:integration --maxWorkers=1` (db=tripshare_test): exit 1. 19 files passed, 1 failed: src/test/integration/public-plan.integration.test.ts, 3 tests failed (247 total, 244 passed): the M7/M9-F5 anonymous-allowlist assertions (toEqual at ~l.876, ~l.928 Object.keys, ~l.1011) do not know the new B2 DTO fields coverPhoto (list) and coverPhoto+photos (detail). File not touched by the branch. Real DTO is intended; the test needs updating (test-only fix).
## E2E (observed)
- trip-photos-flow + publication-flow: publication-flow passed; trip-photos-flow FAILED at spec l.162 (thumbnail src one-shot expect after router.refresh: not yet the new first photo). Rerun alone #1: failed at setup (cold server, 'Email verified' 5s timeout = known flake). Rerun alone #2: passed (59 s). So 1 pass / 2 fail-but-explained; l.162 is a non-polling assertion racing the router.refresh (Minor, test flake).
- community-flow + trip-flow: 2 passed (2.5m, exit 0). NOTE: disk D: 98% full (1.2 GB free); Turbopack cache write error 'not enough space' seen in server log (.next is 2.9 GB).
- assistant-flow + auth-flow: 8 passed (1.8m)
- engagement-flow passed, expense-flow failed in pair (cold-start flake, cause not captured), rerun alone: passed (51 s)
- landing-flow + plan-draft: 4 passed (1.6m)
- plan-flow: 1 passed (2.3m). All 11 specs green at least once; trip-photos-flow 1 of 3 runs green, expense-flow 1 rerun.

## Orchestrator addendum (2026-11-05)

V1 recommended FAIL on one blocker: `public-plan.integration` (3 tests) did not know the new `coverPhoto`/`photos` fields; the Orchestrator had rerun only the new photo suites after B2. Fixed (test-only) together with minors 1, 2, 5 and 6 (private tripId in the Blob pathname, racy E2E sample, list semantics, empty PhotoStack). Minors 3 and 4 accepted (plan order; EXIF/XMP only, as the contract says). After the fixes, by the Orchestrator: full integration 20 files 247/247, unit 938/938, typecheck/lint/format/boundary clean, trip-photos-flow E2E passed in two separate runs. The verifier was not run a second time. Environment finding (minor 7): drive D: was 98% full (0.9 GB free) with about 20 GB of .next caches across worktrees.
