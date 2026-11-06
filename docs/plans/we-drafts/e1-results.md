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

Command: `corepack pnpm exec vitest run --config vitest.ai-eval.config.mts src/test/provider/plan-draft-eval.provider.test.ts` with `AI_PROVIDER=openrouter` from the worktree env file, `AI_EVAL_INTERVAL_MS=3000`. 2026-11-07, dev machine.

Fixes found on the way (commit `1ecabce`): `reasoning: {effort: "none"}` → 400 "Reasoning is mandatory" (E-D10 → `"low"`); `temperature` is not accepted by any gpt-6-luna endpoint, so with `require_parameters` OpenRouter skipped the model (404 "No endpoints found") and the fallback served every draft → temperature removed from the openrouter row.

| Run (13 cases)                                             | OK    | AI_UNAVAILABLE              | AI_DRAFT_FAILED | Median total (2–4 days, OK) | Median AI | Median geocode | 7-day Đà Nẵng |
| ---------------------------------------------------------- | ----- | --------------------------- | --------------- | --------------------------- | --------- | -------------- | ------------- |
| `openai/gpt-6-luna` (+ fallback), effort low               | 12/13 | 0                           | 1 (Hà Giang)    | **23.9 s**                  | 13.8 s    | 8.3 s          | 64.7 s        |
| `google/gemini-3.5-flash-lite` via OpenRouter, no fallback | 9/13  | 3 (**402**, credit ran out) | 1 (Hà Giang)    | **11.3 s** (9 cases)        | 4.0 s     | 7.1 s          | not reached   |

- gpt-6-luna: every draft served by gpt-6-luna; kept places 12/12, 8/8, 11/11, 8/9, 5/6, 6/8, 9/9, 16/16, 10/12, 10/11, 9/9, 34/35 (Hà Giang 5/12 → too few). Reasoning cannot be turned off, so the AI part is 3–4× slower than Gemini.
- Gemini via OpenRouter: no 503 in the 10 calls before the credit ran out; kept 12/12, 7/7, 12/12, 7/7, 5/5, 8/8, 10/10, 16/16, 10/10 (Hà Giang 3/8). The last three cases answered 402 within 0.3–0.7 s → mapped to 503 AI_UNAVAILABLE as designed.
- Geocode: LocationIQ answered most lookups; the Photon fallback (reachable again during this run) answered 1–7 per draft (15 of 36 in the 7-day draft), which is where most geocode time goes (Photon ~1–2 s each vs LocationIQ ~0.4 s, plus the 550 ms pacing).
- Criterion "≤ 12 s median": not met with gpt-6-luna (23.9 s); met with Gemini via OpenRouter (11.3 s, 9 cases). Decision for the user (no model change without the user).
- Not run yet (credit): forced-fallback run, assistant eval (15 questions).
