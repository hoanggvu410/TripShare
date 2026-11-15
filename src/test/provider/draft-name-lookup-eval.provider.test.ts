// WF-O1 (plan 35 §6): does a stop's local name find it on LocationIQ when the English
// `searchQuery` does not, and what does /v1/autocomplete answer on the free plan? Real calls
// (about 40 of the free 5,000/day); run by hand only:
//   corepack pnpm exec vitest run --config vitest.ai-eval.config.mts \
//     src/test/provider/draft-name-lookup-eval.provider.test.ts
// The key comes from the local env file through the config; it is never written or printed.
// Results go to the file named by WF_O1_OUT (default: wf-o1-results.json in the OS temp folder).
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PLAN_DRAFT_EXAMPLE_RESPONSE } from "@/modules/community/server/plan-draft-prompt";
import { getLocationIqEnvironment } from "@/shared/env/server";

interface Point {
  latitude: number;
  longitude: number;
}
interface Pair {
  destination: string;
  centre: Point;
  name: string;
  searchQuery: string;
}

const DA_LAT = { latitude: 11.9404, longitude: 108.4583 };
const HOI_AN = { latitude: 15.8801, longitude: 108.338 };
const HUE = { latitude: 16.4637, longitude: 107.5909 };
const HA_NOI = { latitude: 21.0285, longitude: 105.8542 };
const TOKYO = { latitude: 35.6812, longitude: 139.7671 };
const WITHIN_KM = 40;
const VIEWBOX_DEGREES = 0.6;

// Translated queries of the kind the model writes (prompt rule 6), beside the prompt's own example.
const EXTRA: Pair[] = [
  ["Hội An", HOI_AN, "Chùa Cầu", "Japanese Covered Bridge, Hoi An"],
  ["Hội An", HOI_AN, "Nhà cổ Tấn Ký", "Tan Ky Old House, Hoi An"],
  ["Hội An", HOI_AN, "Làng gốm Thanh Hà", "Thanh Ha Pottery Village, Hoi An"],
  ["Huế", HUE, "Đại Nội Huế", "Imperial City, Hue"],
  ["Huế", HUE, "Chùa Thiên Mụ", "Thien Mu Pagoda, Hue"],
  ["Huế", HUE, "Lăng Khải Định", "Tomb of Khai Dinh, Hue"],
  ["Hà Nội", HA_NOI, "Văn Miếu – Quốc Tử Giám", "Temple of Literature, Hanoi"],
  ["Hà Nội", HA_NOI, "Hồ Hoàn Kiếm", "Hoan Kiem Lake, Hanoi"],
  ["Hà Nội", HA_NOI, "Nhà tù Hỏa Lò", "Hoa Lo Prison, Hanoi"],
  ["Tokyo", TOKYO, "浅草寺", "Senso-ji, Tokyo"],
  ["Tokyo", TOKYO, "明治神宮", "Meiji Shrine, Tokyo"],
  ["Tokyo", TOKYO, "築地場外市場", "Tsukiji Outer Market, Tokyo"],
].map(([destination, centre, name, searchQuery]) => ({
  destination: destination as string,
  centre: centre as Point,
  name: name as string,
  searchQuery: searchQuery as string,
}));

function distanceKm(a: Point, b: Point): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 700)); // free plan: 2/second

interface Lookup {
  status: number;
  results: number;
  /** Distance of the nearest result to the destination centre, in km. */
  nearestKm: number | null;
  found: boolean;
  first: string | null;
}

async function search(query: string, centre: Point): Promise<Lookup> {
  const { LOCATIONIQ_API_KEY, LOCATIONIQ_BASE_URL } = getLocationIqEnvironment();
  const d = VIEWBOX_DEGREES;
  const params = new URLSearchParams({
    key: LOCATIONIQ_API_KEY ?? "",
    q: query,
    format: "json",
    limit: "5",
    addressdetails: "1",
    normalizeaddress: "1",
    namedetails: "1",
    dedupe: "1",
    viewbox: [
      centre.longitude - d,
      centre.latitude + d,
      centre.longitude + d,
      centre.latitude - d,
    ].join(","),
    bounded: "0",
  });
  const response = await fetch(`${LOCATIONIQ_BASE_URL}/v1/search?${params}`, {
    signal: AbortSignal.timeout(10_000),
  });
  const body: unknown = await response.json().catch(() => null);
  await pause();
  const rows = Array.isArray(body) ? (body as Array<Record<string, unknown>>) : [];
  const distances = rows.map((row) =>
    distanceKm(centre, { latitude: Number(row.lat), longitude: Number(row.lon) }),
  );
  const nearestKm = distances.length > 0 ? Math.round(Math.min(...distances) * 10) / 10 : null;
  return {
    status: response.status,
    results: rows.length,
    nearestKm,
    found: nearestKm !== null && nearestKm <= WITHIN_KM,
    first: typeof rows[0]?.display_name === "string" ? rows[0].display_name.slice(0, 80) : null,
  };
}

async function autocomplete(baseUrl: string, extra: Record<string, string>) {
  const { LOCATIONIQ_API_KEY } = getLocationIqEnvironment();
  const params = new URLSearchParams({ key: LOCATIONIQ_API_KEY ?? "", limit: "10", ...extra });
  try {
    const response = await fetch(`${baseUrl}/v1/autocomplete?${params}`, {
      signal: AbortSignal.timeout(10_000),
    });
    const body: unknown = await response.json().catch(() => null);
    await pause();
    const rows = Array.isArray(body) ? (body as Array<Record<string, unknown>>) : null;
    return {
      status: response.status,
      isArray: rows !== null,
      count: rows?.length ?? null,
      // Without `licence`; the first rows show which fields exist.
      sample: (rows ?? [body]).slice(0, 6).map((row) => {
        if (!row || typeof row !== "object") return row;
        return Object.fromEntries(Object.entries(row).filter(([key]) => key !== "licence"));
      }),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.name : "unknown" };
  }
}

describe.skipIf(!process.env.LOCATIONIQ_API_KEY)("draft stop lookups by local name (WF-O1)", () => {
  it("compares searchQuery with the local name, and probes autocomplete", async () => {
    const example: Pair[] = PLAN_DRAFT_EXAMPLE_RESPONSE.days.flatMap((day) =>
      day.items.map((item) => ({
        destination: "Đà Lạt",
        centre: DA_LAT,
        name: item.name,
        searchQuery: item.searchQuery,
      })),
    );
    const rows = [];
    // WF_O1_PROBES_ONLY=1 skips the 40 comparison requests and reruns only the autocomplete probes.
    for (const pair of process.env.WF_O1_PROBES_ONLY ? [] : [...example, ...EXTRA]) {
      const byQuery = await search(pair.searchQuery, pair.centre);
      const byName = await search(`${pair.name}, ${pair.destination}`, pair.centre);
      rows.push({ name: pair.name, searchQuery: pair.searchQuery, byQuery, byName });
    }
    const summary = {
      pairs: rows.length,
      foundByQuery: rows.filter((row) => row.byQuery.found).length,
      foundByName: rows.filter((row) => row.byName.found).length,
      foundByEither: rows.filter((row) => row.byQuery.found || row.byName.found).length,
      rescuedByName: rows.filter((row) => !row.byQuery.found && row.byName.found).length,
    };

    const { LOCATIONIQ_BASE_URL } = getLocationIqEnvironment();
    const cityTags = "place:city,place:town,place:state,place:province,place:country";
    const autocompleteProbes = {
      anycastPlain: await autocomplete("https://api.locationiq.com", { q: "Da Lat" }),
      regionalPlain: await autocomplete(LOCATIONIQ_BASE_URL, { q: "Da Lat" }),
      prefixTagged: await autocomplete("https://api.locationiq.com", { q: "Toky", tag: cityTags }),
      prefixVietnamese: await autocomplete("https://api.locationiq.com", {
        q: "Ha No",
        tag: cityTags,
      }),
      english: await autocomplete("https://api.locationiq.com", {
        q: "Toky",
        tag: cityTags,
        "accept-language": "en",
        dedupe: "1",
      }),
      englishVietnam: await autocomplete("https://api.locationiq.com", {
        q: "Ha Noi",
        tag: cityTags,
        "accept-language": "en",
        dedupe: "1",
      }),
      noMatch: await autocomplete("https://api.locationiq.com", { q: "qxzvw plokj nowhere 98765" }),
    };

    const out = process.env.WF_O1_OUT ?? join(tmpdir(), "wf-o1-results.json");
    writeFileSync(out, `${JSON.stringify({ summary, rows, autocompleteProbes }, null, 2)}\n`);
    console.info(JSON.stringify(summary));
    expect(autocompleteProbes.noMatch).toBeDefined();
  });
});

// WF-B1 check with the real services: the same pairs through `geocodeCandidates` as a draft calls
// it (searchQuery, then the local name, then Photon). Run alone with `-t "routed"`; results go to
// WF_B1_OUT (default: wf-b1-routed.json in the OS temp folder).
describe.skipIf(!process.env.LOCATIONIQ_API_KEY)("draft stop lookups, routed (WF-B1)", () => {
  it("routed: finds the stops through geocodeCandidates with the local name as second query", async () => {
    const { geocodeCandidates } = await import("@/modules/planning/server/place-search-service");
    const example: Pair[] = PLAN_DRAFT_EXAMPLE_RESPONSE.days.flatMap((day) =>
      day.items.map((item) => ({
        destination: "Đà Lạt",
        centre: DA_LAT,
        name: item.name,
        searchQuery: item.searchQuery,
      })),
    );
    const rows = [];
    for (const pair of [...example, ...EXTRA]) {
      const startedAt = Date.now();
      let outcome: unknown = null;
      const candidates = await geocodeCandidates(pair.searchQuery, pair.centre, {
        withinKm: WITHIN_KM,
        alternateQueries: [`${pair.name}, ${pair.destination}`, pair.name],
        beforeAlternate: async () => {
          await pause();
        },
        onOutcome: (value) => {
          outcome = value;
        },
      }).catch(() => null);
      const found = (candidates ?? []).some(
        (candidate) => distanceKm(pair.centre, candidate) <= WITHIN_KM,
      );
      rows.push({ name: pair.name, found, outcome, durationMs: Date.now() - startedAt });
      await pause();
    }
    const summary = {
      pairs: rows.length,
      found: rows.filter((row) => row.found).length,
      totalMs: rows.reduce((total, row) => total + row.durationMs, 0),
      maxMs: Math.max(...rows.map((row) => row.durationMs)),
    };
    const out = process.env.WF_B1_OUT ?? join(tmpdir(), "wf-b1-routed.json");
    writeFileSync(out, `${JSON.stringify({ summary, rows }, null, 2)}\n`);
    console.info(JSON.stringify(summary));
    expect(rows.length).toBeGreaterThan(0);
  });
});
