# Task Contracts: M9-F2 rev. 2 (CARTO tiles with key) and M9-F4 (trip covers, Boring marble)

Shared header: same as `docs/agents/tasks/m9-f2-f3-contracts.md` (FRONTEND, no `test:e2e` while the user's dev server runs, no process control, no `.env*` reads, gates full, screenshots via the running dev server). Branch: `agent/m9/f2-f3-tiles-avatars`; bring in the parked WIP with `git cherry-pick c1d836d` first. User decisions 2026-10-20: F2 option (a) CARTO key; F4 Boring `marble`; both are approved feature-freeze exceptions.

## M9-F2 rev. 2 — CARTO raster tiles with a public key

Facts from CARTO (read 2026-10-20, https://carto.com/basemaps/apikey, https://carto.com/basemaps, https://carto.com/legal/basemap-terms/):

- Raster template: `https://basemaps.cartocdn.com/rastertiles/<style>/{z}/{x}/{y}{r}.png?key=<KEY>`; documented style `voyager`; `light_all` / `dark_all` are listed raster variants (exact path segment not stated — verify with a real key, otherwise use `voyager` for light and the documented dark variant). 256 px, `@2x` retina, zoom 0–20.
- Attribution must credit OpenStreetMap and CARTO, prominent (terms 13.a/b), linking https://www.openstreetmap.org/copyright and https://carto.com/attribution/.
- Tiles must be served directly to the browser: no server-side proxying or caching (terms 9.c). The key is visible in tile URLs; protection is a website/referrer restriction set in the CARTO dashboard.

Allowed files (amendment to the earlier F2 scope): `src/modules/planning/ui/place-map.tsx` + test; new `src/shared/ui/map-tiles.ts` (+ test) holding the tile URL/attribution/options helper; `src/shared/env/public.ts` (+ test) — exclusive env owner for this task; `.env.example`; `src/modules/community/ui/detail/public-plan-map.tsx` (+ test) and a new client map file next to it if needed; `src/test/e2e/plan-flow.spec.ts`, `src/test/e2e/community-flow.spec.ts` (tile route patterns only); `docs/10-deployment.md` (env var + CARTO terms note).

Acceptance:

- Public env var `NEXT_PUBLIC_CARTO_BASEMAPS_KEY`, read explicitly through `src/shared/env/public.ts` (never spread `process.env`). When set: CARTO tiles (light/dark follow the app theme as in the WIP). When empty: fall back to the current OSM tile URL so local dev/test keep working without a key.
- Public plan detail no longer embeds the OSM `export/embed.html` iframe; it shows a read-only Leaflet map with the plan's places using the same tile helper (markers, fit bounds, no click-to-add, keyboard accessible, existing "open in OpenStreetMap" link may stay). `community` may import planning UI only if the module ranking allows it; otherwise duplicate nothing and use the shared helper.
- E2E tile-abort patterns cover both `tile.openstreetmap.org` and `basemaps.cartocdn.com`.
- `.env.example` documents the variable (empty), and `docs/10-deployment.md` notes: free key by e-mail, fair-use limits and commercial-use definition per the terms (link, no numbers copied as guarantees), restrict the key to the production domain and `localhost`, no proxying.
- Screenshots: Plan map and public plan map, 1440 and 390, light and dark. Without a key they show OSM fallback (or a blank map on this network); note which. With a key (only if the user has added one to `.env.local` and restarted) they must show real CARTO tiles, no watermark.

## M9-F4 — Trip covers (Boring `marble`, deterministic)

Allowed files: new `public/trip-covers/cover-01.svg` … `cover-15.svg` + `public/trip-covers/LICENSE.md`; `src/shared/ui/destination-mark.tsx` + its test; call sites `src/modules/trips/ui/directory/trip-directory.tsx`, `src/modules/community/ui/explore/discover.tsx` and their tests if an assertion breaks.

Acceptance:

- Generate 15 SVGs with Boring Avatars `marble` and the TripShare palette, the same safe offline way as F3 (scratch dir outside the repo, untrusted package, only static SVGs committed, no script/href/data URI, keep `viewBox`). Square artwork, rendered with `object-cover` so it fills both the small Explore mark and the large My Trips thumbnail.
- `DestinationMark` shows `cover-NN.svg` chosen by a stable hash of the normalized destination (same destination → same cover everywhere; reuse the F3 hash helper if it lives somewhere importable, otherwise move it to a shared pure helper). **No initials are shown** (user request); fall back to the current color block only if the image fails to load.
- Decorative: `aria-hidden`, empty `alt`; the destination name stays in text. No layout shift (fixed size as today).
- Screenshots: My Trips and Explore, 1440 and 390, light and dark.
