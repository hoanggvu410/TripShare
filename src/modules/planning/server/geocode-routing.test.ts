// @vitest-environment node
// Wave E (plan 34 §4.3): which geocoder answers geocodeCandidates. Recorded LocationIQ fixtures (O1).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

import AUTOCOMPLETE_TOKY from "./__fixtures__/locationiq-autocomplete-toky.json";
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
vi.mock("@/shared/db", () => ({
  prisma: { $transaction: (run: (transaction: unknown) => unknown) => run({}) },
}));
vi.mock("@/modules/planning/server/plan-access", () => ({ requirePlanAccess: vi.fn() }));
vi.mock("@/shared/env/server", () => ({
  getAuthEnvironment: () => ({ APP_URL: "https://tripshare.example" }),
  getGeocodingEnvironment: () => ({ GEOCODING_BASE_URL: "https://photon.komoot.io" }),
  getLocationIqEnvironment: () =>
    environmentOverride.current ? environmentOverride.current() : locationIqEnvironment,
}));
vi.mock("@/shared/http/rate-limit", () => ({
  RATE_LIMITS: {
    geocodeLocationIqDay: { name: "geocode-locationiq-global-day" },
    placeSearchLocationIqDay: { name: "place-search-locationiq-global-day" },
  },
  consumeRateLimit,
}));

import {
  geocodeCandidates,
  PHOTON_BACKED_TIMEOUT_MS,
  PHOTON_BREAKER,
  resetPhotonBreaker,
  searchPlaces,
  suggestDestinations,
} from "@/modules/planning/server/place-search-service";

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
  resetPhotonBreaker();
  locationIqEnvironment.LOCATIONIQ_API_KEY = "pk.test-key";
  consumeRateLimit.mockResolvedValue({ allowed: true, count: 1, retryAfterSeconds: 1 });
  vi.stubGlobal("fetch", fetchMock);
  infos = vi.spyOn(console, "info").mockImplementation(() => undefined);
  warns = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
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

/** LocationIQ answers by its `q` (404 for any other query); Photon answers `photon`. */
function routeByQuery(
  answers: Record<string, () => Promise<Response>>,
  photon: () => Promise<Response>,
) {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (!url.hostname.endsWith("locationiq.com")) return photon();
    const answer = answers[url.searchParams.get("q") ?? ""];
    return answer ? answer() : jsonResponse(NOT_FOUND.body, 404);
  });
}

function locationIqQueries(): Array<string | null> {
  return fetchMock.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((url) => url.hostname.endsWith("locationiq.com"))
    .map((url) => url.searchParams.get("q"));
}

const photonDown = reply({}, 503);

describe("geocodeCandidates second query (plan 35 F-D1)", () => {
  it("does not send it when the first query finds the place", async () => {
    routeByQuery({ "Japanese Covered Bridge, Hoi An": reply(CHUA_CAU.body) }, reply(PHOTON_ONE));
    const beforeAlternate = vi.fn(async () => undefined);
    const onOutcome = vi.fn();
    await geocodeCandidates("Japanese Covered Bridge, Hoi An", HOI_AN, {
      withinKm: 30,
      alternateQueries: ["Chùa Cầu, Hội An"],
      beforeAlternate,
      onOutcome,
    });
    expect(locationIqQueries()).toEqual(["Japanese Covered Bridge, Hoi An"]);
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
    expect(beforeAlternate).not.toHaveBeenCalled();
    expect(onOutcome).toHaveBeenCalledWith({ source: "locationiq", alternate: null, photon: null });
  });

  it("asks LocationIQ the local name after a 404, waits for the caller's pacing, and skips Photon when it finds the place", async () => {
    routeByQuery({ "Chùa Cầu, Hội An": reply(CHUA_CAU.body) }, reply(PHOTON_ONE));
    const order: string[] = [];
    const beforeAlternate = vi.fn(async () => {
      order.push(`paced after ${fetchMock.mock.calls.length} request`);
    });
    const onOutcome = vi.fn();
    const onSource = vi.fn();
    const result = await geocodeCandidates("Japanese Covered Bridge, Hoi An", HOI_AN, {
      withinKm: 30,
      alternateQueries: ["  Chùa Cầu,  Hội An "],
      beforeAlternate,
      onOutcome,
      onSource,
    });
    expect(result[0]).toMatchObject({ name: "Chùa Cầu" });
    expect(locationIqQueries()).toEqual(["Japanese Covered Bridge, Hoi An", "Chùa Cầu, Hội An"]);
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "eu1.locationiq.com"]);
    expect(order).toEqual(["paced after 1 request"]);
    // Both requests count against the shared day cap.
    expect(consumeRateLimit).toHaveBeenCalledTimes(2);
    expect(onSource).toHaveBeenCalledWith("locationiq");
    expect(onOutcome).toHaveBeenCalledWith({
      source: "locationiq",
      alternate: "found",
      photon: null,
    });
    expect(geocodeLogs()).toEqual([
      {
        level: "info",
        event: "geocode",
        source: "locationiq",
        reason: "no_result",
        via: "name",
        durationMs: expect.any(Number),
      },
    ]);
  });

  it("also asks it when every first result is outside the radius", async () => {
    routeByQuery(
      { "Hoi An Old Town": reply([HOI_AN_CITY.body[2]]), "Chùa Cầu": reply(CHUA_CAU.body) },
      reply(PHOTON_ONE),
    );
    const result = await geocodeCandidates("Hoi An Old Town", HOI_AN, {
      withinKm: 30,
      alternateQueries: ["Chùa Cầu"],
    });
    expect(result[0]).toMatchObject({ name: "Chùa Cầu" });
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "eu1.locationiq.com"]);
    expect(geocodeLogs()[0]).toMatchObject({ reason: "outside_radius", via: "name" });
  });

  it("does not accept a local-name answer outside the radius: Photon is tried and the miss is reported", async () => {
    routeByQuery({ "Hội An": reply([HOI_AN_CITY.body[2]]) }, reply(PHOTON_ONE));
    const onOutcome = vi.fn();
    const result = await geocodeCandidates("Old Town", DA_NANG, {
      withinKm: 60,
      alternateQueries: ["Hội An"],
      onOutcome,
    });
    expect(result.map((candidate) => candidate.name)).toEqual(["Photon place"]);
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "eu1.locationiq.com", "photon.komoot.io"]);
    expect(onOutcome).toHaveBeenCalledWith({
      source: "photon_fallback",
      alternate: "missed",
      photon: null,
    });
  });

  it("skips a second query that repeats the first, and one over the day cap", async () => {
    routeByQuery({}, reply(PHOTON_ONE));
    const onOutcome = vi.fn();
    await geocodeCandidates("Chùa Cầu, Hội An", HOI_AN, {
      alternateQueries: [" chùa cầu,  hội an "],
      onOutcome,
    });
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "photon.komoot.io"]);
    expect(onOutcome).toHaveBeenLastCalledWith({
      source: "photon_fallback",
      alternate: null,
      photon: null,
    });

    fetchMock.mockClear();
    consumeRateLimit
      .mockResolvedValueOnce({ allowed: true, count: 4500, retryAfterSeconds: 1 })
      .mockResolvedValueOnce({ allowed: false, count: 4501, retryAfterSeconds: 9 });
    const beforeAlternate = vi.fn(async () => undefined);
    await geocodeCandidates("Covered Bridge", HOI_AN, {
      alternateQueries: ["Chùa Cầu"],
      beforeAlternate,
      onOutcome,
    });
    expect(locationIqQueries()).toEqual(["Covered Bridge"]);
    expect(beforeAlternate).not.toHaveBeenCalled();
    expect(onOutcome).toHaveBeenLastCalledWith({
      source: "photon_fallback",
      alternate: null,
      photon: null,
    });
  });

  it("treats a LocationIQ failure on the second query as a miss and goes on to Photon", async () => {
    routeByQuery({ "Chùa Cầu": reply({ error: "Internal" }, 500) }, reply(PHOTON_ONE));
    await expect(
      geocodeCandidates("Covered Bridge", HOI_AN, { alternateQueries: ["Chùa Cầu"] }),
    ).resolves.toMatchObject([{ name: "Photon place" }]);
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "eu1.locationiq.com", "photon.komoot.io"]);
  });

  it("asks each alternate in turn, pacing before each, and stops at the first that finds the place (F-D8)", async () => {
    // "<name>, Hà Giang" matches nothing since the province merger; the bare name does.
    routeByQuery({ "Chùa Cầu": reply(CHUA_CAU.body) }, reply(PHOTON_ONE));
    const beforeAlternate = vi.fn(async () => undefined);
    const result = await geocodeCandidates("Covered Bridge, Hoi An", HOI_AN, {
      withinKm: 30,
      alternateQueries: ["Chùa Cầu, Hội An", "chùa cầu, hội an", "Chùa Cầu", "never asked"],
      beforeAlternate,
    });
    expect(result[0]).toMatchObject({ name: "Chùa Cầu" });
    expect(locationIqQueries()).toEqual(["Covered Bridge, Hoi An", "Chùa Cầu, Hội An", "Chùa Cầu"]);
    expect(beforeAlternate).toHaveBeenCalledTimes(2);
    expect(consumeRateLimit).toHaveBeenCalledTimes(3);
    expect(calledHosts()).not.toContain("photon.komoot.io");
  });

  it("lets an error from the caller's pacing through (the draft deadline)", async () => {
    routeByQuery({}, reply(PHOTON_ONE));
    const deadline = new Error("deadline");
    await expect(
      geocodeCandidates("Covered Bridge", HOI_AN, {
        alternateQueries: ["Chùa Cầu"],
        beforeAlternate: () => Promise.reject(deadline),
      }),
    ).rejects.toBe(deadline);
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
  });

  it("never logs either query", async () => {
    routeByQuery({}, photonDown);
    await geocodeCandidates("Secret Street 42", HOI_AN, { alternateQueries: ["Hidden Alley 7"] });
    const logged = [...infos.mock.calls, ...warns.mock.calls].flat().map(String).join("\n");
    expect(logged).not.toContain("Secret");
    expect(logged).not.toContain("Hidden");
  });
});

describe("Photon as the fallback: timeout and circuit breaker (plan 35 F-D2)", () => {
  it("waits 3 s for the fallback after LocationIQ answered, 5 s when Photon is the only source", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    expect(PHOTON_BACKED_TIMEOUT_MS).toBe(3_000);
    routeByQuery({}, reply(PHOTON_ONE));
    await geocodeCandidates("qxzvw", HOI_AN);
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([5_000, 3_000]); // LocationIQ, Photon

    timeout.mockClear();
    route(reply({ error: "Internal" }, 500), reply(PHOTON_ONE));
    await geocodeCandidates("qxzvw", HOI_AN);
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([5_000, 5_000]);
  });

  it("reports a failed fallback and, after two in a row, skips Photon for 60 s", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    expect(PHOTON_BREAKER).toEqual({ failures: 2, openMs: 60_000 });
    routeByQuery({}, photonDown);
    const onOutcome = vi.fn();
    const lookup = () => geocodeCandidates("qxzvw", HOI_AN, { onOutcome });

    await expect(lookup()).resolves.toEqual([]);
    await expect(lookup()).resolves.toEqual([]);
    expect(onOutcome).toHaveBeenLastCalledWith({
      source: "locationiq",
      alternate: null,
      photon: "failed",
    });
    expect(calledHosts().filter((host) => host === "photon.komoot.io")).toHaveLength(2);

    // Open: LocationIQ only, even though Photon would answer now.
    fetchMock.mockClear();
    routeByQuery({}, reply(PHOTON_ONE));
    await expect(lookup()).resolves.toEqual([]);
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
    expect(onOutcome).toHaveBeenLastCalledWith({
      source: "locationiq",
      alternate: null,
      photon: "skipped",
    });
    expect(geocodeLogs().at(-1)).toMatchObject({ source: "locationiq", photon: "skipped" });

    // After 60 s Photon is tried again; its success closes the breaker.
    vi.advanceTimersByTime(60_001);
    await expect(lookup()).resolves.toMatchObject([{ name: "Photon place" }]);
    routeByQuery({}, photonDown);
    await lookup();
    fetchMock.mockClear();
    await lookup();
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "photon.komoot.io"]);
  });

  it("a Photon success between two failures keeps the breaker closed", async () => {
    routeByQuery({}, photonDown);
    await geocodeCandidates("qxzvw", HOI_AN);
    routeByQuery({}, reply(PHOTON_ONE));
    await geocodeCandidates("qxzvw", HOI_AN);
    routeByQuery({}, photonDown);
    await geocodeCandidates("qxzvw", HOI_AN);
    fetchMock.mockClear();
    await geocodeCandidates("qxzvw", HOI_AN);
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "photon.komoot.io"]);
  });

  it("an open breaker never blocks Photon where it is the only source", async () => {
    routeByQuery({}, photonDown);
    await geocodeCandidates("qxzvw", HOI_AN);
    await geocodeCandidates("qxzvw", HOI_AN);

    // LocationIQ unavailable: Photon is the only source left.
    fetchMock.mockClear();
    route(reply({ error: "Internal" }, 500), reply(PHOTON_ONE));
    await expect(geocodeCandidates("qxzvw", HOI_AN)).resolves.toMatchObject([
      { name: "Photon place" },
    ]);
    expect(calledHosts()).toEqual(["eu1.locationiq.com", "photon.komoot.io"]);
  });
});

describe("suggestDestinations fallback to LocationIQ (plan 35 F-D4)", () => {
  const PHOTON_HANOI = {
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [105.8542, 21.0285] },
        properties: {
          name: "Hanoi",
          osm_key: "place",
          osm_value: "city",
          country: "Vietnam",
          countrycode: "VN",
        },
      },
    ],
  };

  function suggestLogs(): Array<Record<string, unknown>> {
    return (infos.mock.calls as unknown[][])
      .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
      .filter((line) => line.event === "destination_suggest");
  }

  it("uses Photon alone while Photon answers", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    route(reply(AUTOCOMPLETE_TOKY.body), reply(PHOTON_HANOI));
    await expect(suggestDestinations("Hano")).resolves.toMatchObject([{ name: "Hanoi" }]);
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
    // LocationIQ can answer instead, so Photon gets the shorter timeout.
    expect(timeout).toHaveBeenCalledWith(3_000);
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(suggestLogs()).toEqual([]);
  });

  it("asks LocationIQ autocomplete for English city and region names when Photon fails", async () => {
    route(reply(AUTOCOMPLETE_TOKY.body), photonDown);
    const suggestions = await suggestDestinations(" Toky ");
    expect(calledHosts()).toEqual(["photon.komoot.io", "eu1.locationiq.com"]);
    const url = new URL(String(fetchMock.mock.calls[1][0]));
    expect(url.pathname).toBe("/v1/autocomplete");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: "pk.test-key",
      q: "Toky",
      limit: "10",
      tag: "place:city,place:town,place:state,place:province,place:country,place:island,place:archipelago,natural:bay",
      "accept-language": "en",
      dedupe: "1",
    });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.length).toBeLessThanOrEqual(5);
    expect(suggestions[0]).toMatchObject({
      name: "Tokyo",
      label: "Tokyo · Japan",
      countryCode: "JP",
      kind: "region",
    });
    for (const suggestion of suggestions) expect(["region", "city"]).toContain(suggestion.kind);
    expect(consumeRateLimit).toHaveBeenCalledWith(
      { name: "geocode-locationiq-global-day" },
      "global",
    );
    expect(suggestLogs()).toEqual([
      {
        level: "info",
        event: "destination_suggest",
        source: "locationiq",
        reason: "photon_failed",
        durationMs: expect.any(Number),
      },
    ]);
  });

  it("goes straight to LocationIQ while the breaker is open", async () => {
    route(reply(AUTOCOMPLETE_TOKY.body), photonDown);
    await suggestDestinations("Toky");
    await suggestDestinations("Tokyo");
    fetchMock.mockClear();
    const suggestions = await suggestDestinations("Toky");
    expect(suggestions[0]).toMatchObject({ name: "Tokyo" });
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
    expect(suggestLogs().at(-1)).toMatchObject({ reason: "photon_skipped" });
  });

  it("answers an empty list when LocationIQ finds nothing", async () => {
    route(reply(NOT_FOUND.body, 404), photonDown);
    await expect(suggestDestinations("qxzvw")).resolves.toEqual([]);
  });

  it("is 503 GEOCODING_UNAVAILABLE when LocationIQ fails too or is over the day cap, and without a key", async () => {
    route(reply({ error: "Internal" }, 500), photonDown);
    await expect(suggestDestinations("Toky")).rejects.toMatchObject({
      code: "GEOCODING_UNAVAILABLE",
      status: 503,
    });

    resetPhotonBreaker();
    fetchMock.mockClear();
    route(reply(AUTOCOMPLETE_TOKY.body), photonDown);
    consumeRateLimit.mockResolvedValueOnce({ allowed: false, count: 4501, retryAfterSeconds: 9 });
    await expect(suggestDestinations("Toky")).rejects.toMatchObject({
      code: "GEOCODING_UNAVAILABLE",
    });
    expect(calledHosts()).toEqual(["photon.komoot.io"]);

    resetPhotonBreaker();
    fetchMock.mockClear();
    locationIqEnvironment.LOCATIONIQ_API_KEY = undefined;
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await expect(suggestDestinations("Toky")).rejects.toMatchObject({
      code: "GEOCODING_UNAVAILABLE",
    });
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
    expect(timeout).toHaveBeenCalledWith(5_000);
  });

  it("never logs the query or the key", async () => {
    route(reply(AUTOCOMPLETE_TOKY.body), photonDown);
    await suggestDestinations("secret-destination");
    const logged = [...infos.mock.calls, ...warns.mock.calls].flat().map(String).join("\n");
    expect(logged).toContain("destination_suggest");
    expect(logged).not.toContain("secret");
    expect(logged).not.toContain("pk.test-key");
  });
});

describe("searchPlaces fallback to LocationIQ (plan 41 L-D19)", () => {
  /** Tìm "Toky" trong chuyến đi mẫu. */
  const search = (query: Partial<Parameters<typeof searchPlaces>[2]> = {}) =>
    searchPlaces("user-1", "trip-1", { q: "Toky", ...query });

  it("uses Photon alone while Photon answers, even with an empty list", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    route(reply(AUTOCOMPLETE_TOKY.body), reply({ features: [] }));
    await expect(search()).resolves.toEqual({ results: [] });
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
    expect(timeout).toHaveBeenCalledWith(PHOTON_BACKED_TIMEOUT_MS);
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it("asks LocationIQ autocomplete near the trip when Photon fails, returning only the DTO fields", async () => {
    route(reply(AUTOCOMPLETE_TOKY.body), photonDown);
    const { results } = await search({ lat: 16.05, lon: 108.2 });
    expect(calledHosts()).toEqual(["photon.komoot.io", "eu1.locationiq.com"]);
    const url = new URL(String(fetchMock.mock.calls[1][0]));
    expect(url.pathname).toBe("/v1/autocomplete");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: "pk.test-key",
      q: "Toky",
      limit: "5",
      dedupe: "1",
      viewbox: "107.6,16.65,108.8,15.45",
      bounded: "0",
    });
    expect(results.length).toBeLessThanOrEqual(5);
    expect(results[0]).toEqual({
      name: "Tokyo",
      address: "Japan",
      latitude: 35.6768601,
      longitude: 139.7638947,
      category: "province",
    });
    expect(consumeRateLimit.mock.calls).toEqual([
      [{ name: "place-search-locationiq-global-day" }, "global"],
      [{ name: "geocode-locationiq-global-day" }, "global"],
    ]);
    const logs = (infos.mock.calls as unknown[][]).map(([line]) => String(line));
    expect(logs.map((line) => JSON.parse(line))).toEqual([
      {
        level: "info",
        event: "place_search",
        source: "locationiq",
        reason: "photon_failed",
        durationMs: expect.any(Number),
      },
    ]);
    expect(logs.join()).not.toContain("Toky");
  });

  it("goes straight to LocationIQ while the breaker is open", async () => {
    route(reply(AUTOCOMPLETE_TOKY.body), photonDown);
    await search();
    await search();
    fetchMock.mockClear();
    expect((await search()).results[0]).toMatchObject({ name: "Tokyo" });
    expect(calledHosts()).toEqual(["eu1.locationiq.com"]);
  });

  it("answers an empty list when LocationIQ finds nothing", async () => {
    route(reply(NOT_FOUND.body, 404), photonDown);
    await expect(search()).resolves.toEqual({ results: [] });
  });

  it("is 503 when LocationIQ fails too, over its own share of the cap, and without a key", async () => {
    const unavailable = { code: "GEOCODING_UNAVAILABLE", status: 503 };
    route(reply({ error: "Internal" }, 500), photonDown);
    await expect(search()).rejects.toMatchObject(unavailable);

    resetPhotonBreaker();
    fetchMock.mockClear();
    consumeRateLimit.mockClear();
    route(reply(AUTOCOMPLETE_TOKY.body), photonDown);
    consumeRateLimit.mockResolvedValueOnce({ allowed: false, count: 1501, retryAfterSeconds: 9 });
    await expect(search()).rejects.toMatchObject(unavailable);
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
    // Refused by its own share: the cap that plan drafts use is not touched.
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);

    resetPhotonBreaker();
    fetchMock.mockClear();
    locationIqEnvironment.LOCATIONIQ_API_KEY = undefined;
    await expect(search()).rejects.toMatchObject(unavailable);
    expect(calledHosts()).toEqual(["photon.komoot.io"]);
  });
});
