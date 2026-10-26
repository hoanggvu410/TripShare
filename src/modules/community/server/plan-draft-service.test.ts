// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AiPlanDraft, PlanDraftRequest } from "@/modules/community/domain/plan-draft";
import { planDraftRequestSchema } from "@/modules/community/domain/plan-draft";
import { AppError } from "@/shared/http/errors";

const { geocodeQuery, enforceRateLimits, consumeRateLimit } = vi.hoisted(() => ({
  geocodeQuery: vi.fn(),
  enforceRateLimits: vi.fn(),
  consumeRateLimit: vi.fn(),
}));
vi.mock("@/modules/planning/server", () => ({ geocodeQuery }));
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
import { GEOCODE_PACING, generatePlanDraft } from "@/modules/community/server/plan-draft-service";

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

/** Destination lookup → `destination`; item lookups → `places[query]` (searchQuery or name). */
function photon(
  places: Record<string, Place>,
  destination: { extent: typeof PROVINCE_EXTENT | null } | null = { extent: null },
) {
  geocodeQuery.mockImplementation(async (query: string, bias?: unknown) => {
    if (!bias) {
      return destination && query === "Đà Lạt"
        ? {
            name: "Đà Lạt",
            address: "Lâm Đồng, Việt Nam",
            category: "city",
            ...CENTER,
            ...destination,
          }
        : null;
    }
    const place = places[query];
    return place
      ? { name: query, address: `${query} street`, category: "attraction", extent: null, ...place }
      : null;
  });
}

/** `count` km north of the centre (1° latitude ≈ 111.19 km). */
function north(km: number): Place {
  return { latitude: CENTER.latitude + km / 111.19, longitude: CENTER.longitude };
}

function provider(
  ...replies: Array<unknown | Error>
): AiProvider & { generateJson: ReturnType<typeof vi.fn> } {
  const generateJson = vi.fn();
  for (const reply of replies) {
    if (reply instanceof Error) generateJson.mockRejectedValueOnce(reply);
    else generateJson.mockResolvedValueOnce(reply);
  }
  return { generateJson };
}

let consoleSpies: Array<{ mock: { calls: unknown[][] } }>;

function loggedLines(): string[] {
  return consoleSpies.flatMap((spy) => spy.mock.calls.map((call) => call.map(String).join(" ")));
}

beforeEach(() => {
  GEOCODE_PACING.intervalMs = 0;
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => undefined),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  geocodeQuery.mockReset();
  enforceRateLimits.mockReset();
  consumeRateLimit.mockReset();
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
    expect(geocodeQuery).toHaveBeenNthCalledWith(1, "Đà Lạt");
    expect(geocodeQuery).toHaveBeenCalledWith("a q", CENTER);
    expect(geocodeQuery).toHaveBeenCalledTimes(5);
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
    geocodeQuery.mockImplementation(async (query: string, bias?: unknown) => {
      starts.push(performance.now());
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight -= 1;
      if (!bias) return { name: "Đà Lạt", address: null, category: null, extent: null, ...CENTER };
      return { name: query, address: null, category: null, extent: null, ...north(1) };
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

describe("generatePlanDraft — destination and places", () => {
  it("DESTINATION_NOT_FOUND (422) without any provider call", async () => {
    photon({}, null);
    const ai = provider(aiDraft([["a"], ["b"]]));
    await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toMatchObject({
      code: "DESTINATION_NOT_FOUND",
      status: 422,
    });
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(geocodeQuery).toHaveBeenCalledTimes(1);
  });

  it("missing AI_API_KEY fails with 503 before Photon when no provider is passed", async () => {
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("AI_PROVIDER", "");
    await expect(generatePlanDraft("user-1", REQUEST)).rejects.toMatchObject({
      code: "AI_UNAVAILABLE",
      status: 503,
    });
    expect(geocodeQuery).not.toHaveBeenCalled();
  });

  it("retries a missing stop by name, then drops NOT_FOUND and TOO_FAR stops", async () => {
    photon({
      "a q": north(1),
      "b q": null,
      b: north(2), // found by name on the second lookup
      "c q": null, // not found by searchQuery or name
      "food q": north(45), // beyond the 30 km floor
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
    expect(geocodeQuery).toHaveBeenCalledWith("b", CENTER);
    expect(geocodeQuery).toHaveBeenCalledWith("c", CENTER);
    expect(draft.dropped).toEqual([
      { dayIndex: 1, name: "c", reason: "NOT_FOUND" },
      { dayIndex: 2, name: "food", reason: "TOO_FAR" },
    ]);
    expect(draft.snapshot.days[0].items).toHaveLength(2);
    expect(draft.interestCoverage).toEqual({ nature: 3, food: 0 });
  });

  it("does not look a stop up twice when its name equals the searchQuery", async () => {
    photon({ a: north(1), b: north(2) });
    const ai = aiDraft([["a", "b"], ["missing"]]);
    for (const day of ai.days) for (const stop of day.items) stop.searchQuery = stop.name;
    const draft = await generatePlanDraft("user-1", REQUEST, provider(ai));
    expect(geocodeQuery.mock.calls.filter(([query]) => query === "missing")).toHaveLength(1);
    expect(draft.dropped).toEqual([{ dayIndex: 2, name: "missing", reason: "NOT_FOUND" }]);
  });

  it("radius: 30 km floor without extent, wider with the destination's extent", async () => {
    const places = { "a q": north(1), "b q": north(2), "far q": north(60) };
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

  it("fewer than half of the stops kept is 502 AI_DRAFT_FAILED", async () => {
    photon({ "a q": north(1) });
    const ai = provider(aiDraft([["a", "b", "c"], ["d"]]));
    await expect(generatePlanDraft("user-1", REQUEST, ai)).rejects.toMatchObject({
      code: "AI_DRAFT_FAILED",
      status: 502,
    });
    expect(ai.generateJson).toHaveBeenCalledTimes(1);
  });

  it("Photon failing during the stop lookups is 503 GEOCODING_UNAVAILABLE", async () => {
    const unavailable = new AppError({
      code: "GEOCODING_UNAVAILABLE",
      message: "Place search is temporarily unavailable.",
      status: 503,
    });
    geocodeQuery.mockImplementation(async (_query: string, bias?: unknown) => {
      if (!bias) return { name: "Đà Lạt", address: null, category: null, extent: null, ...CENTER };
      throw unavailable;
    });
    await expect(
      generatePlanDraft("user-1", REQUEST, provider(aiDraft([["a", "b", "c", "d"], ["e"]]))),
    ).rejects.toBe(unavailable);
    // The other workers stop: at most one in-flight lookup per worker after the failure.
    expect(geocodeQuery.mock.calls.length).toBeLessThanOrEqual(1 + 3);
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
    expect(geocodeQuery).toHaveBeenCalledTimes(1);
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
      days: 2,
      proposedItems: 3,
      keptItems: 2,
      droppedNotFound: 1,
      droppedTooFar: 0,
      emptyDays: 0,
      destinationHasExtent: false,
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
