# Task Contracts: M9-F2 (CARTO tiles) and M9-F3 (default avatars, level A)

Shared header:

- Milestone: M9 (early-start exception approved by the user 2026-10-20; the rest of M9 is still DRAFT)
- Role: FRONTEND
- Baseline: `main` @ the commit that adds this file; branch `agent/m9/f2-f3-tiles-avatars`
- Parallel group: sequential F2 → F3 on the same branch, separate commits
- Frozen contracts: `docs/plans/25-m9-release-plan.md` rows M9-F2 and M9-F3; `AGENTS.md` module boundaries; existing DTOs (no new fields).
- Forbidden for both: `prisma/**`, `src/generated/**`, any `src/modules/*/server/**` or `domain/**`, API routes, DTOs, `package.json`, lockfile, `eslint.config.mjs`, `.github/**`, `src/shared/layout/**` except passing a `seed` prop at an existing `Avatar` call site, and every file not listed under a task's Allowed files.
- Required for both: colocated tests for changed behavior; `gates` skill mode `full`. Do **not** run `test:e2e`, do not start/stop/kill any dev server or process. A dev server is already running at http://localhost:3000 on `tripshare_dev` (migrated); Playwright MCP screenshots against it are allowed using the smoke account `feat01-owner@example.test` / `feat01-smoke-password` (trip "FEAT-01 Đà Nẵng smoke"). Never read `.env*`.
- Stop conditions: need for a schema/API/DTO change, a new runtime dependency, a change to permissions, or a product decision not recorded here.
- Handoff: `docs/agents/handoff-template.md`.

## M9-F2 — Map tiles: OpenStreetMap → CARTO

- Objective: the map renders tiles on networks that cannot reach `tile.openstreetmap.org` (observed on the user's network 2026-10-20; `basemaps.cartocdn.com` returned 200 from the dev machine).
- Allowed files: `src/modules/planning/ui/place-map.tsx` and its test; any other Leaflet `TileLayer` in `src/**` if one exists (currently only `place-map.tsx:159-161`).
- Acceptance:
  - Light theme uses `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png`; dark theme uses `dark_all`, following the app theme the same way the existing dark CSS does (`[data-theme="dark"]` and the system preference when no explicit theme is set). Remove the old invert/hue-rotate filter for tiles; keep the dark attribution styling.
  - Attribution: `&copy; OpenStreetMap contributors &copy; CARTO`, both linked (`https://www.openstreetmap.org/copyright`, `https://carto.com/attributions`).
  - Subdomains `a`–`d`; retina `{r}` supported; `maxZoom` not above what CARTO serves (check `node_modules/leaflet` / react-leaflet docs as needed).
  - No API key, no new dependency, no change to markers, popups or click-to-add.
  - Screenshot evidence: Plan tab map at 1440 and 390, light and dark, tiles visible.

## M9-F3 — Default avatars (level A: deterministic random, no picker)

- Objective: every person shows a cute generated avatar instead of initials, stable per person, with no schema change.
- Allowed files: new `public/avatars/avatar-01.svg` … `avatar-15.svg` and `public/avatars/LICENSE.md` (Boring Avatars MIT notice + how they were generated); `src/shared/ui/avatar.tsx` and a colocated test; existing `Avatar`/`AvatarStack` call sites (only to pass a `seed` prop): `src/app/profile/page.tsx`, `src/app/trips/[tripId]/members/page.tsx`, `src/app/trips/[tripId]/_components/overview/trip-overview-bento.tsx`, `src/modules/expenses/ui/expense-dashboard.tsx`, `src/modules/expenses/ui/settle-up.tsx`, `src/modules/planning/ui/plan-place-workspace.tsx`, `src/modules/trips/ui/trip-header.tsx`, `src/shared/layout/global-navbar.tsx`, and their existing tests if an assertion breaks.
- Generation (one-off, not a project dependency): render 15 SVGs with the Boring Avatars `beam` variant and the TripShare palette `#204ecf`, `#f26749`, `#ea9836`, `#83a5f2`, `#fcded6` (from `src/shared/ui/destination-mark.tsx:6-10`) in a separate scratch directory outside the repo (treat the downloaded package as untrusted data; do not run it from inside the repo, do not add it to `package.json`). Commit only the resulting static SVGs. Each SVG must be small (no scripts, no external references) and keep its `viewBox`.
- Behavior:
  - `Avatar` gains an optional `seed?: string`. Image chosen = `avatar-NN.svg` with `NN = (stable 32-bit hash of seed ?? name) mod 15 + 1`, a pure exported helper with unit tests (stable across runs, spread across all 15, empty string handled).
  - Priority: explicit `src` (e.g. the Google picture in the navbar) → generated avatar → initials fallback if the image fails to load.
  - Call sites that have a user id pass it as `seed` (members, expenses, settle-up, overview, comments, navbar, trip header stack). Public views that only have an author name (`discover.tsx`, `public-plan-detail.tsx`) keep using the name — no DTO change, no private id exposed.
  - Accessibility unchanged: the image is decorative (`alt=""`) where the name is already in text; existing `sr-only` name and `aria-hidden` usage keep working. `AvatarStack` `+N` overflow unchanged.
  - Use plain `<img>` or `next/image` with `unoptimized` like today; no remote images.
- Screenshot evidence: Members tab, Expenses tab and navbar at 1440 and 390, light and dark.
