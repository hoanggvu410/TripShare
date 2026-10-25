// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { transaction, requirePlanAccess, geocodingEnvironment } = vi.hoisted(() => ({
  transaction: vi.fn(),
  requirePlanAccess: vi.fn(),
  geocodingEnvironment: { GEOCODING_BASE_URL: "https://photon.komoot.io" },
}));
vi.mock("@/shared/db", () => ({ prisma: { $transaction: transaction } }));
vi.mock("@/modules/planning/server/plan-access", () => ({ requirePlanAccess }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
  getGeocodingEnvironment: () => geocodingEnvironment,
}));

import {
  geocodeQuery,
  mapPhotonExtent,
  mapPhotonFeature,
  mapPhotonResponse,
  searchPlaces,
} from "@/modules/planning/server/place-search-service";

const fetchMock = vi.fn<typeof fetch>();

function feature(
  properties: Record<string, unknown> | undefined,
  coordinates = [108.2461, 16.0544],
) {
  return { type: "Feature", geometry: { type: "Point", coordinates }, properties };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function requestedUrl(): URL {
  return new URL(String(fetchMock.mock.calls[0][0]));
}

beforeEach(() => {
  geocodingEnvironment.GEOCODING_BASE_URL = "https://photon.komoot.io";
  transaction.mockImplementation((callback: (client: unknown) => unknown) => callback({}));
  requirePlanAccess.mockResolvedValue({ role: "MEMBER", planMode: "VIEW" });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  transaction.mockReset();
  requirePlanAccess.mockReset();
});

describe("Photon feature mapping", () => {
  it("maps every field and composes the address in street, district, city, state, country order", () => {
    expect(
      mapPhotonFeature(
        feature({
          name: "Cau Rong",
          street: "Nguyen Van Linh",
          housenumber: "12",
          district: "Hai Chau",
          city: "Da Nang",
          state: "Da Nang",
          country: "Vietnam",
          osm_value: "bridge_structure",
          osm_id: 123,
        }),
      ),
    ).toEqual({
      name: "Cau Rong",
      address: "Nguyen Van Linh 12, Hai Chau, Da Nang, Vietnam",
      latitude: 16.0544,
      longitude: 108.2461,
      category: "bridge structure",
    });
  });

  it("falls back to street + housenumber, then city, for the name and drops duplicate parts", () => {
    expect(
      mapPhotonFeature(feature({ street: "Tran Phu", housenumber: "5", city: "Hue" })),
    ).toMatchObject({ name: "Tran Phu 5", address: "Hue" });
    expect(mapPhotonFeature(feature({ city: "Hoi An", country: "Vietnam" }))).toMatchObject({
      name: "Hoi An",
      address: "Vietnam",
    });
    expect(mapPhotonFeature(feature({ name: "Da Nang", city: "da nang" }))).toMatchObject({
      name: "Da Nang",
      address: null,
    });
  });

  it("returns null address and category when the fields are missing, blank, or not strings", () => {
    expect(
      mapPhotonFeature(feature({ name: "Beach", street: "  ", city: 7, osm_value: "" })),
    ).toEqual({
      name: "Beach",
      address: null,
      latitude: 16.0544,
      longitude: 108.2461,
      category: null,
    });
  });

  it("drops features without a usable name, geometry, or properties", () => {
    expect(mapPhotonFeature(feature({ housenumber: "12", country: "Vietnam" }))).toBeNull();
    expect(mapPhotonFeature(feature(undefined))).toBeNull();
    expect(mapPhotonFeature({ properties: { name: "No geometry" } })).toBeNull();
    expect(mapPhotonFeature(feature({ name: "Short" }, [108]))).toBeNull();
    expect(mapPhotonFeature(feature({ name: "Text" }, ["108", "16"] as never))).toBeNull();
    expect(mapPhotonFeature(null)).toBeNull();
  });

  it("drops invalid coordinates and accepts the range bounds and an elevation value", () => {
    expect(mapPhotonFeature(feature({ name: "Lat" }, [108, 90.5]))).toBeNull();
    expect(mapPhotonFeature(feature({ name: "Lon" }, [-180.5, 16]))).toBeNull();
    expect(mapPhotonFeature(feature({ name: "Edge" }, [180, -90]))).toMatchObject({
      latitude: -90,
      longitude: 180,
    });
    expect(mapPhotonFeature(feature({ name: "3D" }, [108, 16, 12]))).toMatchObject({
      latitude: 16,
      longitude: 108,
    });
  });

  it("truncates name to 160, address to 500 and category to 80 characters", () => {
    const result = mapPhotonFeature(
      feature({
        name: "N".repeat(200),
        street: "S".repeat(300),
        city: "C".repeat(300),
        osm_value: "c".repeat(100),
      }),
    );
    expect(result?.name).toBe("N".repeat(160));
    expect(result?.address).toHaveLength(500);
    expect(result?.address?.startsWith(`${"S".repeat(300)}, `)).toBe(true);
    expect(result?.category).toBe("c".repeat(80));
  });

  it("does not leave a lone surrogate when truncating", () => {
    const result = mapPhotonFeature(feature({ name: `${"a".repeat(159)}\u{1F30A}tail` }));
    expect(result?.name).toBe("a".repeat(159));
  });
});

describe("Photon response mapping", () => {
  it("dedupes by name and coordinates rounded to five decimals and caps the list at five", () => {
    const results = mapPhotonResponse({
      features: [
        feature({ name: "Same" }, [108.123451, 16.000001]),
        feature({ name: "Same" }, [108.123449, 16.000004]),
        feature({ name: "Same" }, [108.1236, 16]),
        feature({ name: "Other" }, [108.123451, 16.000001]),
        feature({}),
        feature({ name: "Four" }),
        feature({ name: "Five" }),
        feature({ name: "Six" }),
      ],
    });
    expect(results.map((result) => result.name)).toEqual(["Same", "Same", "Other", "Four", "Five"]);
  });

  it("rejects a body that is not a feature collection", () => {
    for (const body of [null, {}, { features: "x" }, []]) {
      expect(() => mapPhotonResponse(body)).toThrow(
        expect.objectContaining({ code: "GEOCODING_UNAVAILABLE", status: 503 }),
      );
    }
  });
});

describe("searchPlaces", () => {
  it("checks access first, then calls Photon with limit 5, no lang, headers, timeout and revalidate", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockResolvedValue(jsonResponse({ features: [feature({ name: "My Khe Beach" })] }));

    await expect(searchPlaces("user-1", "trip-1", { q: "My Khe" })).resolves.toEqual({
      results: [
        {
          name: "My Khe Beach",
          address: null,
          latitude: 16.0544,
          longitude: 108.2461,
          category: null,
        },
      ],
    });

    expect(requirePlanAccess).toHaveBeenCalledWith({}, "user-1", "trip-1");
    expect(requirePlanAccess.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[0],
    );
    const url = requestedUrl();
    expect(`${url.origin}${url.pathname}`).toBe("https://photon.komoot.io/api/");
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: "My Khe", limit: "5" });
    expect(url.searchParams.has("lang")).toBe(false);
    const init = fetchMock.mock.calls[0][1] as RequestInit & { next?: { revalidate?: number } };
    expect(init.headers).toEqual({
      "User-Agent": "TripShare/0.1 (+https://tripshare.example)",
      Accept: "application/json",
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(init.next).toEqual({ revalidate: 86400 });
  });

  it("forwards the location bias only when both coordinates are present", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ features: [] }));

    await searchPlaces("user-1", "trip-1", { q: "pho", lat: 16.05, lon: 108.2 });
    expect(Object.fromEntries(requestedUrl().searchParams)).toEqual({
      q: "pho",
      limit: "5",
      lat: "16.05",
      lon: "108.2",
    });

    fetchMock.mockClear();
    await searchPlaces("user-1", "trip-1", { q: "pho", lat: 16.05 });
    expect(requestedUrl().searchParams.has("lat")).toBe(false);
    expect(requestedUrl().searchParams.has("lon")).toBe(false);
  });

  it("uses the configured base URL without a doubled slash and encodes the query", async () => {
    geocodingEnvironment.GEOCODING_BASE_URL = "http://photon.internal:2322/geo/";
    fetchMock.mockResolvedValue(jsonResponse({ features: [] }));
    await searchPlaces("user-1", "trip-1", { q: "Phở & cà phê" });
    const url = requestedUrl();
    expect(`${url.origin}${url.pathname}`).toBe("http://photon.internal:2322/geo/api/");
    expect(url.searchParams.get("q")).toBe("Phở & cà phê");
  });

  it("maps timeout, network failure, non-2xx and malformed JSON to GEOCODING_UNAVAILABLE", async () => {
    const failures: Array<() => Promise<Response>> = [
      () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")),
      () => Promise.reject(new TypeError("fetch failed")),
      () => Promise.resolve(jsonResponse({ message: "busy" }, 500)),
      () => Promise.resolve(jsonResponse({ message: "slow down" }, 429)),
      () => Promise.resolve(new Response("<html>", { status: 200 })),
      () => Promise.resolve(jsonResponse({ type: "FeatureCollection" })),
    ];
    for (const failure of failures) {
      fetchMock.mockImplementationOnce(failure);
      await expect(searchPlaces("user-1", "trip-1", { q: "Hoi An" })).rejects.toMatchObject({
        code: "GEOCODING_UNAVAILABLE",
        status: 503,
      });
    }
    expect(fetchMock).toHaveBeenCalledTimes(failures.length);
  });

  it("never calls Photon when access is denied", async () => {
    for (const denied of [
      new AppError({ code: "FORBIDDEN", message: "No access.", status: 403 }),
      new AppError({ code: "ACCOUNT_DISABLED", message: "Inactive.", status: 403 }),
      new AppError({ code: "TRIP_NOT_FOUND", message: "Missing.", status: 404 }),
    ]) {
      requirePlanAccess.mockRejectedValueOnce(denied);
      await expect(searchPlaces("user-1", "trip-1", { q: "Hoi An" })).rejects.toBe(denied);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not log the query", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined),
    );
    fetchMock.mockResolvedValueOnce(jsonResponse({ features: [] }));
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 503));
    await searchPlaces("user-1", "trip-1", { q: "secret-place-query" });
    await expect(
      searchPlaces("user-1", "trip-1", { q: "secret-place-query" }),
    ).rejects.toMatchObject({ code: "GEOCODING_UNAVAILABLE" });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

// Trimmed from real Photon responses (photon.komoot.io, 2026-10-25, `limit=1`).
// "Da Lat": the city is an OSM node, so Photon sends no `extent`.
const PHOTON_DA_LAT = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: {
        osm_type: "N",
        osm_key: "place",
        osm_value: "city",
        type: "city",
        name: "Đà Lạt",
        county: "Phường Xuân Hương - Đà Lạt",
        state: "Lâm Đồng",
        country: "Việt Nam",
      },
      geometry: { type: "Point", coordinates: [108.4375758, 11.9402416] },
    },
  ],
};
// "Lam Dong": the province is an OSM relation; `extent` is [minLon, maxLat, maxLon, minLat].
const PHOTON_LAM_DONG = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: {
        osm_type: "R",
        osm_key: "place",
        osm_value: "state",
        type: "state",
        name: "Lâm Đồng",
        country: "Việt Nam",
        extent: [107.2061286, 12.8125186, 109.4019255, 9.3780225],
      },
      geometry: { type: "Point", coordinates: [108.1335279, 11.6614957] },
    },
  ],
};

describe("Photon extent mapping (AI-01)", () => {
  it("reads Photon's [minLon, maxLat, maxLon, minLat] order from a real province response", () => {
    expect(mapPhotonExtent(PHOTON_LAM_DONG.features[0])).toEqual({
      west: 107.2061286,
      south: 9.3780225,
      east: 109.4019255,
      north: 12.8125186,
    });
  });

  it("returns null without an extent and for malformed or out-of-range boxes", () => {
    expect(mapPhotonExtent(PHOTON_DA_LAT.features[0])).toBeNull();
    for (const extent of [
      [1, 2, 3],
      [1, 2, 3, "4"],
      [107, 9, 109, 12],
      [-181, 12, 109, 9],
      [107, 91, 109, 9],
      null,
    ]) {
      expect(mapPhotonExtent(feature({ name: "Box", extent }))).toBeNull();
    }
    expect(mapPhotonExtent(null)).toBeNull();
  });

  it("keeps a box that crosses the antimeridian (west greater than east)", () => {
    expect(mapPhotonExtent(feature({ name: "Fiji", extent: [177, -12, -178, -21] }))).toEqual({
      west: 177,
      south: -21,
      east: -178,
      north: -12,
    });
  });
});

describe("geocodeQuery (AI-01)", () => {
  it("returns the first usable match with its extent, without any Trip access check", async () => {
    fetchMock.mockResolvedValue(jsonResponse(PHOTON_LAM_DONG));
    await expect(geocodeQuery("Lam Dong")).resolves.toEqual({
      name: "Lâm Đồng",
      address: "Việt Nam",
      latitude: 11.6614957,
      longitude: 108.1335279,
      category: "state",
      extent: { west: 107.2061286, south: 9.3780225, east: 109.4019255, north: 12.8125186 },
    });
    expect(transaction).not.toHaveBeenCalled();
    expect(requirePlanAccess).not.toHaveBeenCalled();
    expect(Object.fromEntries(requestedUrl().searchParams)).toEqual({ q: "Lam Dong", limit: "5" });
    const init = fetchMock.mock.calls[0][1] as RequestInit & { next?: { revalidate?: number } };
    expect(init.next).toEqual({ revalidate: 86400 });
  });

  it("returns extent null for a city node", async () => {
    fetchMock.mockResolvedValue(jsonResponse(PHOTON_DA_LAT));
    await expect(geocodeQuery("Da Lat")).resolves.toMatchObject({
      name: "Đà Lạt",
      latitude: 11.9402416,
      longitude: 108.4375758,
      extent: null,
    });
  });

  it("skips unusable features, sends the bias, and collapses whitespace in the query", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        features: [feature({ housenumber: "1" }), feature({ name: "Ho Xuan Huong" })],
      }),
    );
    await expect(
      geocodeQuery("  Ho Xuan Huong \n Lake ", { latitude: 11.94, longitude: 108.44 }),
    ).resolves.toMatchObject({ name: "Ho Xuan Huong", extent: null });
    expect(Object.fromEntries(requestedUrl().searchParams)).toEqual({
      q: "Ho Xuan Huong Lake",
      limit: "5",
      lat: "11.94",
      lon: "108.44",
    });
  });

  it("returns null for no match and for a blank query (no request)", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ features: [] }));
    await expect(geocodeQuery("nowhere at all")).resolves.toBeNull();
    fetchMock.mockClear();
    await expect(geocodeQuery("   ")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps upstream failures and a wrong body to GEOCODING_UNAVAILABLE and never logs the query", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined),
    );
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 503));
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    fetchMock.mockResolvedValueOnce(jsonResponse({ type: "FeatureCollection" }));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await expect(geocodeQuery("secret-destination")).rejects.toMatchObject({
        code: "GEOCODING_UNAVAILABLE",
        status: 503,
      });
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
