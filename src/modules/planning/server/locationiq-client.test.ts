// @vitest-environment node
// Wave E (plan 34 §4.2, §6 "B1"): the LocationIQ mapper on real responses recorded in O1, and the
// request / error handling of locationIqCandidates.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CHUA_CAU from "./__fixtures__/locationiq-chua-cau.json";
import HOI_AN from "./__fixtures__/locationiq-hoi-an.json";
import NOT_FOUND from "./__fixtures__/locationiq-not-found.json";

const { locationIqEnvironment } = vi.hoisted(() => ({
  locationIqEnvironment: {
    LOCATIONIQ_API_KEY: "pk.test-key" as string | undefined,
    LOCATIONIQ_BASE_URL: "https://eu1.locationiq.com",
  },
}));
vi.mock("@/shared/env/server", () => ({
  getLocationIqEnvironment: () => locationIqEnvironment,
}));

import {
  LOCATIONIQ_RETRY,
  LocationIqUnavailable,
  locationIqCandidates,
  mapLocationIqResponse,
  mapLocationIqResult,
} from "@/modules/planning/server/locationiq-client";

const fetchMock = vi.fn<typeof fetch>();
let warns: ReturnType<typeof vi.spyOn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  locationIqEnvironment.LOCATIONIQ_API_KEY = "pk.test-key";
  LOCATIONIQ_RETRY.delayMs = 0;
  vi.stubGlobal("fetch", fetchMock);
  warns = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  LOCATIONIQ_RETRY.delayMs = 1_100;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

describe("mapLocationIqResult (recorded fixtures)", () => {
  it("maps the historic city boundary of Hội An as a region with its extent", () => {
    expect(mapLocationIqResult(HOI_AN.body[0])).toEqual({
      name: "Thành phố Hội An",
      address: "Thành phố Đà Nẵng, Việt Nam",
      latitude: expect.closeTo(15.88, 1),
      longitude: expect.closeTo(108.4, 0),
      category: "historic",
      countryCode: "VN",
      state: null,
      country: "Việt Nam",
      extent: { south: 15.8112127, north: 15.9810386, west: 108.2896384, east: 108.6980241 },
      kind: "region",
    });
  });

  it("uses the English name only when the local one is not in Latin script", () => {
    const row = { ...HOI_AN.body[2] };
    const named = (namedetails: Record<string, string>) =>
      mapLocationIqResult({ ...row, namedetails })?.name;

    expect(named({ name: "浅草寺", "name:en": "Sensō-ji" })).toBe("Sensō-ji");
    expect(named({ name: "浅草寺" })).toBe("浅草寺");
    expect(named({ name: "Chùa Cầu", "name:en": "Japanese Covered Bridge" })).toBe("Chùa Cầu");
  });

  it("maps a town node as a city and keeps its state", () => {
    expect(mapLocationIqResult(HOI_AN.body[2])).toMatchObject({
      name: "Hội An",
      address: "Tỉnh An Giang, Việt Nam",
      category: "town",
      state: "Tỉnh An Giang",
      kind: "city",
    });
  });

  it("maps a POI with its road skipped when it repeats the name", () => {
    const [bridge] = mapLocationIqResponse(CHUA_CAU.body);
    expect(bridge).toMatchObject({
      name: "Chùa Cầu",
      address: "Cẩm Phô, Phường Hội An, Việt Nam",
      category: "footway",
      countryCode: "VN",
      kind: "other",
    });
    expect(bridge.latitude).toBeCloseTo(15.8771, 3);
    expect(bridge.longitude).toBeCloseTo(108.326, 3);
  });

  it("falls back to the first part of display_name and drops unusable rows", () => {
    expect(
      mapLocationIqResult({
        lat: "10.5",
        lon: "106.5",
        display_name: "Chợ Bến Thành, Quận 1, Việt Nam",
        type: "market_place",
        address: { country_code: "vnm" },
      }),
    ).toMatchObject({ name: "Chợ Bến Thành", category: "market place", countryCode: null });
    for (const bad of [
      null,
      "x",
      { lat: "abc", lon: "1", display_name: "A" },
      { lat: "91", lon: "1", display_name: "A" },
      { lat: "1", lon: "1", display_name: " " },
    ]) {
      expect(mapLocationIqResult(bad)).toBeNull();
    }
    // A malformed box is ignored, not fatal.
    expect(
      mapLocationIqResult({
        lat: "1",
        lon: "1",
        display_name: "A",
        boundingbox: ["2", "1", "0", "1"],
      }),
    ).toMatchObject({ extent: null });
  });

  it("dedupes by name and rounded coordinates and keeps at most five", () => {
    const row = { lat: "1", lon: "1", display_name: "Same" };
    expect(mapLocationIqResponse([row, row])).toHaveLength(1);
    const many = Array.from({ length: 8 }, (_, index) => ({ ...row, lat: String(index) }));
    expect(mapLocationIqResponse(many)).toHaveLength(5);
    expect(() => mapLocationIqResponse({ error: "x" })).toThrow(LocationIqUnavailable);
  });
});

describe("locationIqCandidates", () => {
  it("sends the plan 34 §4.2 parameters, a viewbox around the bias and a day cache", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(CHUA_CAU.body));
    await locationIqCandidates("Chùa Cầu, Hội An", { latitude: 15.88, longitude: 108.338 });
    const [input, init] = fetchMock.mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://eu1.locationiq.com/v1/search");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: "pk.test-key",
      q: "Chùa Cầu, Hội An",
      format: "json",
      limit: "5",
      addressdetails: "1",
      normalizeaddress: "1",
      namedetails: "1",
      dedupe: "1",
      viewbox: [107.738, 16.48, 108.938, 15.28].map((value) => String(value)).join(","),
      bounded: "0",
    });
    expect(url.searchParams.has("accept-language")).toBe(false);
    expect((init as RequestInit & { next?: { revalidate?: number } }).next).toEqual({
      revalidate: 86_400,
    });

    fetchMock.mockClear();
    await locationIqCandidates("Hội An");
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.has("viewbox")).toBe(false);
  });

  it("answers NO_RESULT for 404 Unable to geocode", async () => {
    fetchMock.mockResolvedValue(jsonResponse(NOT_FOUND.body, 404));
    await expect(locationIqCandidates("qxzvw")).resolves.toBe("NO_RESULT");
  });

  it("retries a per-second 429 once, then gives up", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: "Rate Limited Second" }, 429))
      .mockResolvedValueOnce(jsonResponse(CHUA_CAU.body));
    await expect(locationIqCandidates("Chùa Cầu")).resolves.toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(jsonResponse({ error: "Rate Limited Second" }, 429));
    await expect(locationIqCandidates("Chùa Cầu")).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // The day limit is not retried.
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(jsonResponse({ error: "Rate Limited Day" }, 429));
    await expect(locationIqCandidates("Chùa Cầu")).rejects.toBeInstanceOf(LocationIqUnavailable);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws LocationIqUnavailable for 401, 5xx, network errors, timeouts and bad bodies", async () => {
    const failures: Array<() => Promise<Response>> = [
      async () => jsonResponse({ error: "Invalid key" }, 401),
      async () => jsonResponse({ error: "Internal" }, 500),
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.reject(new DOMException("timed out", "TimeoutError")),
      async () => new Response("<html>", { status: 200 }),
      async () => jsonResponse({ not: "a list" }),
    ];
    for (const failure of failures) {
      fetchMock.mockImplementationOnce(failure);
      await expect(locationIqCandidates("Secret Street 42")).rejects.toBeInstanceOf(
        LocationIqUnavailable,
      );
    }
    const logged = warns.mock.calls.flat().map(String).join("\n");
    expect(logged).toContain("geocode_locationiq_unavailable");
    expect(logged).not.toContain("Secret");
    expect(logged).not.toContain("pk.test-key");
  });

  it("refuses to run without a key", async () => {
    locationIqEnvironment.LOCATIONIQ_API_KEY = undefined;
    await expect(locationIqCandidates("Hội An")).rejects.toBeInstanceOf(LocationIqUnavailable);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
