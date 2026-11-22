// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AiPlanDraft, PlanDraftRequest } from "@/modules/community/domain/plan-draft";
import { planDraftRequestSchema } from "@/modules/community/domain/plan-draft";
import { AppError } from "@/shared/http/errors";

const { geocodeCandidates, enforceRateLimits, consumeRateLimit } = vi.hoisted(() => ({
  geocodeCandidates: vi.fn(),
  enforceRateLimits: vi.fn(),
  consumeRateLimit: vi.fn(),
}));
vi.mock("@/modules/planning/server", () => ({ geocodeCandidates }));
// The route counts limits; the service must never count again (one count per request).
vi.mock("@/shared/http/rate-limit", () => ({ enforceRateLimits, consumeRateLimit }));

import {
  aiDraftFailedError,
  AiInvalidJsonError,
  aiUnavailableError,
  type AiProvider,
} from "@/modules/community/server/ai-client";
import {
  buildPlanDraftRetryMessage,
  buildPlanDraftUserMessage,
  planDraftJsonSchema,
  planDraftSystemPrompt,
} from "@/modules/community/server/plan-draft-prompt";
import {
  DRAFT_DEADLINE,
  GEOCODE_PACING,
  generatePlanDraft,
  PHOTON_ERROR_STREAK_LIMIT,
  streamPlanDraft,
  REGION_WITHOUT_EXTENT_FLOOR_KM,
} from "@/modules/community/server/plan-draft-service";

const NOTE = "secret-note: không ăn hải sản";
const REQUEST: PlanDraftRequest = planDraftRequestSchema.parse({
  destination: "Đà Lạt",
  days: 2,
  interests: ["nature", "food"],
  pace: "balanced",
  budget: "moderate",
  group: "friends",
  note: NOTE,
});

const CENTER = { latitude: 11.9402416, longitude: 108.4375758 };
/** Lâm Đồng's real Photon extent: half-diagonal ≈ 210 km, so the radius hits the 150 km ceiling. */
const PROVINCE_EXTENT = {
  west: 107.2061286,
  south: 9.3780225,
  east: 109.4019255,
  north: 12.8125186,
};

function item(name: string, overrides: Partial<AiPlanDraft["days"][number]["items"][number]> = {}) {
  return {
    name,
    searchQuery: `${name} q`,
    category: "sight",
    startTime: "09:00",
    durationMinutes: 60,
    reason: `reason for ${name}`,
    interests: ["nature" as const],
    ...overrides,
  };
}

function aiDraft(dayItems: string[][]): AiPlanDraft {
  return {
    title: "Generated title",
    summary: "Generated summary",
    days: dayItems.map((names, position) => ({
      dayIndex: position + 1,
      theme: `Theme ${position + 1}`,
      items: names.map((name) =>
        item(name, name.startsWith("food") ? { interests: ["food"] } : {}),
      ),
    })),
    tips: ["Generated tip"],
  };
}

type Place = { latitude: number; longitude: number } | null;
type Kind = "region" | "city" | "locality" | "other";

/** One Photon candidate as `geocodeCandidates` returns it. */
function candidate(
  point: NonNullable<Place>,
  overrides: { name?: string; kind?: Kind; extent?: typeof PROVINCE_EXTENT | null } = {},
) {
  return {
    name: "candidate",
    address: "candidate street",
    category: "attraction",
    extent: null,
    kind: "other" as Kind,
    ...point,
    ...overrides,
  };
}

/**
 * Destination lookup (no bias) → the Đà Lạt city candidate, or `destination` when it is a list;
 * stop lookups → `places[query]` (searchQuery or name): one point, a candidate list, or nothing.
 */
type Outcome = {
  source: string;
  alternate: "found" | "missed" | null;
  photon: "failed" | "skipped" | null;
};
type Options = {
  withinKm?: number;
  onSource?: (source: string) => void;
  alternateQueries?: string[];
  beforeAlternate?: () => Promise<void>;
  onOutcome?: (outcome: Outcome) => void;
};

/** The options plan-draft passes to every stop lookup (plan 34 §4.3, plan 35 §4.3). */
function stopOptions(withinKm: number, alternateQueries: unknown = expect.any(Array)) {
  return {
    withinKm,
    onSource: expect.any(Function),
    alternateQueries,
    beforeAlternate: expect.any(Function),
    onOutcome: expect.any(Function),
  };
}

function photon(
  places: Record<string, Place | ReturnType<typeof candidate>[]>,
  destination: { extent: typeof PROVINCE_EXTENT | null } | ReturnType<typeof candidate>[] | null = {
    extent: null,
  },
) {
  geocodeCandidates.mockImplementation(async (query: string, bias?: unknown, options?: Options) => {
    // Stops answered by LocationIQ, the destination by the Photon fallback (log counts).
    options?.onSource?.(bias ? "locationiq" : "photon_fallback");
    if (!bias) {
      if (Array.isArray(destination)) return destination;
      return destination && query === REQUEST.destination
        ? [candidate(CENTER, { name: "Đà Lạt", kind: "city", ...destination })]
        : [];
    }
    const place = places[query];
    if (!place) return [];
    if (Array.isArray(place)) return place;
    return [{ ...candidate(place, { name: query }), address: `${query} street` }];
  });
}

/** `count` km north of the centre (1° latitude ≈ 111.19 km). */
function north(km: number): NonNullable<Place> {
  return { latitude: CENTER.latitude + km / 111.19, longitude: CENTER.longitude };
}

/** What `geocodeCandidates` throws when Photon is down. */
function unavailable(): AppError {
  return new AppError({
    code: "GEOCODING_UNAVAILABLE",
    message: "Place search is temporarily unavailable.",
    status: 503,
  });
}

function provider(
  ...replies: Array<unknown | Error>
): AiProvider & { generateJson: ReturnType<typeof vi.fn> } {
  const generateJson = vi.fn();
  for (const reply of replies) {
    if (reply instanceof Error) generateJson.mockRejectedValueOnce(reply);
    else generateJson.mockResolvedValueOnce(reply);
  }
  return { generateJson, streamChat: vi.fn() };
}

let consoleSpies: Array<{ mock: { calls: unknown[][] } }>;

function loggedLines(): string[] {
  return consoleSpies.flatMap((spy) => spy.mock.calls.map((call) => call.map(String).join(" ")));
}

beforeEach(() => {
  GEOCODE_PACING.intervalMs = 0;
  DRAFT_DEADLINE.ms = 270_000;
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => undefined),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  geocodeCandidates.mockReset();
  enforceRateLimits.mockReset();
  consumeRateLimit.mockReset();
});

describe("geocoder pacing (plan 34 E-D7)", () => {
  it("starts lookups at least 550 ms apart in production: under LocationIQ's 2 requests/second", async () => {
    vi.resetModules();
    const fresh = await import("@/modules/community/server/plan-draft-service");
    expect(fresh.GEOCODE_PACING.intervalMs).toBe(550);
  });
});

describe("generatePlanDraft — success", () => {
  it("geocodes the destination, calls the provider once and returns the draft DTO", async () => {
    photon({ "a q": north(1), "b q": north(2), "food q": north(3), "c q": north(4) });
    const ai = provider(
      aiDraft([
        ["a", "b"],
        ["food", "c"],
      ]),
    );

    const draft = await generatePlanDraft("user-1", REQUEST, ai);

    expect(ai.generateJson).toHaveBeenCalledTimes(1);
    expect(ai.generateJson).toHaveBeenCalledWith(
      planDraftSystemPrompt(),
      buildPlanDraftUserMessage(REQUEST),
      planDraftJsonSchema(),
    );
    expect(geocodeCandidates).toHaveBeenNthCalledWith(1, "Đà Lạt", undefined, {
      onSource: expect.any(Function),
    });
    expect(geocodeCandidates).toHaveBeenCalledWith("a q", CENTER, stopOptions(expect.any(Number)));
    expect(geocodeCandidates).toHaveBeenCalledTimes(5);
    expect(draft).toMatchObject({
      title: "Generated title",
      destination: "Đà Lạt",
      durationDays: 2,
      dropped: [],
      emptyDays: [],
      interestCoverage: { nature: 3, food: 1 },
    });
    expect(Number.isNaN(Date.parse(draft.generatedAt))).toBe(false);
    expect(draft.snapshot.places.map((place) => place.key)).toEqual([
      "place_1",
      "place_2",
      "place_3",
      "place_4",
    ]);
    expect(draft.snapshot.places[0]).toMatchObject({ name: "a", address: "a q street" });
    expect(draft.snapshot.days.map((day) => day.items.map((entry) => entry.order))).toEqual([
      [0, 1],
      [0, 1],
    ]);
    expect(enforceRateLimits).not.toHaveBeenCalled();
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it("sends Photon one request at a time, starts at least the pacing interval apart", async () => {
    GEOCODE_PACING.intervalMs = 25;
    let inFlight = 0;
    let peak = 0;
    const starts: number[] = [];
    geocodeCandidates.mockImplementation(async (query: string, bias?: unknown) => {
      starts.push(performance.now());
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight -= 1;
      if (!bias) return [candidate(CENTER, { kind: "city" })];
      return [candidate(north(1), { name: query })];
    });
    await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(
        aiDraft([
          ["a", "b", "c", "d"],
          ["e", "f", "g", "h"],
        ]),
      ),
    );
    expect(peak).toBe(1);
    // Destination + 8 stops; every gap includes the interval (timers may fire up to ~1 ms early).
    expect(starts).toHaveLength(9);
    const gaps = starts.slice(1).map((start, index) => start - starts[index]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(23);
  });
});

describe("generatePlanDraft — draft deadline (V1 m1)", () => {
  it("stops geocoding with 503 GEOCODING_UNAVAILABLE once the deadline would be passed", async () => {
    GEOCODE_PACING.intervalMs = 20;
    DRAFT_DEADLINE.ms = 30;
    photon({ "a q": north(1), "b q": north(2), "c q": north(3) });
    await expect(
      generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b"], ["c"]]))),
    ).rejects.toMatchObject({ code: "GEOCODING_UNAVAILABLE", status: 503 });
    // Destination at ~0 ms and the first stop at ~20 ms start; the next would start after 30 ms.
    expect(geocodeCandidates.mock.calls.length).toBeLessThan(4);
  });
});

describe("generatePlanDraft — destination and places", () => {
  it("DESTINATION_NOT_FOUND (422) without any provider call", async () => {
    photon({}, null);
    const ai = provider(aiDraft([["a"], ["b"]]));
    await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toMatchObject({
      code: "DESTINATION_NOT_FOUND",
      status: 422,
    });
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(geocodeCandidates).toHaveBeenCalledTimes(1);
  });

  it("missing AI_API_KEY fails with 503 before Photon when no provider is passed", async () => {
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("AI_PROVIDER", "");
    await expect(generatePlanDraft("user-1", REQUEST)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
      status: 503,
    });
    expect(geocodeCandidates).not.toHaveBeenCalled();
  });

  it("one geocodeCandidates call per stop by searchQuery, with the local name as its second query (plan 35 F-D1); drops NOT_FOUND and TOO_FAR", async () => {
    photon({
      "a q": north(1),
      "b q": north(2),
      "c q": null,
      "food q": north(95), // beyond the 80 km floor (plan 35 F-D10)
      "d q": north(3),
    });
    const draft = await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(
        aiDraft([
          ["a", "b", "c"],
          ["food", "d"],
        ]),
      ),
    );
    // Destination, then exactly one request per stop.
    expect(geocodeCandidates.mock.calls.map(([query]) => query)).toEqual([
      "Đà Lạt",
      "a q",
      "b q",
      "c q",
      "food q",
      "d q",
    ]);
    // The second query is geocodeCandidates' to send: the stop's name with the user's destination.
    expect(geocodeCandidates.mock.calls.slice(1).map(([, , options]) => options)).toEqual(
      ["a", "b", "c", "food", "d"].map((name) => stopOptions(80, [`${name}, Đà Lạt`, name])),
    );
    expect(draft.dropped).toEqual([
      { dayIndex: 1, name: "c", reason: "NOT_FOUND" },
      { dayIndex: 2, name: "food", reason: "TOO_FAR" },
    ]);
    expect(draft.snapshot.days[0].items).toHaveLength(2);
    expect(draft.interestCoverage).toEqual({ nature: 3, food: 0 });
  });

  it("radius: 80 km floor without extent, wider with the destination's extent", async () => {
    const places = { "a q": north(1), "b q": north(2), "far q": north(100) };
    const ai = () => provider(aiDraft([["a", "far"], ["b"]]));

    photon(places, { extent: null });
    const withoutExtent = await generatePlanDraft("user-1", REQUEST, ai());
    expect(withoutExtent.dropped).toEqual([{ dayIndex: 1, name: "far", reason: "TOO_FAR" }]);

    photon(places, { extent: PROVINCE_EXTENT });
    const withExtent = await generatePlanDraft("user-1", REQUEST, ai());
    expect(withExtent.dropped).toEqual([]);
    expect(withExtent.snapshot.places.map((place) => place.name)).toContain("far");

    photon({ ...places, "far q": north(160) }, { extent: PROVINCE_EXTENT });
    const beyondCeiling = await generatePlanDraft("user-1", REQUEST, ai());
    expect(beyondCeiling.dropped).toEqual([{ dayIndex: 1, name: "far", reason: "TOO_FAR" }]);
  });

  it("a day whose stops were all dropped stays empty and is listed in emptyDays (200)", async () => {
    photon({ "a q": north(1), "b q": north(2), "c q": north(3), "d q": north(4) });
    const draft = await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(
        aiDraft([
          ["a", "b", "c", "d"],
          ["x", "y"],
        ]),
      ),
    );
    expect(draft.emptyDays).toEqual([2]);
    expect(draft.snapshot.days[1]).toEqual({ dayIndex: 2, notes: "Theme 2", items: [] });
  });

  it("one stop of four kept is still a draft, with the other three listed (plan 35 F-D5)", async () => {
    photon({ "a q": north(1) });
    const ai = provider(aiDraft([["a", "b", "c"], ["d"]]));
    const draft = await generatePlanDraft("user-1", REQUEST, ai);
    expect(draft.snapshot.days.map((day) => day.items.length)).toEqual([1, 0]);
    expect(draft.dropped).toEqual([
      { dayIndex: 1, name: "b", reason: "NOT_FOUND" },
      { dayIndex: 1, name: "c", reason: "NOT_FOUND" },
      { dayIndex: 2, name: "d", reason: "NOT_FOUND" },
    ]);
    expect(draft.emptyDays).toEqual([2]);
    expect(JSON.parse(loggedLines()[0])).toMatchObject({ outcome: "OK", keptItems: 1 });
  });

  it("no stop kept is 502 AI_DRAFT_FAILED", async () => {
    photon({});
    const ai = provider(aiDraft([["a", "b", "c"], ["d"]]));
    await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toMatchObject({
      code: "AI_DRAFT_FAILED",
      status: 502,
    });
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
  });

  it("a stop whose local name does not repeat the destination gets it appended; one that has it does not", async () => {
    photon({ "Chợ Đà Lạt q": north(1), "Thác Datanla q": north(2) });
    await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(aiDraft([["Chợ Đà Lạt"], ["Thác Datanla"]])),
    );
    expect(
      geocodeCandidates.mock.calls.slice(1).map(([, , options]) => options.alternateQueries),
    ).toEqual([
      ["Chợ Đà Lạt", "Chợ Đà Lạt"],
      ["Thác Datanla, Đà Lạt", "Thác Datanla"],
    ]);
  });

  it("Photon failing on the destination lookup is 503 GEOCODING_UNAVAILABLE, no AI call (A-D9)", async () => {
    const failure = unavailable();
    geocodeCandidates.mockRejectedValue(failure);
    const ai = provider(aiDraft([["a"], ["b"]]));
    await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toBe(failure);
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(geocodeCandidates).toHaveBeenCalledTimes(1);
  });
});

describe("generatePlanDraft — Photon failing on stops (A-D9)", () => {
  /** Destination → Đà Lạt; stops in `failing` throw like Photon down; others are 1 km north. */
  function photonFailingOn(...failing: string[]) {
    geocodeCandidates.mockImplementation(async (query: string, bias?: unknown) => {
      if (!bias) return [candidate(CENTER, { name: "Đà Lạt", kind: "city" })];
      if (failing.includes(query)) throw unavailable();
      return [candidate(north(1), { name: query })];
    });
  }

  it("drops only the failed stop as NOT_FOUND, keeps looking up the rest and returns the draft", async () => {
    photonFailingOn("b q");
    const draft = await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(aiDraft([["a", "b", "c"], ["d"]])),
    );
    expect(draft.dropped).toEqual([{ dayIndex: 1, name: "b", reason: "NOT_FOUND" }]);
    expect(draft.snapshot.days.map((day) => day.items.length)).toEqual([2, 1]);
    // Destination + 4 stops: the failure did not stop the loop or retry the stop.
    expect(geocodeCandidates).toHaveBeenCalledTimes(5);
    const log = JSON.parse(loggedLines()[0]);
    expect(log).toMatchObject({
      outcome: "OK",
      proposedItems: 4,
      keptItems: 3,
      droppedNotFound: 1,
      droppedPhotonError: 1,
    });
  });

  it("keeps the pacing interval around a failed lookup", async () => {
    GEOCODE_PACING.intervalMs = 20;
    const starts: number[] = [];
    geocodeCandidates.mockImplementation(async (query: string, bias?: unknown) => {
      starts.push(performance.now());
      if (!bias) return [candidate(CENTER, { kind: "city" })];
      if (query === "a q") throw unavailable();
      return [candidate(north(1), { name: query })];
    });
    await generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b"], ["c"]])));
    expect(starts).toHaveLength(4);
    const gaps = starts.slice(1).map((start, index) => start - starts[index]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(18);
  });

  /** Destination → Đà Lạt; each stop query → "error" (Photon down), "none" (no match) or found. */
  function photonScript(outcomes: Record<string, "error" | "none">) {
    geocodeCandidates.mockImplementation(async (query: string, bias?: unknown) => {
      if (!bias) return [candidate(CENTER, { name: "Đà Lạt", kind: "city" })];
      if (outcomes[query] === "error") throw unavailable();
      if (outcomes[query] === "none") return [];
      return [candidate(north(1), { name: query })];
    });
  }

  it("Photon outage: stops after 3 failures in a row, skips the rest and answers 503 fast", async () => {
    expect(PHOTON_ERROR_STREAK_LIMIT).toBe(3);
    photonFailingOn("a q", "b q", "c q", "d q", "e q", "f q", "g q", "h q");
    const ai = provider(
      aiDraft([
        ["a", "b", "c", "d"],
        ["e", "f", "g", "h"],
      ]),
    );
    await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toMatchObject({
      code: "GEOCODING_UNAVAILABLE",
      status: 503,
      message: "Map search is unavailable, so too few places could be checked.",
    });
    // Destination + 3 failed stops; the 5 other stops never go through the pacer or Photon.
    expect(geocodeCandidates.mock.calls.map(([query]) => query)).toEqual([
      "Đà Lạt",
      "a q",
      "b q",
      "c q",
    ]);
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
    expect(JSON.parse(loggedLines()[0])).toMatchObject({
      outcome: "GEOCODING_UNAVAILABLE",
      proposedItems: 8,
      keptItems: 0,
      droppedNotFound: 8,
      droppedPhotonError: 3,
      skippedAfterPhotonErrors: 5,
    });
  });

  it("a successful lookup resets the streak; mixed failures still return the draft", async () => {
    photonFailingOn("a q", "b q", "d q", "e q");
    const draft = await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(
        aiDraft([
          ["a", "b", "c", "d"],
          ["e", "f", "g", "h"],
        ]),
      ),
    );
    // Never 3 failures in a row: every stop is looked up once.
    expect(geocodeCandidates).toHaveBeenCalledTimes(9);
    expect(draft.dropped.map((stop) => stop.name)).toEqual(["a", "b", "d", "e"]);
    expect(draft.snapshot.days.map((day) => day.items.length)).toEqual([1, 3]);
    expect(JSON.parse(loggedLines()[0])).toMatchObject({
      outcome: "OK",
      keptItems: 4,
      droppedPhotonError: 4,
      skippedAfterPhotonErrors: 0,
    });
  });

  it("no stop kept with at least one stop lost to Photon is 503 GEOCODING_UNAVAILABLE", async () => {
    photonScript({ "a q": "error", "b q": "none", "c q": "none", "d q": "none" });
    await expect(
      generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b", "c"], ["d"]]))),
    ).rejects.toMatchObject({ code: "GEOCODING_UNAVAILABLE", status: 503 });
    expect(geocodeCandidates).toHaveBeenCalledTimes(5);
    expect(JSON.parse(loggedLines()[0])).toMatchObject({
      outcome: "GEOCODING_UNAVAILABLE",
      keptItems: 0,
      droppedPhotonError: 1,
    });
  });

  it("no stop kept without any Photon error stays 502 AI_DRAFT_FAILED", async () => {
    photonScript({ "a q": "none", "b q": "none", "c q": "none", "d q": "none" });
    await expect(
      generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b", "c"], ["d"]]))),
    ).rejects.toMatchObject({ code: "AI_DRAFT_FAILED", status: 502 });
    expect(JSON.parse(loggedLines()[0])).toMatchObject({
      outcome: "TOO_FEW_PLACES",
      keptItems: 0,
      droppedPhotonError: 0,
      skippedAfterPhotonErrors: 0,
    });
  });

  it("one stop lost to Photon and one kept is a draft, not 503 (plan 35 F-D5)", async () => {
    photonScript({ "a q": "error", "b q": "none", "c q": "none" });
    const draft = await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(aiDraft([["a", "b", "c"], ["d"]])),
    );
    expect(draft.snapshot.days.map((day) => day.items.length)).toEqual([0, 1]);
    expect(JSON.parse(loggedLines()[0])).toMatchObject({ outcome: "OK", droppedPhotonError: 1 });
  });

  it("the deadline still fails the draft with 503 while lookups keep failing", async () => {
    GEOCODE_PACING.intervalMs = 20;
    DRAFT_DEADLINE.ms = 50;
    // Alternating, so the error streak never cuts the lookups short before the deadline.
    photonFailingOn("a q", "c q", "e q");
    await expect(
      generatePlanDraft(
        "user-1",
        REQUEST,
        provider(
          aiDraft([
            ["a", "b", "c"],
            ["d", "e", "f"],
          ]),
        ),
      ),
    ).rejects.toMatchObject({
      code: "GEOCODING_UNAVAILABLE",
      status: 503,
      message: "Checking places on the map took too long.",
    });
    expect(geocodeCandidates.mock.calls.length).toBeLessThan(7);
  });

  describe("the Photon fallback after LocationIQ (plan 35 F-D2, F-D3, F-D7)", () => {
    /**
     * Destination → Đà Lạt. Each stop reports `outcomes[query]` through `onOutcome` and finds
     * nothing, except a name-found stop, which is 1 km north.
     */
    function fallbackScript(outcomes: Record<string, Omit<Outcome, "source">>) {
      geocodeCandidates.mockImplementation(
        async (query: string, bias?: unknown, options?: Options) => {
          if (!bias) return [candidate(CENTER, { name: "Đà Lạt", kind: "city" })];
          const outcome = outcomes[query] ?? { alternate: null, photon: null };
          options?.onSource?.("locationiq");
          options?.onOutcome?.({ source: "locationiq", ...outcome });
          return outcome.alternate === "found" ? [candidate(north(1), { name: query })] : [];
        },
      );
    }

    it("no stop kept while the Photon fallback failed or was skipped is 503, not a failed AI draft", async () => {
      fallbackScript({
        "a q": { alternate: "missed", photon: "failed" },
        "b q": { alternate: "missed", photon: "failed" },
        "c q": { alternate: "missed", photon: "skipped" },
      });
      await expect(
        generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b"], ["c"]]))),
      ).rejects.toMatchObject({
        code: "GEOCODING_UNAVAILABLE",
        status: 503,
        message: "Map search is unavailable, so too few places could be checked.",
      });
      expect(JSON.parse(loggedLines()[0])).toMatchObject({
        outcome: "GEOCODING_UNAVAILABLE",
        keptItems: 0,
        droppedPhotonError: 0,
        nameLookups: 3,
        nameFound: 0,
        photonFailed: 2,
        photonSkipped: 1,
      });
    });

    it("counts the stops the local name found, and returns them", async () => {
      fallbackScript({
        "a q": { alternate: "found", photon: null },
        "b q": { alternate: "missed", photon: "skipped" },
        "c q": { alternate: "found", photon: null },
      });
      const draft = await generatePlanDraft(
        "user-1",
        REQUEST,
        provider(aiDraft([["a", "b"], ["c"]])),
      );
      expect(draft.snapshot.days.map((day) => day.items.length)).toEqual([1, 1]);
      expect(draft.dropped).toEqual([{ dayIndex: 1, name: "b", reason: "NOT_FOUND" }]);
      expect(JSON.parse(loggedLines()[0])).toMatchObject({
        outcome: "OK",
        nameLookups: 3,
        nameFound: 2,
        photonFailed: 0,
        photonSkipped: 1,
      });
    });

    it("the second query waits for its own pacer slot", async () => {
      GEOCODE_PACING.intervalMs = 25;
      const requests: number[] = [];
      geocodeCandidates.mockImplementation(
        async (query: string, bias?: unknown, options?: Options) => {
          requests.push(performance.now());
          if (!bias) return [candidate(CENTER, { kind: "city" })];
          await options?.beforeAlternate?.();
          requests.push(performance.now());
          return [candidate(north(1), { name: query })];
        },
      );
      await generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b"], ["c"]])));
      // Destination, then two requests for each of the three stops.
      expect(requests).toHaveLength(7);
      const gaps = requests.slice(1).map((start, index) => start - requests[index]!);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(23);
    });

    it("the deadline reached while waiting for the second query fails the draft; the stop does not absorb it", async () => {
      GEOCODE_PACING.intervalMs = 20;
      DRAFT_DEADLINE.ms = 30;
      geocodeCandidates.mockImplementation(
        async (query: string, bias?: unknown, options?: Options) => {
          if (!bias) return [candidate(CENTER, { kind: "city" })];
          // Destination at ~0 ms, this stop at ~20 ms; the second query would start at ~40 ms.
          await options?.beforeAlternate?.();
          return [candidate(north(1), { name: query })];
        },
      );
      await expect(
        generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b"], ["c"]]))),
      ).rejects.toMatchObject({
        code: "GEOCODING_UNAVAILABLE",
        status: 503,
        message: "Checking places on the map took too long.",
      });
      expect(geocodeCandidates).toHaveBeenCalledTimes(2);
      expect(JSON.parse(loggedLines()[0])).toMatchObject({ droppedPhotonError: 0 });
    });
  });

  it("does not absorb errors that are not Photon failures", async () => {
    const bug = new TypeError("bad config");
    geocodeCandidates.mockImplementation(async (_query: string, bias?: unknown) => {
      if (!bias) return [candidate(CENTER, { kind: "city" })];
      throw bug;
    });
    await expect(
      generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a"], ["b"]]))),
    ).rejects.toBe(bug);
    expect(geocodeCandidates).toHaveBeenCalledTimes(2);
  });
});

describe("generatePlanDraft — picked destination (wave A, destinationPlace)", () => {
  const HA_GIANG = { latitude: 22.734, longitude: 105.003 };

  function picked(
    destination: string,
    place: Partial<NonNullable<PlanDraftRequest["destinationPlace"]>> = {},
  ): PlanDraftRequest {
    return planDraftRequestSchema.parse({
      ...REQUEST,
      destination,
      destinationPlace: {
        name: "Tỉnh Hà Giang",
        countryCode: "VN",
        ...HA_GIANG,
        extent: null,
        kind: "region",
        ...place,
      },
    });
  }

  /** `km` north of Hà Giang. */
  function northOfHaGiang(km: number) {
    return { latitude: HA_GIANG.latitude + km / 111.19, longitude: HA_GIANG.longitude };
  }

  it("makes no destination lookup, biases stops to the pick and shows the user's text", async () => {
    photon(
      { "a q": northOfHaGiang(1), "b q": northOfHaGiang(120), "far q": northOfHaGiang(160) },
      null, // a destination lookup would find nothing (422)
    );
    const ai = provider(aiDraft([["a", "b"], ["far"]]));
    const draft = await generatePlanDraft("user-1", picked("Hà Giang"), ai);

    // Only the three stop lookups, each biased to the picked centre.
    // A picked region without extent gets the 150 km floor: it is also the stops' radius.
    expect(geocodeCandidates.mock.calls).toEqual([
      ["a q", HA_GIANG, stopOptions(150)],
      ["b q", HA_GIANG, stopOptions(150)],
      ["far q", HA_GIANG, stopOptions(150)],
    ]);
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
    expect(draft.destination).toBe("Hà Giang");
    // A picked region without extent gets the 150 km floor, as from the lookup.
    expect(draft.dropped).toEqual([{ dayIndex: 2, name: "far", reason: "TOO_FAR" }]);
    expect(JSON.parse(loggedLines()[0])).toMatchObject({
      outcome: "OK",
      destinationPicked: true,
      destinationHasExtent: false,
    });
  });

  it("uses the picked extent for the radius; a picked city without extent keeps the 80 km floor", async () => {
    const places = { "a q": north(1), "far q": north(100) };
    const ai = () => provider(aiDraft([["a"], ["far"]]));
    const center = { latitude: CENTER.latitude, longitude: CENTER.longitude };

    photon(places, null);
    const city = await generatePlanDraft(
      "user-1",
      picked("Đà Lạt", { name: "Đà Lạt", ...center, kind: "city" }),
      ai(),
    );
    expect(city.dropped).toEqual([{ dayIndex: 2, name: "far", reason: "TOO_FAR" }]);

    photon(places, null);
    const province = await generatePlanDraft(
      "user-1",
      picked("Lâm Đồng", { name: "Lâm Đồng", ...center, extent: PROVINCE_EXTENT }),
      ai(),
    );
    expect(province.dropped).toEqual([]);
    expect(geocodeCandidates).not.toHaveBeenCalledWith("Lâm Đồng");
  });

  it("with a pick, Photon failing on some stops still returns the draft", async () => {
    geocodeCandidates.mockImplementation(async (query: string, bias?: unknown) => {
      if (!bias) throw new Error("no destination lookup expected");
      if (query === "a q") throw unavailable();
      return [candidate(northOfHaGiang(1), { name: query })];
    });
    const draft = await generatePlanDraft(
      "user-1",
      picked("Hà Giang"),
      provider(aiDraft([["a", "b"], ["c"]])),
    );
    expect(draft.dropped).toEqual([{ dayIndex: 1, name: "a", reason: "NOT_FOUND" }]);
    expect(geocodeCandidates).toHaveBeenCalledTimes(3);
  });
});

describe("generatePlanDraft — candidates (plan 29 §10, E1 run 2)", () => {
  const BANGKOK = { latitude: 13.752, longitude: 100.494 };
  const JAWA_VILLAGE = { latitude: -7.335, longitude: 110.659 };
  const BANGKOK_EXTENT = { west: 100.33, south: 13.49, east: 100.94, north: 13.96 };
  const HA_GIANG = { latitude: 22.734, longitude: 105.003 };

  /** `km` north of `from` (1° latitude ≈ 111.19 km). */
  function northOf(from: { latitude: number; longitude: number }, km: number) {
    return { latitude: from.latitude + km / 111.19, longitude: from.longitude };
  }

  function request(destination: string): PlanDraftRequest {
    return planDraftRequestSchema.parse({ ...REQUEST, destination });
  }

  it("Bangkok: skips the village listed first and picks the city with an extent", async () => {
    photon({ "a q": northOf(BANGKOK, 2), "b q": northOf(BANGKOK, 5) }, [
      candidate(JAWA_VILLAGE, { name: "Bangkok", kind: "locality" }),
      candidate({ latitude: -7.62, longitude: 112.35 }, { name: "Bangkok", kind: "locality" }),
      candidate(BANGKOK, { name: "กรุงเทพมหานคร", kind: "city", extent: BANGKOK_EXTENT }),
      candidate({ latitude: 13.739, longitude: 100.517 }, { name: "Bangkok", kind: "other" }),
    ]);
    const draft = await generatePlanDraft(
      "user-1",
      request("Bangkok"),
      provider(aiDraft([["a"], ["b"]])),
    );
    expect(draft.dropped).toEqual([]);
    expect(draft.snapshot.places).toHaveLength(2);
    expect(geocodeCandidates).toHaveBeenCalledWith("a q", BANGKOK, stopOptions(expect.any(Number)));
    // Shown as the user typed it, not the geocoder's local name.
    expect(draft.destination).toBe("Bangkok");
  });

  it("without any area that has an extent: the first region or city, else the first candidate", async () => {
    const stops = { "a q": northOf(HA_GIANG, 1), "b q": northOf(HA_GIANG, 2) };
    photon(stops, [
      candidate(BANGKOK, { kind: "other", extent: BANGKOK_EXTENT }),
      candidate(HA_GIANG, { name: "Hà Giang", kind: "region" }),
    ]);
    await generatePlanDraft("user-1", request("Ha Giang"), provider(aiDraft([["a"], ["b"]])));
    expect(geocodeCandidates).toHaveBeenCalledWith("a q", HA_GIANG, stopOptions(150));

    geocodeCandidates.mockClear();
    photon({ "a q": northOf(BANGKOK, 1), "b q": northOf(BANGKOK, 2) }, [
      candidate(BANGKOK, { kind: "other" }),
      candidate(HA_GIANG, { kind: "locality" }),
    ]);
    await generatePlanDraft("user-1", request("Somewhere"), provider(aiDraft([["a"], ["b"]])));
    expect(geocodeCandidates).toHaveBeenCalledWith("a q", BANGKOK, stopOptions(expect.any(Number)));
  });

  it("a region without an extent gets the 150 km floor; a city without one keeps the 80 km floor", async () => {
    expect(REGION_WITHOUT_EXTENT_FLOOR_KM).toBe(150);
    const places = {
      "a q": northOf(HA_GIANG, 1),
      "b q": northOf(HA_GIANG, 120), // e.g. a far corner of the province
      "far q": northOf(HA_GIANG, 160),
    };
    const ai = () =>
      provider(
        aiDraft([
          ["a", "b"],
          ["far", "a"],
        ]),
      );

    photon(places, [candidate(HA_GIANG, { name: "Hà Giang", kind: "region" })]);
    const region = await generatePlanDraft("user-1", request("Ha Giang"), ai());
    expect(region.dropped).toEqual([{ dayIndex: 2, name: "far", reason: "TOO_FAR" }]);

    photon(places, [candidate(HA_GIANG, { name: "Hà Giang", kind: "city" })]);
    const city = await generatePlanDraft("user-1", request("Ha Giang"), ai());
    expect(city.dropped).toEqual([
      { dayIndex: 1, name: "b", reason: "TOO_FAR" },
      { dayIndex: 2, name: "far", reason: "TOO_FAR" },
    ]);
  });

  it("uses the widest extent among the areas that contain the chosen destination (plan 35 F-D9)", async () => {
    const CITY_EXTENT = { west: 108.38, south: 11.9, east: 108.5, north: 11.99 };
    const ELSEWHERE = { west: 100, south: 0, east: 104, north: 5 };
    const ai = () => provider(aiDraft([["a"], ["b"]]));
    // Like "Hà Giang": the city first (80 km floor), its province second (150 km ceiling).
    photon({ "a q": north(1), "b q": north(100) }, [
      candidate(CENTER, { name: "Thành phố", kind: "city", extent: CITY_EXTENT }),
      candidate(north(10), { name: "Tỉnh", kind: "region", extent: PROVINCE_EXTENT }),
    ]);
    const wide = await generatePlanDraft("user-1", REQUEST, ai());
    expect(wide.dropped).toEqual([]);
    expect(geocodeCandidates).toHaveBeenCalledWith("b q", CENTER, stopOptions(150));

    // A region that does not contain the destination, and a POI that does, change nothing.
    geocodeCandidates.mockReset();
    photon({ "a q": north(1), "b q": north(100) }, [
      candidate(CENTER, { name: "Thành phố", kind: "city", extent: CITY_EXTENT }),
      candidate(north(10), { name: "Nơi khác", kind: "region", extent: ELSEWHERE }),
      candidate(north(10), { name: "POI", kind: "other", extent: PROVINCE_EXTENT }),
    ]);
    const narrow = await generatePlanDraft("user-1", REQUEST, ai());
    expect(narrow.dropped).toEqual([{ dayIndex: 2, name: "b", reason: "TOO_FAR" }]);
    expect(geocodeCandidates).toHaveBeenCalledWith("b q", CENTER, stopOptions(80));
  });

  it("takes the first stop candidate inside the radius", async () => {
    photon({
      "a q": [
        candidate({ latitude: 21.03, longitude: 105.85 }, { name: "far one" }),
        candidate({ latitude: 21.04, longitude: 105.84 }, { name: "far two" }),
        candidate(north(1), { name: "inside" }),
        candidate(north(2), { name: "also inside" }),
      ],
      "b q": north(2),
    });
    const draft = await generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a"], ["b"]])));
    expect(draft.dropped).toEqual([]);
    expect(draft.snapshot.places[0]).toMatchObject({ name: "a", ...north(1) });
    expect(geocodeCandidates).not.toHaveBeenCalledWith("a", CENTER);
  });

  it("all candidates far: reports TOO_FAR with the first candidate, without a name lookup", async () => {
    photon({
      "a q": [
        candidate({ latitude: 21.03, longitude: 105.85 }),
        candidate({ latitude: 21.04, longitude: 105.84 }),
      ],
      a: north(3), // a name lookup (dropped by A-D10) would have rescued it
      "b q": north(1),
      "c q": north(2),
    });
    const draft = await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(aiDraft([["a", "b"], ["c"]])),
    );
    expect(geocodeCandidates).not.toHaveBeenCalledWith("a", CENTER);
    expect(geocodeCandidates).toHaveBeenCalledTimes(4);
    expect(draft.dropped).toEqual([{ dayIndex: 1, name: "a", reason: "TOO_FAR" }]);
  });

  it("shows the user's destination text, not the geocoder's local name", async () => {
    const TOKYO = { latitude: 35.6769, longitude: 139.7639 };
    photon({ "a q": northOf(TOKYO, 1), "b q": northOf(TOKYO, 2) }, [
      candidate(TOKYO, { name: "東京都", kind: "region", extent: null }),
    ]);
    const ai = aiDraft([["a"], ["b"]]);
    ai.title = "";
    const draft = await generatePlanDraft("user-1", request("  Tokyo "), provider(ai));
    expect(draft.destination).toBe("Tokyo");
    expect(draft.title).toBe("2 ngày ở Tokyo");
  });
});

describe("generatePlanDraft — retry (plan §5.2)", () => {
  const good = aiDraft([["a"], ["b"]]);
  const places = { "a q": north(1), "b q": north(2) };

  it("invalid JSON, then a valid reply: 200 after exactly 2 calls, retry carries the issue", async () => {
    photon(places);
    const ai = provider(new AiInvalidJsonError("(root): the reply was empty."), good);
    const draft = await generatePlanDraft("user-1", REQUEST, ai);
    expect(draft.durationDays).toBe(2);
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(ai.generateJson.mock.calls[1]).toEqual([
      planDraftSystemPrompt(),
      buildPlanDraftRetryMessage(REQUEST, "(root): the reply was empty."),
      planDraftJsonSchema(),
    ]);
    expect(enforceRateLimits).not.toHaveBeenCalled();
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it("a schema failure (wrong day count), then a valid reply: the zod issue goes into the retry", async () => {
    photon(places);
    const ai = provider(aiDraft([["a"]]), good);
    await expect(generatePlanDraft("user-1", REQUEST, ai)).resolves.toMatchObject({
      durationDays: 2,
    });
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(ai.generateJson.mock.calls[1][1]).toBe(
      buildPlanDraftRetryMessage(REQUEST, "days: expected exactly 2 days, got 1."),
    );
  });

  it("two failures: 502 AI_DRAFT_FAILED after 2 calls, no stop lookups", async () => {
    photon(places);
    const ai = provider({ title: 1 }, new AiInvalidJsonError("(root): bad"), good);
    await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toMatchObject({
      code: "AI_DRAFT_FAILED",
      status: 502,
    });
    expect(ai.generateJson).toHaveBeenCalledTimes(2);
    expect(ai.generateJson.mock.calls[1][1]).toContain("Your previous answer was rejected: title:");
    expect(geocodeCandidates).toHaveBeenCalledTimes(1);
  });

  it("does not retry a cut-off/refused reply (502) or an unavailable provider (503)", async () => {
    for (const failure of [aiDraftFailedError(), aiUnavailableError(), new Error("bad config")]) {
      photon(places);
      const ai = provider(failure, good);
      await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toBe(failure);
      expect(ai.generateJson).toHaveBeenCalledTimes(1);
    }
  });
});

describe("generatePlanDraft — logging", () => {
  it("logs counts only: never the note, destination or generated text", async () => {
    photon({ "a q": north(1), "b q": null, "food q": north(2) });
    await generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b"], ["food"]])));
    photon({}, null);
    await generatePlanDraft("user-1", REQUEST, provider()).catch(() => undefined);
    photon({ "a q": north(1) });
    await generatePlanDraft(
      "user-1",
      REQUEST,
      provider(new AiInvalidJsonError("(root): x"), { bad: true }),
    ).catch(() => undefined);

    const lines = loggedLines();
    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[0])).toEqual({
      level: "info",
      event: "plan_draft",
      outcome: "OK",
      calls: 1,
      durationMs: expect.any(Number),
      destinationMs: expect.any(Number),
      aiMs: expect.any(Number),
      geocodeMs: expect.any(Number),
      days: 2,
      proposedItems: 3,
      keptItems: 2,
      droppedNotFound: 1,
      droppedTooFar: 0,
      droppedPhotonError: 0,
      skippedAfterPhotonErrors: 0,
      nameLookups: 0,
      nameFound: 0,
      photonFailed: 0,
      photonSkipped: 0,
      emptyDays: 0,
      destinationHasExtent: false,
      destinationPicked: false,
      geocodeSources: { locationiq: 3, photon: 0, photon_fallback: 1 },
    });
    expect(JSON.parse(lines[1])).toMatchObject({ outcome: "DESTINATION_NOT_FOUND", calls: 0 });
    expect(JSON.parse(lines[2])).toMatchObject({ outcome: "AI_DRAFT_FAILED", calls: 2 });
    for (const line of lines) {
      for (const secret of [NOTE, "Đà Lạt", "Generated", "reason for", "a q", "user-1"]) {
        expect(line).not.toContain(secret);
      }
    }
  });
});

async function readLines(stream: ReadableStream<Uint8Array>): Promise<unknown[]> {
  const text = await new Response(stream).text();
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as unknown);
}

describe("progress (plan 36 G4)", () => {
  it("reports the destination, the AI's stop count, then every checked stop, in order", async () => {
    photon({ "a q": north(1), "b q": north(2), "c q": north(3) });
    const events: unknown[] = [];
    await generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b"], ["c"]])), {
      onProgress: (event) => events.push(event),
    });
    expect(events).toEqual([
      { type: "destination" },
      { type: "ai", stops: 3 },
      { type: "places", checked: 1, total: 3 },
      { type: "places", checked: 2, total: 3 },
      { type: "places", checked: 3, total: 3 },
    ]);
  });

  it("a listener that throws does not fail the draft", async () => {
    photon({ "a q": north(1), "b q": north(2) });
    const draft = await generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a"], ["b"]])), {
      onProgress: () => {
        throw new Error("listener bug");
      },
    });
    expect(draft.snapshot.days).toHaveLength(2);
  });

  it("streams the progress and ends with done and the draft", async () => {
    photon({ "a q": north(1), "b q": north(2) });
    const lines = await readLines(
      streamPlanDraft("user-1", REQUEST, provider(aiDraft([["a"], ["b"]]))),
    );
    expect(lines.slice(0, 2)).toEqual([{ type: "destination" }, { type: "ai", stops: 2 }]);
    const last = lines.at(-1) as { type: string; draft: { durationDays: number } };
    expect(last.type).toBe("done");
    expect(last.draft.durationDays).toBe(2);
  });

  it("ends with an error event carrying the JSON answer's status, code and message", async () => {
    photon({}, null);
    const lines = await readLines(streamPlanDraft("user-1", REQUEST, provider()));
    expect(lines).toEqual([
      {
        type: "error",
        status: 422,
        code: "DESTINATION_NOT_FOUND",
        message: "We couldn't find that destination on the map.",
      },
    ]);
  });

  it("hides unexpected errors behind the 500 envelope and logs them", async () => {
    const bug = new TypeError("bad config");
    geocodeCandidates.mockRejectedValue(bug);
    const lines = await readLines(streamPlanDraft("user-1", REQUEST, provider()));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ type: "error", status: 500 });
    expect(JSON.stringify(lines[0])).not.toContain("bad config");
  });
});
