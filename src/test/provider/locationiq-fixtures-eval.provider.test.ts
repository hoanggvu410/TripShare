// WE-O1 (plan 34 §6): records three real LocationIQ responses as fixtures for the B1 mapper tests
// and checks the bounding-box order. Real calls (3 requests of the free 5,000/day); run by hand only:
//   corepack pnpm exec vitest run --config vitest.ai-eval.config.mts \
//     src/test/provider/locationiq-fixtures-eval.provider.test.ts
// The key comes from the local env file through the config; it is never written or printed.
// The name ends in "-eval" so the eval config (which only includes *-eval.provider files) runs it.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { getLocationIqEnvironment } from "@/shared/env/server";

const FIXTURE_DIR = fileURLToPath(
  new URL("../../modules/planning/server/__fixtures__/", import.meta.url),
);
const HOI_AN = { latitude: 15.8801, longitude: 108.338 };
const VIEWBOX_DEGREES = 0.6;

type Recorded = { status: number; body: unknown };

async function search(
  query: string,
  bias?: { latitude: number; longitude: number },
): Promise<Recorded> {
  const { LOCATIONIQ_API_KEY, LOCATIONIQ_BASE_URL } = getLocationIqEnvironment();
  const params = new URLSearchParams({
    key: LOCATIONIQ_API_KEY ?? "",
    q: query,
    format: "json",
    limit: "5",
    addressdetails: "1",
    normalizeaddress: "1",
    namedetails: "1",
    dedupe: "1",
  });
  if (bias) {
    const d = VIEWBOX_DEGREES;
    params.set(
      "viewbox",
      [bias.longitude - d, bias.latitude + d, bias.longitude + d, bias.latitude - d].join(","),
    );
    params.set("bounded", "0");
  }
  const response = await fetch(`${LOCATIONIQ_BASE_URL}/v1/search?${params}`, {
    signal: AbortSignal.timeout(10_000),
  });
  const body: unknown = await response.json();
  return { status: response.status, body: stripLicence(body) };
}

function stripLicence(body: unknown): unknown {
  if (Array.isArray(body)) return body.map(stripLicence);
  if (body && typeof body === "object") {
    return Object.fromEntries(
      Object.entries(body as Record<string, unknown>).filter(([key]) => key !== "licence"),
    );
  }
  return body;
}

function save(name: string, recorded: Recorded) {
  mkdirSync(FIXTURE_DIR, { recursive: true });
  writeFileSync(`${FIXTURE_DIR}locationiq-${name}.json`, `${JSON.stringify(recorded, null, 2)}\n`);
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 700)); // free plan: 2/second

describe.skipIf(!process.env.LOCATIONIQ_API_KEY)("LocationIQ fixtures (WE-O1)", () => {
  it("records Hội An, Chùa Cầu with a bias, and a no-result query", async () => {
    const city = await search("Hội An");
    await pause();
    const bridge = await search("Chùa Cầu, Hội An", HOI_AN);
    await pause();
    const none = await search("qxzvw plokj nowhere 98765");

    expect(city.status).toBe(200);
    expect(bridge.status).toBe(200);
    expect(none.status).toBe(404);

    save("hoi-an", city);
    save("chua-cau", bridge);
    save("not-found", none);

    // Bounding-box order: check each result's point against both possible orders.
    const rows = [...(city.body as unknown[]), ...(bridge.body as unknown[])] as Array<{
      lat: string;
      lon: string;
      boundingbox?: string[];
    }>;
    let latFirst = 0;
    for (const row of rows) {
      const [a, b, c, d] = (row.boundingbox ?? []).map(Number);
      const lat = Number(row.lat);
      const lon = Number(row.lon);
      if (a <= lat && lat <= b && c <= lon && lon <= d) latFirst += 1;
    }
    console.log(
      JSON.stringify({
        event: "locationiq_fixtures",
        results: {
          city: (city.body as unknown[]).length,
          bridge: (bridge.body as unknown[]).length,
        },
        boundingBoxSouthNorthWestEast: `${latFirst}/${rows.length}`,
        notFoundBody: none.body,
      }),
    );
    expect(latFirst).toBe(rows.length);
  });
});
