// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AssistantChatRequest,
  AssistantStreamEvent,
} from "@/modules/community/domain/assistant";
import type { AiProvider } from "@/modules/community/server/ai-client";
import {
  ASSISTANT_GEOCODE_BUDGET_MS,
  ASSISTANT_MAX_OUTPUT_TOKENS,
  startAssistantReply,
  toNdjsonStream,
} from "@/modules/community/server/assistant-service";
import type { GeocodeCandidate } from "@/modules/planning/server";

// The real Photon client reads the environment when imported; every test injects its own geocode.
vi.mock("@/modules/planning/server", () => ({
  geocodeCandidates: vi.fn(),
  listPlaces: vi.fn(),
  getMaterializedItinerary: vi.fn(),
}));
vi.mock("@/modules/trips/server", () => ({ getTripForUser: vi.fn() }));

const REQUEST: AssistantChatRequest = {
  messages: [{ role: "user", content: "What should I eat in Da Nang?" }],
};

function candidate(name: string, latitude: number, longitude: number): GeocodeCandidate {
  return {
    name,
    address: `${name} street`,
    latitude,
    longitude,
    category: "market",
    countryCode: "VN",
    state: null,
    country: "Vietnam",
    extent: null,
    kind: "other",
  };
}

function providerStreaming(...parts: Array<string | Error>) {
  const streamChat = vi.fn(async () => {
    async function* chunks() {
      for (const part of parts) {
        if (part instanceof Error) throw part;
        yield part;
      }
    }
    return chunks();
  });
  return { provider: { generateJson: vi.fn(), streamChat } as AiProvider, streamChat };
}

async function collect(
  iterable: AsyncIterable<AssistantStreamEvent>,
): Promise<AssistantStreamEvent[]> {
  const events: AssistantStreamEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

let logs: string[];

beforeEach(() => {
  logs = [];
  vi.spyOn(console, "info").mockImplementation((line) => {
    logs.push(String(line));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("startAssistantReply", () => {
  it("sends the system prompt first, the conversation after it, and the output limit", async () => {
    const { provider, streamChat } = providerStreaming("Hi");
    const controller = new AbortController();

    await collect(
      await startAssistantReply(
        REQUEST,
        { provider, now: () => new Date("2026-11-02T10:00:00Z"), geocodeIntervalMs: 0 },
        controller.signal,
      ),
    );

    const [messages, options] = streamChat.mock.calls[0] as unknown as [
      Array<{ role: string; content: string }>,
      { maxOutputTokens: number; signal: AbortSignal },
    ];
    expect(messages[0]).toMatchObject({ role: "system" });
    expect(messages[0].content).toContain("Today is 2026-11-02.");
    expect(messages.slice(1)).toEqual(REQUEST.messages);
    expect(options).toEqual({
      maxOutputTokens: ASSISTANT_MAX_OUTPUT_TOKENS,
      signal: controller.signal,
    });
  });

  it("streams deltas, then the found places, then done", async () => {
    const { provider } = providerStreaming(
      "Try [[Chợ ",
      "Hàn|Đà Nẵng]] and ",
      "[[My Khe|Da Nang]].",
    );
    const geocode = vi
      .fn()
      .mockResolvedValueOnce([candidate("Chợ Hàn", 16.0678, 108.223)])
      .mockResolvedValueOnce([candidate("Bãi biển Mỹ Khê", 16.0544, 108.2461)]);

    const events = await collect(
      await startAssistantReply(REQUEST, { provider, geocode, geocodeIntervalMs: 0 }),
    );

    expect(events.map((event) => event.type)).toEqual([
      "delta",
      "delta",
      "delta",
      "places",
      "done",
    ]);
    const places = events.find((event) => event.type === "places");
    expect(places).toMatchObject({
      places: [
        {
          name: "Chợ Hàn",
          address: "Chợ Hàn street",
          category: "market",
          mapUrl:
            "https://www.openstreetmap.org/?mlat=16.067800&mlon=108.223000#map=17/16.067800/108.223000",
        },
        { name: "Bãi biển Mỹ Khê" },
      ],
    });
    expect(geocode.mock.calls).toEqual([["Chợ Hàn, Đà Nẵng"], ["My Khe, Da Nang"]]);
  });

  it("sends no places event without markers", async () => {
    const { provider } = providerStreaming("Eat bun cha.");
    const geocode = vi.fn();
    const events = await collect(await startAssistantReply(REQUEST, { provider, geocode }));
    expect(events.map((event) => event.type)).toEqual(["delta", "done"]);
    expect(geocode).not.toHaveBeenCalled();
  });

  it("drops places that are not found or whose lookup fails", async () => {
    const { provider } = providerStreaming("[[Nowhere]] [[Broken]] [[Chợ Hàn|Đà Nẵng]]");
    const geocode = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("GEOCODING_UNAVAILABLE"))
      .mockResolvedValueOnce([candidate("Chợ Hàn", 16.0678, 108.223)]);

    const events = await collect(
      await startAssistantReply(REQUEST, { provider, geocode, geocodeIntervalMs: 0 }),
    );

    expect(events.at(-2)).toMatchObject({ type: "places", places: [{ name: "Chợ Hàn" }] });
    expect(events.at(-1)).toEqual({ type: "done" });
  });

  it("dedupes places at the same spot and looks up at most five", async () => {
    const { provider } = providerStreaming("[[A]] [[B]] [[C]] [[D]] [[E]] [[F]] [[G]]");
    const geocode = vi.fn(async (query: string) => [candidate(query, 16.0678, 108.223)]);

    const events = await collect(
      await startAssistantReply(REQUEST, { provider, geocode, geocodeIntervalMs: 0 }),
    );

    expect(geocode).toHaveBeenCalledTimes(5);
    expect(events.find((event) => event.type === "places")).toMatchObject({
      places: [{ name: "A" }],
    });
  });

  it("keeps the matching result, and drops a nearest-thing result for another place", async () => {
    const { provider } = providerStreaming("[[Bánh mì Phượng|Hội An]] [[Chợ Hội An|Hội An]]");
    const geocode = vi
      .fn()
      .mockResolvedValueOnce([candidate("Bánh mì Hội An", 15.88, 108.33)])
      .mockResolvedValueOnce([
        candidate("Hội quán Phước An", 15.87, 108.32),
        candidate("Chợ Hội An", 15.879, 108.331),
      ]);

    const events = await collect(
      await startAssistantReply(REQUEST, { provider, geocode, geocodeIntervalMs: 0 }),
    );

    expect(events.find((event) => event.type === "places")).toMatchObject({
      places: [{ name: "Chợ Hội An" }],
    });
  });

  it("stops looking places up once the time budget is used", async () => {
    const { provider } = providerStreaming("[[A]] [[B]] [[C]]");
    let clock = Date.parse("2026-11-02T10:00:00Z");
    const geocode = vi.fn(async () => {
      clock += ASSISTANT_GEOCODE_BUDGET_MS / 2 + 1;
      return [candidate("Spot " + clock, 16 + clock / 1e9, 108)];
    });

    await collect(
      await startAssistantReply(REQUEST, {
        provider,
        geocode,
        geocodeIntervalMs: 0,
        now: () => new Date(clock),
      }),
    );

    expect(geocode).toHaveBeenCalledTimes(2);
  });

  it("reports an error instead of an empty answer when the provider sends no text", async () => {
    const { provider } = providerStreaming("", "  ");

    const events = await collect(await startAssistantReply(REQUEST, { provider }));

    expect(events.at(-1)).toMatchObject({ type: "error", code: "AI_UNAVAILABLE" });
    expect(events.some((event) => event.type === "done")).toBe(false);
  });

  it("turns a failure mid-stream into one error event and ends", async () => {
    const { provider } = providerStreaming("Hello ", new Error("connection reset"));
    const geocode = vi.fn();

    const events = await collect(await startAssistantReply(REQUEST, { provider, geocode }));

    expect(events).toEqual([
      { type: "delta", text: "Hello " },
      {
        type: "error",
        code: "AI_UNAVAILABLE",
        message: "The assistant stopped unexpectedly. Try again.",
      },
    ]);
    expect(geocode).not.toHaveBeenCalled();
  });

  it("rejects, before any event, when the provider refuses to start", async () => {
    const failure = Object.assign(new Error("down"), { code: "AI_UNAVAILABLE" });
    const provider = {
      generateJson: vi.fn(),
      streamChat: vi.fn().mockRejectedValue(failure),
    } as AiProvider;

    await expect(startAssistantReply(REQUEST, { provider })).rejects.toBe(failure);
  });

  it("logs counts and timing only", async () => {
    const { provider } = providerStreaming("Visit [[Chợ Hàn|Đà Nẵng]] now.");
    const geocode = vi.fn(async () => [candidate("Chợ Hàn", 16.0678, 108.223)]);
    await collect(await startAssistantReply(REQUEST, { provider, geocode }));

    const reply = logs
      .map((line) => JSON.parse(line))
      .find((log) => log.event === "assistant_reply");
    expect(reply).toEqual({
      level: "info",
      event: "assistant_reply",
      durationMs: expect.any(Number),
      messages: 1,
      withTrip: false,
      mentions: 1,
      placesFound: 1,
      outcome: "done",
    });
    for (const line of logs) {
      expect(line).not.toContain("Chợ Hàn");
      expect(line).not.toContain("What should I eat");
    }
  });
});

describe("alreadyInTrip", () => {
  const trip = {
    tripId: "t1",
    name: "Trip",
    destination: "Đà Nẵng",
    startDate: "2026-12-01",
    endDate: "2026-12-02",
    places: [
      { name: "Chợ Hàn", address: null, category: null, latitude: 16.0678, longitude: 108.223 },
    ],
    days: [],
    truncated: false,
  };

  async function placesFor(text: string, found: GeocodeCandidate[], withTrip: boolean) {
    const { provider, streamChat } = providerStreaming(text);
    const geocode = vi.fn().mockResolvedValueOnce(found);
    const events = await collect(
      await startAssistantReply(REQUEST, {
        provider,
        geocode,
        geocodeIntervalMs: 0,
        trip: withTrip ? trip : null,
      }),
    );
    const places = events.find((event) => event.type === "places");
    return {
      places: places && places.type === "places" ? places.places : [],
      system: (streamChat.mock.calls[0] as unknown as [Array<{ content: string }>])[0][0].content,
    };
  }

  it("flags a place with the same normalised name", async () => {
    const { places } = await placesFor("[[cho han]]", [candidate("CHỢ HÀN", 17, 109)], true);
    expect(places[0].alreadyInTrip).toBe(true);
  });

  it("flags a place within 75 m, not one 80 m away", async () => {
    // 0.00067 degrees of latitude is about 74 m, 0.00072 about 80 m.
    const near = await placesFor(
      "[[Cafe]]",
      [candidate("Cafe Nhỏ", 16.0678 + 0.00067, 108.223)],
      true,
    );
    expect(near.places[0].alreadyInTrip).toBe(true);
    const far = await placesFor(
      "[[Cafe]]",
      [candidate("Cafe Nhỏ", 16.0678 + 0.00072, 108.223)],
      true,
    );
    expect(far.places[0].alreadyInTrip).toBe(false);
  });

  it("has no flag without a trip, and the prompt only has trip data with one", async () => {
    const without = await placesFor("[[Cafe]]", [candidate("Cafe", 16.1, 108.1)], false);
    expect(without.places[0]).not.toHaveProperty("alreadyInTrip");
    expect(without.system).not.toContain("TRIP DATA");
    const withTrip = await placesFor("[[Cafe]]", [candidate("Cafe", 16.1, 108.1)], true);
    expect(withTrip.system).toContain("TRIP DATA");
    expect(withTrip.system).toContain("Chợ Hàn");
  });
});

describe("toNdjsonStream", () => {
  async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
    const decoder = new TextDecoder();
    let text = "";
    for await (const part of stream as unknown as AsyncIterable<Uint8Array>) {
      text += decoder.decode(part, { stream: true });
    }
    return text;
  }

  it("writes one JSON event per line", async () => {
    async function* events(): AsyncGenerator<AssistantStreamEvent> {
      yield { type: "delta", text: "Hi" };
      yield { type: "done" };
    }
    expect(await readAll(toNdjsonStream(events()))).toBe(
      '{"type":"delta","text":"Hi"}\n{"type":"done"}\n',
    );
  });

  it("ends with an error event when the source throws", async () => {
    async function* events(): AsyncGenerator<AssistantStreamEvent> {
      yield { type: "delta", text: "Hi" };
      throw new Error("boom");
    }
    const lines = (await readAll(toNdjsonStream(events()))).trim().split("\n");
    expect(lines.map((line) => JSON.parse(line).type)).toEqual(["delta", "error"]);
  });

  it("cancelling stops the source", async () => {
    let finished = false;
    async function* events(): AsyncGenerator<AssistantStreamEvent> {
      try {
        yield { type: "delta", text: "1" };
        yield { type: "delta", text: "2" };
      } finally {
        finished = true;
      }
    }
    const reader = toNdjsonStream(events()).getReader();
    await reader.read();
    await reader.cancel();
    expect(finished).toBe(true);
  });
});
