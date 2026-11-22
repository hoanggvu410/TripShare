// @vitest-environment node
// Plan 36 §4.1 (G1): destination suggestions on 20 recorded Photon answers (WG-O1, 2026-11-22).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PHOTON from "./__fixtures__/photon-suggest.json";

vi.mock("@/shared/db", () => ({ prisma: {} }));
vi.mock("@/modules/planning/server/plan-access", () => ({ requirePlanAccess: vi.fn() }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
  getGeocodingEnvironment: () => ({ GEOCODING_BASE_URL: "https://photon.komoot.io" }),
  // Off: Photon answers, as on production while Photon is up.
  getLocationIqEnvironment: () => ({
    LOCATIONIQ_API_KEY: undefined,
    LOCATIONIQ_BASE_URL: "https://eu1.locationiq.com",
  }),
}));
vi.mock("@/shared/http/rate-limit", () => ({
  RATE_LIMITS: { geocodeLocationIqDay: { name: "geocode-locationiq-global-day" } },
  consumeRateLimit: vi.fn(),
}));

import {
  baseName,
  foldText,
  isWardName,
  matchesTyped,
} from "@/modules/planning/server/destination-suggest";
import {
  resetPhotonBreaker,
  suggestDestinations,
} from "@/modules/planning/server/place-search-service";
import { planDraftDestinationPlaceSchema } from "@/modules/community/domain/plan-draft";

const recorded = PHOTON as Record<string, unknown>;
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  resetPhotonBreaker();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (input) => {
    const q = new URL(String(input)).searchParams.get("q") ?? "";
    const body = recorded[q];
    if (!body) throw new Error(`no fixture for ${q}`);
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function labels(q: string): Promise<string[]> {
  return (await suggestDestinations(q)).map((suggestion) => suggestion.label);
}

describe("text helpers", () => {
  it("folds case, diacritics and đ", () => {
    expect(foldText("Đà Lạt")).toBe("da lat");
    expect(foldText("  Côn Đảo District ")).toBe("con dao district");
  });

  it("matches typed text ignoring spaces, and only from 3 letters", () => {
    expect(matchesTyped("Hanoi", "Hà Nội")).toBe(true);
    expect(matchesTyped("Hạ Long Bay", "Ha Long")).toBe(true);
    expect(matchesTyped("Hungary", "Huế")).toBe(false);
    expect(matchesTyped("Hanoi", "Hạ Long")).toBe(false);
    expect(matchesTyped("Hungary", "Hu")).toBe(true); // still typing
    // V1 m1: "City", "Province", "Thành phố" are ignored on both sides.
    expect(matchesTyped("Ho Chi Minh City", "Thành phố Hồ Chí Minh")).toBe(true);
    expect(matchesTyped("Ha Giang province", "Tỉnh Hà Giang")).toBe(true);
    expect(matchesTyped("Hanoi", "Thành phố Huế")).toBe(false);
  });

  it("recognises wards and communes", () => {
    for (const ward of ["Phường Sa Pả", "Ha Giang 1 Ward", "Xã Tân An Hội", "Mộc Châu Ward"]) {
      expect(isWardName(ward)).toBe(true);
    }
    for (const place of ["Sa Pa", "Hà Giang Province", "Xanh Island", "Wardha"]) {
      expect(isWardName(place)).toBe(false);
    }
  });

  it("reduces names to one key per place", () => {
    expect(baseName("Ha Giang province")).toBe(baseName("Hà Giang"));
    expect(baseName("Cần Thơ City (former)")).toBe(baseName("Cần Thơ"));
    expect(baseName("Phu Quoc Island")).toBe(baseName("Phú Quốc"));
  });
});

describe("suggestDestinations on recorded Photon answers", () => {
  it("shows one line per place for the 20 recorded destinations", async () => {
    const expected: Record<string, string[]> = {
      "Hà Giang": ["Ha Giang province · Vietnam"],
      "Ha Giang": ["Ha Giang province · Vietnam"],
      "Sa Pa": ["Sa Pa · Lao Cai province, Vietnam"],
      // Two different places: the old town in Quảng Nam and a town in An Giang.
      "Hội An": ["Hội An · Vietnam", "Hội An · An Giang Province, Vietnam"],
      Huế: ["Huế · Vietnam"],
      "Đà Lạt": ["Da Lat · Lâm Đồng Province, Vietnam"],
      "Phú Quốc": ["Phú Quốc · An Giang Province, Vietnam"],
      "Ninh Bình": ["Ninh Binh province · Vietnam"],
      "Hạ Long": ["Hạ Long Bay · Vietnam"],
      "Đà Nẵng": ["Da Nang · Vietnam"],
      "Hà Nội": ["Hanoi · Vietnam"],
      "Cần Thơ": ["Cần Thơ · Vietnam"],
      "Mộc Châu": ["Moc Chau · Son La province, Vietnam"],
      "Côn Đảo": ["Côn Đảo District · Vietnam"],
      Tokyo: ["Tokyo · Japan"],
      Bangkok: ["Bangkok · Thailand"],
      Seoul: ["Seoul · South Korea"],
      Paris: [
        "Paris · Île-de-France, France",
        "Paris · Texas, United States",
        "Paris · Kentucky, United States",
        "Paris · Arkansas, United States",
        "Paris · Illinois, United States",
      ],
      Bali: ["Bali · Indonesia"],
      Singapore: ["Singapore"],
    };
    expect(Object.keys(expected).sort()).toEqual(Object.keys(recorded).sort());
    for (const [q, shown] of Object.entries(expected)) {
      expect({ q, labels: await labels(q) }).toEqual({ q, labels: shown });
    }
  });

  it("gives a merged place the widest extent of its group (Hà Giang: the former province box)", async () => {
    const [haGiang] = await suggestDestinations("Hà Giang");
    expect(haGiang).toMatchObject({ kind: "region", countryCode: "VN" });
    // The place=state node has no extent; the boundary=historic province does.
    expect(haGiang!.extent).not.toBeNull();
    const width = haGiang!.extent!.east - haGiang!.extent!.west;
    expect(width).toBeGreaterThan(0.5);
    const [daLat] = await suggestDestinations("Đà Lạt");
    expect(daLat).toMatchObject({ name: "Da Lat", kind: "city" });
    expect(daLat!.extent).not.toBeNull();
  });

  it("accepts islands, archipelagos and bays (G-D1) and drops names that miss the typed text (G-D2)", async () => {
    const [conDao] = await suggestDestinations("Côn Đảo");
    expect(conDao).toMatchObject({ kind: "region" });
    expect(await labels("Hạ Long")).not.toContain("Hanoi · Vietnam");
    expect((await labels("Huế")).join()).not.toMatch(/Hungary|Hubei|Hunan|Hull/);
  });

  it("drops wards and communes when the place itself is offered (G-D3)", async () => {
    for (const q of ["Hà Giang", "Sa Pa", "Đà Lạt", "Mộc Châu", "Ninh Bình", "Hội An"]) {
      expect((await labels(q)).join()).not.toMatch(/Ward|Phường|Xã /);
    }
  });

  it("every suggestion is a valid plan draft destinationPlace", async () => {
    for (const q of Object.keys(recorded)) {
      for (const suggestion of await suggestDestinations(q)) {
        const place = {
          name: suggestion.name,
          countryCode: suggestion.countryCode,
          latitude: suggestion.latitude,
          longitude: suggestion.longitude,
          extent: suggestion.extent,
          kind: suggestion.kind,
        };
        expect(planDraftDestinationPlaceSchema.safeParse(place).success).toBe(true);
      }
    }
  });
});
