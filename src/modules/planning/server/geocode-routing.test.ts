// @vitest-environment node
// Wave E (plan 34 §4.3): which geocoder answers geocodeCandidates. Recorded LocationIQ fixtures (O1).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

import CHUA_CAU from "./__fixtures__/locationiq-chua-cau.json";
import HOI_AN_CITY from "./__fixtures__/locationiq-hoi-an.json";
import NOT_FOUND from "./__fixtures__/locationiq-not-found.json";

const { locationIqEnvironment, consumeRateLimit, environmentOverride } = vi.hoisted(() => ({
  environmentOverride: { current: null as null | (() => unknown) },
  locationIqEnvironment: {
    LOCATIONIQ_API_KEY: "pk.test-key" as string | undefined,
    LOCATIONIQ_BASE_URL: "https://eu1.locationiq.com",
  },
  consumeRateLimit: vi.fn(),
}));
vi.mock("@/shared/db", () => ({ prisma: {} }));
vi.mock("@/modules/planning/server/plan-access", () => ({ requirePlanAccess: vi.fn() }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
  getGeocodingEnvironment: () => ({ GEOCODING_BASE_URL: "https://photon.komoot.io" }),
  getLocationIqEnvironment: () =>
    environmentOverride.current ? environmentOverride.current() : locationIqEnvironment,
}));
vi.mock("@/shared/http/rate-limit", () => ({
  RATE_LIMITS: { geocodeLocationIqDay: { name: "geocode-locationiq-global-day" } },
  consumeRateLimit,
}));

import { geocodeCandidates } from "@/modules/planning/server/place-search-service";

const HOI_AN = { latitude: 15.8801, longitude: 108.338 };
const DA_NANG = { latitude: 16.0544, longitude: 108.2022 };
const PHOTON_ONE = {
  features: [
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [108.326, 15.877] },
      properties: { name: "Photon place", osm_value: "attraction" },
    },
  ],
};

const fetchMock = vi.fn<typeof fetch>();
let infos: ReturnType<typeof vi.spyOn>;
let warns: ReturnType<typeof vi.spyOn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function route(locationIq: () => Promise<Response>, photon: () => Promise<Response>) {
  fetchMock.mockImplementation(async (input) =>
    new URL(String(input)).hostname.endsWith("locationiq.com") ? locationIq() : photon(),
  );
}

const reply =
  (body: unknown, status = 200) =>
  async () =>
    jsonResponse(body, status);

function calledHosts(): string[] {
  return fetchMock.mock.calls.map(([input]) => new URL(String(input)).hostname);
}

function geocodeLogs(): Array<Record<string, unknown>> {
  return (infos.mock.calls as unknown[][])
    .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
    .filter((line) => line.event === "geocode");
}

beforeEach(() => {
  locationIqEnvironment.LOCATIONIQ_API_KEY = "pk.test-key";
  consumeRateLimit.mockResolvedValue({ allowed: true, count: 1, retryAfterSeconds: 1 });
  vi.stubGlobal("fetch", fetchMock);
  infos = vi.spyOn(console, "info").mockImplementation(() => undefined);
  warns = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  consumeRateLimit.mockReset();
});

describe("geocodeCandidates routing (Wave E)", () => {
  it("without a key uses Photon only, as before Wave E", async () => {
    locationIqEnvironment.LOCATIONIQ_API_KEY = undefined;
    route(reply(CHUA_CAU.body), reply(PHOTON_ONE));
    const onSource = vi.fn();
    const result = await geocodeCandidates("Chùa Cầu", HOI_AN, { onSource });
    expect(result.map((candidate) => candidate.name)).toEqual(["Photon place"]);
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(onSource).toHaveBeenCalledWith("photon");
    expect(geocodeLogs()).toEqual([
      { level: "info", event: "geocode", source: "photon", durationMs: expect.any(Number) },
    ]);
  });

  it("treats a broken LocationIQ setting as off (Photon), logging the variable only", async () => {
    const broken = vi.fn(() => {
      throw new Error("Invalid environment configuration: LOCATIONIQ_BASE_URL.");
    });
    environmentOverride.current = broken;
    route(reply(CHUA_CAU.body), reply(PHOTON_ONE));
    await expect(geocodeCandidates("Chùa Cầu", HOI_AN)).resolves.toMatchObject([
      { name: "Photon place" },
    ]);
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
    environmentOverride.current = null;
  });

  it("uses LocationIQ when it answers near the bias, counting the shared day cap", async () => {
    route(reply(CHUA_CAU.body), reply(PHOTON_ONE));
    const onSource = vi.fn();
    const result = await geocodeCandidates("  Chùa  Cầu, Hội An ", HOI_AN, {
      withinKm: 30,
      onSource,
    });
    expect(result[0]).toMatchObject({ name: "Chùa Cầu", countryCode: "VN" });
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("q")).toBe(
      "Chùa Cầu, Hội An",
    );
    expect(consumeRateLimit).toHaveBeenCalledWith(
      { name: "geocode-locationiq-global-day" },
      "global",
    );
    expect(onSource).toHaveBeenCalledWith("locationiq");
    expect(geocodeLogs()[0]).toMatchObject({ source: "locationiq" });
  });

  it("uses Photon over the day cap, and LocationIQ when the counter itself fails", async () => {
    route(reply(CHUA_CAU.body), reply(PHOTON_ONE));
    consumeRateLimit.mockResolvedValueOnce({ allowed: false, count: 4501, retryAfterSeconds: 9 });
    await expect(geocodeCandidates("Chùa Cầu", HOI_AN)).resolves.toMatchObject([
      { name: "Photon place" },
    ]);
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
    expect(geocodeLogs()[0]).toMatchObject({ source: "photon_fallback", reason: "day_cap" });

    fetchMock.mockClear();
    consumeRateLimit.mockRejectedValueOnce(new Error("db down"));
    const [first] = await geocodeCandidates("Chùa Cầu", HOI_AN);
    expect(first).toMatchObject({ name: "Chùa Cầu" });
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
  });

  it("falls back to Photon when LocationIQ fails, and throws only when Photon fails too", async () => {
    route(reply({ error: "Internal" }, 500), reply(PHOTON_ONE));
    const onSource = vi.fn();
    await expect(geocodeCandidates("Chùa Cầu", HOI_AN, { onSource })).resolves.toMatchObject([
      { name: "Photon place" },
    ]);
    expect(onSource).toHaveBeenCalledWith("photon_fallback");
    expect(geocodeLogs()[0]).toMatchObject({ source: "photon_fallback", reason: "unavailable" });

    route(() => Promise.reject(new TypeError("fetch failed")), reply({}, 503));
    const error = await geocodeCandidates("Chùa Cầu", HOI_AN).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: "GEOCODING_UNAVAILABLE", status: 503 });
  });

  it("tries Photon on a 404 and keeps the empty answer when Photon finds nothing or fails", async () => {
    route(reply(NOT_FOUND.body, 404), reply(PHOTON_ONE));
    await expect(geocodeCandidates("qxzvw", HOI_AN)).resolves.toMatchObject([
      { name: "Photon place" },
    ]);
    expect(geocodeLogs().at(-1)).toMatchObject({ source: "photon_fallback", reason: "no_result" });

    route(reply(NOT_FOUND.body, 404), reply({ features: [] }));
    await expect(geocodeCandidates("qxzvw", HOI_AN)).resolves.toEqual([]);
    expect(geocodeLogs().at(-1)).toMatchObject({ source: "locationiq", reason: "no_result" });

    route(reply(NOT_FOUND.body, 404), reply({}, 503));
    await expect(geocodeCandidates("qxzvw", HOI_AN)).resolves.toEqual([]);
  });

  it("tries Photon when every LocationIQ result is outside withinKm of the bias", async () => {
    // The third recorded "Hội An" result is a town in An Giang, ~800 km from Đà Nẵng.
    const anGiangOnly = [HOI_AN_CITY.body[2]];
    route(reply(anGiangOnly), reply(PHOTON_ONE));
    await expect(geocodeCandidates("Hội An", DA_NANG, { withinKm: 60 })).resolves.toMatchObject([
      { name: "Photon place" },
    ]);
    expect(geocodeLogs().at(-1)).toMatchObject({
      source: "photon_fallback",
      reason: "outside_radius",
    });

    // Photon fails: LocationIQ's answer is kept so the draft can still report TOO_FAR.
    route(reply(anGiangOnly), reply({}, 503));
    await expect(geocodeCandidates("Hội An", DA_NANG, { withinKm: 60 })).resolves.toMatchObject([
      { name: "Hội An", state: "Tỉnh An Giang" },
    ]);

    // Without withinKm the same answer is used directly.
    fetchMock.mockClear();
    route(reply(anGiangOnly), reply(PHOTON_ONE));
    await geocodeCandidates("Hội An", DA_NANG);
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
  });

  it("never logs the query or the key", async () => {
    route(reply({ error: "Invalid key" }, 401), reply(PHOTON_ONE));
    await geocodeCandidates("Secret Street 42", HOI_AN);
    const logged = [...infos.mock.calls, ...warns.mock.calls].flat().map(String).join("\n");
    expect(logged).toContain("geocode_locationiq_unavailable");
    expect(logged).not.toContain("Secret");
    expect(logged).not.toContain("pk.test-key");
  });
});
