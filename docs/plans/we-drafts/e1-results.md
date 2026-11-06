# WE-E1 results (plan 34 §4.6)

## Run 1 — geocoders, 2026-11-07, from the dev machine (Vietnam)

Command: `corepack pnpm exec vitest run --config vitest.ai-eval.config.mts src/test/provider/geocoder-eval.provider.test.ts` (1 passed). 60 reference places over 12 destinations (`src/test/provider/fixtures/geocode-reference.json`, built from places Photon verified in AI-01 eval drafts, so the set favours Photon). Query `"<name>, <destination>"`, biased to the destination centre. Match = within 3 km of the reference.

| Mode                                        | Top 1 ≤ 3 km | Any ≤ 3 km | No result | Errors | 429 | p50 ms | p90 ms | max ms |
| ------------------------------------------- | ------------ | ---------- | --------- | ------ | --- | ------ | ------ | ------ |
| Photon only                                 | 10           | 13         | 0         | **44** | 0   | 289    | 459    | 845    |
| LocationIQ only (eu1)                       | 37           | 37         | 11        | 0      | 0   | 364    | 677    | 1,723  |
| Routed `geocodeCandidates` (withinKm 40 km) | 34           | 34         | 11        | 3      | 0   | 309    | 5,307  | 5,362  |

- **Photon was unreachable from this network during the run**: DNS resolves `photon.komoot.io` (116.202.51.114) but TCP connections time out (`curl` code 000 after 8–15 s, 5/5 probes; `eu1.locationiq.com` answered 401 in 0.36 s at the same time). So the Photon column and the fallback cannot be judged from this run; the routed p90 of 5.3 s is Photon's 5 s timeout on the fallback after a LocationIQ no-result.
- Routed sources: 57 lookups answered by LocationIQ, 0 by the Photon fallback (Photon down), 3 errors (both failed).
- LocationIQ misses are mostly Vietnamese small POIs and restaurants (Bún Bò Huế O Cương, Lò hủ tiếu Chín Của, Cổng trời Quản Bạ, Ga cáp treo Fansipan Legend) and a few far first results (Nhà thờ đá Sa Pa, Quảng trường Sa Pa ~8,900 km: a same-name place abroad; the routed path's withinKm sends these to Photon).
- Observation for the design: while Photon is down, each LocationIQ no-result or outside-radius stop waits Photon's 5 s timeout before giving up. 11/60 (18 %) no-results → an 8-stop draft adds ~7 s in that case. Still far below today's 28 s of Photon lookups.

## Run 2 — plan drafts through OpenRouter (pending the user's go and OpenRouter key)
