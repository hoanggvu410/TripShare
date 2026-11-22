// WG-O1 (plan 36 §4.1): records real Photon answers for destination suggestions (`lang=en`,
// limit 10) as a fixture for the G1 unit tests. 20 requests to the public Photon; run by hand only:
//   corepack pnpm exec vitest run --config vitest.ai-eval.config.mts \
//     src/test/provider/photon-suggest-fixtures-eval.provider.test.ts
// The name ends in "-eval" so the eval config (which only includes *-eval.provider files) runs it.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const FIXTURE = fileURLToPath(
  new URL("../../modules/planning/server/__fixtures__/photon-suggest.json", import.meta.url),
);

const SUGGEST_FIXTURE_QUERIES = [
  "Hà Giang",
  "Ha Giang",
  "Sa Pa",
  "Hội An",
  "Huế",
  "Đà Lạt",
  "Phú Quốc",
  "Ninh Bình",
  "Hạ Long",
  "Đà Nẵng",
  "Hà Nội",
  "Cần Thơ",
  "Mộc Châu",
  "Côn Đảo",
  "Tokyo",
  "Bangkok",
  "Seoul",
  "Paris",
  "Bali",
  "Singapore",
];

const pause = () => new Promise((resolve) => setTimeout(resolve, 1_200));

describe("Photon suggestion fixtures (WG-O1)", () => {
  it("records 20 real answers", async () => {
    const recorded: Record<string, unknown> = {};
    for (const q of SUGGEST_FIXTURE_QUERIES) {
      const params = new URLSearchParams({ q, limit: "10", lang: "en" });
      const response = await fetch(`https://photon.komoot.io/api/?${params}`, {
        headers: { "User-Agent": "TripShare/0.1 (+https://www.tripshare.tech)" },
        signal: AbortSignal.timeout(10_000),
      });
      expect(response.status).toBe(200);
      recorded[q] = await response.json();
      await pause();
    }
    mkdirSync(dirname(FIXTURE), { recursive: true });
    writeFileSync(FIXTURE, `${JSON.stringify(recorded, null, 1)}\n`);
  });
});
