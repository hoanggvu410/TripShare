// WE-E1 (plan 34 §4.6): LocationIQ against Photon on 60 places that earlier AI-01 drafts verified
// (src/test/provider/fixtures/geocode-reference.json), plus the routed geocodeCandidates path the
// drafts use. Real calls (~120 LocationIQ requests of the free 5,000/day, ~120 Photon); by hand:
//   corepack pnpm exec vitest run --config vitest.ai-eval.config.mts \
//     src/test/provider/geocoder-eval.provider.test.ts
// Keys come from the local env file through the config; nothing secret is written or printed.
// Results: .tripshare/ai-eval/geocoder-<time>.json (git-ignored).
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { distanceBetweenKm } from "@/modules/planning/server/geocode-common";
import { locationIqCandidates } from "@/modules/planning/server/locationiq-client";
import {
  geocodeCandidates,
  type GeocodeCandidate,
  type GeocodeSource,
} from "@/modules/planning/server/place-search-service";

import REFERENCE from "./fixtures/geocode-reference.json";

const MATCH_KM = 3;
/** Same radius idea as the drafts: stops are kept within the destination's radius. */
const WITHIN_KM = 40;

type Mode = "photon" | "locationiq" | "routed";
const INTERVAL_MS: Record<Mode, number> = { photon: 550, locationiq: 600, routed: 600 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function withoutLocationIq<T>(call: () => Promise<T>): Promise<T> {
  const key = process.env.LOCATIONIQ_API_KEY;
  delete process.env.LOCATIONIQ_API_KEY;
  try {
    return await call();
  } finally {
    process.env.LOCATIONIQ_API_KEY = key;
  }
}

async function lookup(
  mode: Mode,
  query: string,
  bias: { latitude: number; longitude: number },
  sources: Record<GeocodeSource, number>,
): Promise<GeocodeCandidate[] | "NO_RESULT"> {
  if (mode === "locationiq") return locationIqCandidates(query, bias);
  if (mode === "photon") return withoutLocationIq(() => geocodeCandidates(query, bias));
  return geocodeCandidates(query, bias, {
    withinKm: WITHIN_KM,
    onSource: (source) => {
      sources[source] += 1;
    },
  });
}

async function evaluate(mode: Mode) {
  const latencies: number[] = [];
  const sources: Record<GeocodeSource, number> = { locationiq: 0, photon: 0, photon_fallback: 0 };
  let top1 = 0;
  let any = 0;
  let noResult = 0;
  let errors = 0;
  let rateLimited = 0;
  const misses: Array<{ destination: string; name: string; firstKm: number | null }> = [];

  for (const place of REFERENCE) {
    const started = Date.now();
    try {
      const answer = await lookup(
        mode,
        `${place.name}, ${place.destination}`,
        place.center,
        sources,
      );
      latencies.push(Date.now() - started);
      const results = answer === "NO_RESULT" ? [] : answer;
      if (results.length === 0) noResult += 1;
      const distances = results.map((result) => distanceBetweenKm(place, result));
      const first = distances[0] ?? Number.POSITIVE_INFINITY;
      if (first <= MATCH_KM) top1 += 1;
      if (distances.some((distance) => distance <= MATCH_KM)) any += 1;
      else {
        misses.push({
          destination: place.destination,
          name: place.name,
          firstKm: Number.isFinite(first) ? Math.round(first) : null,
        });
      }
    } catch (error) {
      errors += 1;
      if ((error as { status?: number }).status === 429) rateLimited += 1;
    }
    const wait = INTERVAL_MS[mode] - (Date.now() - started);
    if (wait > 0) await sleep(wait);
  }

  const n = REFERENCE.length;
  return {
    mode,
    places: n,
    top1Within3km: top1,
    anyWithin3km: any,
    noResult,
    errors,
    rateLimited,
    latencyMs: {
      p50: percentile(latencies, 50),
      p90: percentile(latencies, 90),
      max: percentile(latencies, 100),
    },
    ...(mode === "routed" ? { sources } : {}),
    misses,
  };
}

describe.skipIf(!process.env.LOCATIONIQ_API_KEY)("geocoder eval (WE-E1)", () => {
  it("compares Photon, LocationIQ and the routed path on the reference places", async () => {
    const report = [];
    for (const mode of ["photon", "locationiq", "routed"] as const) {
      const result = await evaluate(mode);
      report.push(result);
      const { misses, ...summary } = result;
      console.log(JSON.stringify({ event: "geocoder_eval", ...summary, missCount: misses.length }));
    }
    mkdirSync(".tripshare/ai-eval", { recursive: true });
    writeFileSync(
      `.tripshare/ai-eval/geocoder-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
      `${JSON.stringify(report, null, 2)}\n`,
    );
    expect(report).toHaveLength(3);
  });
});
