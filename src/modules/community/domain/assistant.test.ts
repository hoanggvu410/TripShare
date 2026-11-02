import { describe, expect, it } from "vitest";

import {
  ASSISTANT_MAX_PLACES,
  assistantChatRequestSchema,
  distanceMeters,
  extractPlaceMentions,
  normalizePlaceName,
  placeNamesMatch,
  openStreetMapUrl,
  renderAssistantText,
} from "@/modules/community/domain/assistant";

const user = (content: string) => ({ role: "user" as const, content });
const assistant = (content: string) => ({ role: "assistant" as const, content });

describe("assistantChatRequestSchema", () => {
  it("accepts a conversation that ends with the user and an optional tripId", () => {
    const parsed = assistantChatRequestSchema.parse({
      tripId: "trip-1",
      messages: [user("Hi"), assistant("Hello!"), user("  Where to eat?  ")],
    });
    expect(parsed.messages.at(-1)?.content).toBe("Where to eat?");
    expect(parsed.tripId).toBe("trip-1");
    expect(assistantChatRequestSchema.parse({ messages: [user("Hi")] }).tripId).toBeUndefined();
  });

  it("rejects bad shapes", () => {
    for (const body of [
      { messages: [] },
      { messages: [assistant("I spoke last")] },
      {
        messages: Array.from({ length: 11 }, (_, i) => (i % 2 === 0 ? user("x") : assistant("y"))),
      },
      { messages: [user("x".repeat(1001))] },
      { messages: [user("x")], extra: true },
      { messages: [{ role: "system", content: "x" }] },
      { messages: [user("x")], tripId: "" },
    ]) {
      expect(() => assistantChatRequestSchema.parse(body)).toThrow();
    }
  });

  it("allows long assistant turns but not long user turns", () => {
    expect(() =>
      assistantChatRequestSchema.parse({
        messages: [user("Q"), assistant("a".repeat(3000)), user("x".repeat(1000))],
      }),
    ).not.toThrow();
  });
});

describe("extractPlaceMentions", () => {
  it("reads names with and without an area, in order, trimmed", () => {
    expect(
      extractPlaceMentions("Try [[ Chợ Hàn | Đà Nẵng, Vietnam ]] and [[Mỹ Khê]] today."),
    ).toEqual([
      { name: "Chợ Hàn", area: "Đà Nẵng, Vietnam" },
      { name: "Mỹ Khê", area: null },
    ]);
  });

  it("dedupes case-insensitively and keeps at most five", () => {
    const text = "[[A|X]] [[a|x]] [[B]] [[C]] [[D]] [[E]] [[F]] [[G]]";
    const mentions = extractPlaceMentions(text);
    expect(mentions.map((m) => m.name)).toEqual(["A", "B", "C", "D", "E"]);
    expect(mentions).toHaveLength(ASSISTANT_MAX_PLACES);
  });

  it("ignores broken markers", () => {
    expect(extractPlaceMentions("[[]] [[ ]] [[unclosed [[a\nb]] plain text")).toEqual([]);
  });
});

describe("renderAssistantText", () => {
  it("replaces complete markers by the name", () => {
    expect(renderAssistantText("Go to [[Chợ Hàn|Đà Nẵng]] and [[Hội An]].", false)).toBe(
      "Go to Chợ Hàn and Hội An.",
    );
  });

  it("hides an unfinished marker at the end while streaming only", () => {
    expect(renderAssistantText("Go to [[Chợ H", true)).toBe("Go to ");
    expect(renderAssistantText("Go to [[Chợ Hàn|Đà N", true)).toBe("Go to ");
    expect(renderAssistantText("Go to [[Chợ H", false)).toBe("Go to [[Chợ H");
  });

  it("keeps text after a completed marker while streaming", () => {
    expect(renderAssistantText("[[A]] then [[B", true)).toBe("A then ");
    expect(renderAssistantText("no markers", true)).toBe("no markers");
  });
});

describe("map helpers", () => {
  it("builds an OpenStreetMap link rounded to 6 decimals", () => {
    expect(openStreetMapUrl(16.0678123456, 108.2229876543)).toBe(
      "https://www.openstreetmap.org/?mlat=16.067812&mlon=108.222988#map=17/16.067812/108.222988",
    );
  });

  it("normalises Vietnamese names", () => {
    expect(normalizePlaceName("Chợ Hàn")).toBe("cho han");
    expect(normalizePlaceName("  CHỢ   HÀN ")).toBe("cho han");
    expect(normalizePlaceName("Đà Nẵng")).toBe("da nang");
  });

  it("measures distances", () => {
    const point = { latitude: 16.0678, longitude: 108.223 };
    expect(distanceMeters(point, point)).toBe(0);
    // 0.0009 degrees of latitude is about 100 m.
    const moved = distanceMeters(point, { latitude: 16.0687, longitude: 108.223 });
    expect(moved).toBeGreaterThan(99);
    expect(moved).toBeLessThan(101);
  });

  it("matches a geocoder result only when its name says the same place", () => {
    expect(placeNamesMatch("Chợ Hàn", "Chợ Hàn")).toBe(true);
    expect(placeNamesMatch("Chợ Hàn", "Chợ Hàn Đà Nẵng")).toBe(true);
    expect(placeNamesMatch("Chợ đêm Hội An", "Chợ Đêm")).toBe(true);
    expect(placeNamesMatch("Fansipan", "Fansipan Cable Car")).toBe(true);
    expect(placeNamesMatch("Bánh mì Phượng", "Bánh mì Hội An")).toBe(false);
    expect(placeNamesMatch("Hội An Ancient Town", "Hội quán Phước An")).toBe(false);
    expect(placeNamesMatch("Fansipan", "Nhà hàng Sa Pa Sky")).toBe(false);
    expect(placeNamesMatch("Fansipan", "Đường Fansipan")).toBe(false);
    expect(placeNamesMatch("My Khe", "Bãi biển Mỹ Khê")).toBe(true);
    expect(placeNamesMatch("Hội An Ancient Town", "Thom's Bakery - Hoi An Ancient Town")).toBe(
      false,
    );
    expect(placeNamesMatch("", "Chợ Hàn")).toBe(false);
  });
});
