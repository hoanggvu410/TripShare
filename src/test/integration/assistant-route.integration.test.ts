import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, getAiProvider, geocode } = vi.hoisted(() => ({
  authMock: vi.fn(),
  getAiProvider: vi.fn(),
  geocode: vi.fn(),
}));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in assistant integration test.");
  }),
}));
// No real AI provider and no real Photon in tests.
vi.mock("@/modules/community/server/ai-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/community/server/ai-client")>()),
  getAiProvider,
}));
vi.mock("@/modules/planning/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/planning/server")>()),
  geocodeCandidates: geocode,
}));

import { POST as chatRoute } from "@/app/api/v1/assistant/chat/route";
import { UserStatus } from "@/generated/prisma/client";
import type { AssistantStreamEvent } from "@/modules/community/domain/assistant";
import type { AiProvider } from "@/modules/community/server/ai-client";
import { aiUnavailableError } from "@/modules/community/server/ai-client";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { RATE_LIMITS } from "@/shared/http/rate-limit";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

function fakeProvider(...chunks: string[]) {
  const streamChat = vi.fn(async () => {
    async function* stream() {
      for (const chunk of chunks) yield chunk;
    }
    return stream();
  });
  return { provider: { generateJson: vi.fn(), streamChat } as AiProvider, streamChat };
}

async function user(status: UserStatus = UserStatus.ACTIVE) {
  return prisma.user.create({
    data: {
      name: "Asker",
      email: `asker-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
      status,
    },
  });
}

function signedInAs(userId: string | null) {
  authMock.mockResolvedValue(userId ? { user: { id: userId } } : null);
}

function post(
  body: unknown,
  options: { withOrigin?: boolean; contentType?: string | null; raw?: string } = {},
) {
  const { withOrigin = true, contentType = "application/json", raw } = options;
  return chatRoute(
    new Request("http://localhost/api/v1/assistant/chat", {
      method: "POST",
      headers: {
        ...(withOrigin ? { origin } : {}),
        ...(contentType ? { "content-type": contentType } : {}),
      },
      body: raw ?? JSON.stringify(body),
    }),
  );
}

const ask = (content = "What should I eat?") => ({ messages: [{ role: "user", content }] });

async function events(response: Response): Promise<AssistantStreamEvent[]> {
  return (await response.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as AssistantStreamEvent);
}

async function bucketCount(prefix: string) {
  const rows = await prisma.rateLimitBucket.findMany({ where: { key: { startsWith: prefix } } });
  return rows.reduce((total, row) => total + row.count, 0);
}

async function clearTables() {
  await prisma.rateLimitBucket.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.place.deleteMany();
  await prisma.itinerary.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

beforeEach(async () => {
  authMock.mockReset();
  getAiProvider.mockReset();
  geocode.mockReset();
  geocode.mockResolvedValue([]);
  await clearTables();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await clearTables();
  await prisma.$disconnect();
});

describe("POST /api/v1/assistant/chat access", () => {
  it("rejects guests, wrong origins and disabled accounts before any AI call", async () => {
    const { provider, streamChat } = fakeProvider("Hi");
    getAiProvider.mockReturnValue(provider);

    signedInAs(null);
    expect((await post(ask())).status).toBe(401);

    const asker = await user();
    signedInAs(asker.id);
    const badOrigin = await post(ask(), { withOrigin: false });
    expect(badOrigin.status).toBe(403);
    expect((await badOrigin.json()).error.code).toBe("INVALID_ORIGIN");

    for (const status of [UserStatus.DELETED, UserStatus.BANNED]) {
      const disabled = await user(status);
      signedInAs(disabled.id);
      const response = await post(ask());
      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe("ACCOUNT_DISABLED");
    }
    expect(streamChat).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/assistant/chat validation", () => {
  it("answers 400 for bad bodies and 413 for a huge one", async () => {
    const { provider, streamChat } = fakeProvider("Hi");
    getAiProvider.mockReturnValue(provider);
    const asker = await user();
    signedInAs(asker.id);

    const tooMany = Array.from({ length: 11 }, (_, index) => ({
      role: index % 2 === 0 ? "user" : "assistant",
      content: "x",
    }));
    for (const body of [
      { messages: [] },
      { messages: [{ role: "assistant", content: "I spoke last" }] },
      { messages: tooMany },
      ask("x".repeat(1001)),
      { ...ask(), extra: true },
      { ...ask(), tripId: "" },
    ]) {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
    }

    const notJson = await post(null, { contentType: "text/plain", raw: "hello" });
    expect(notJson.status).toBe(400);
    expect((await notJson.json()).error.code).toBe("INVALID_JSON");

    const huge = await post(ask("x".repeat(200 * 1024)));
    expect(huge.status).toBe(413);
    expect(streamChat).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/assistant/chat unavailable AI", () => {
  it("answers 503 without counting a limit when the AI is not configured", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    getAiProvider.mockImplementation(() => {
      throw aiUnavailableError();
    });
    const asker = await user();
    signedInAs(asker.id);

    const response = await post(ask());

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: {
        code: "AI_UNAVAILABLE",
        message: "The assistant is temporarily unavailable. Try again later.",
      },
    });
    expect(await bucketCount("assistant-")).toBe(0);
  });

  it("answers a JSON 503 (no NDJSON body) when the provider refuses to start", async () => {
    getAiProvider.mockReturnValue({
      generateJson: vi.fn(),
      streamChat: vi.fn().mockRejectedValue(aiUnavailableError()),
    } as AiProvider);
    const asker = await user();
    signedInAs(asker.id);

    const response = await post(ask());

    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect((await response.json()).error.code).toBe("AI_UNAVAILABLE");
  });
});

describe("POST /api/v1/assistant/chat success", () => {
  it("streams NDJSON: deltas, then places, then done, with the right headers", async () => {
    const { provider, streamChat } = fakeProvider("Try [[Chợ Hàn|Đà Nẵng]] ", "today.");
    getAiProvider.mockReturnValue(provider);
    geocode.mockResolvedValueOnce([
      {
        name: "Chợ Hàn",
        address: "119 Trần Phú",
        latitude: 16.0678,
        longitude: 108.223,
        category: "market",
        countryCode: "VN",
        state: null,
        country: "Vietnam",
        extent: null,
        kind: "other",
      },
    ]);
    const asker = await user();
    signedInAs(asker.id);

    const response = await post({
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello! How can I help?" },
        { role: "user", content: "Where to eat?" },
      ],
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const received = await events(response);
    expect(received.map((event) => event.type)).toEqual([
      "delta",
      "delta",
      "places",
      "saved",
      "done",
    ]);
    // The finished turn is stored for the person who asked, and only the turn (plan 41 L24).
    const saved = await prisma.assistantConversation.findFirstOrThrow({
      where: { userId: asker.id },
    });
    expect(received[3]).toEqual({ type: "saved", conversationId: saved.id });
    expect(saved).toMatchObject({ title: "Where to eat?", tripId: null });
    expect(saved.messages).toMatchObject([
      { role: "user", content: "Where to eat?" },
      {
        role: "assistant",
        content: "Try [[Chợ Hàn|Đà Nẵng]] today.",
        places: [{ name: "Chợ Hàn" }],
      },
    ]);
    expect(received[2]).toMatchObject({
      type: "places",
      places: [{ name: "Chợ Hàn", address: "119 Trần Phú", category: "market" }],
    });
    // The provider sees the system prompt and the whole conversation, nothing about the user.
    const [messages] = streamChat.mock.calls[0] as unknown as [
      Array<{ role: string; content: string }>,
    ];
    expect(messages.map((message) => message.role)).toEqual([
      "system",
      "user",
      "assistant",
      "user",
    ]);
    expect(JSON.stringify(messages)).not.toContain(asker.email);
  });
});

describe("POST /api/v1/assistant/chat limits", () => {
  it("allows 15 messages an hour, then 429 with Retry-After; the global count only follows passes", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    const { provider } = fakeProvider("ok");
    getAiProvider.mockReturnValue(provider);
    const asker = await user();
    signedInAs(asker.id);

    for (let call = 0; call < RATE_LIMITS.assistantHour.limit; call += 1) {
      expect((await post(ask())).status).toBe(200);
    }
    const blocked = await post(ask());
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe("RATE_LIMITED");
    expect(blocked.headers.get("retry-after")).toMatch(/^\d+$/);
    expect((await post(ask())).status).toBe(429);

    // 15 passes counted globally; the two blocked requests did not use the shared quota.
    expect(await bucketCount("assistant-global-day:")).toBe(RATE_LIMITS.assistantHour.limit);
    expect(await bucketCount("assistant-user-hour:")).toBe(RATE_LIMITS.assistantHour.limit + 2);
  });
});

describe("POST /api/v1/assistant/chat with a picked trip", () => {
  async function tripFixture(planMode: "EDIT" | "VIEW" = "EDIT") {
    const owner = await user();
    const member = await user();
    const outsider = await user();
    const trip = await prisma.trip.create({
      data: {
        name: "Hội An weekend",
        description: "PRIVATE-DESCRIPTION",
        destination: "Hội An",
        startDate: new Date("2026-12-01T00:00:00.000Z"),
        endDate: new Date("2026-12-03T00:00:00.000Z"),
        planMode,
        createdBy: owner.id,
        members: {
          create: [
            { userId: owner.id, role: "OWNER" },
            { userId: member.id, role: "MEMBER" },
          ],
        },
      },
    });
    await prisma.place.create({
      data: {
        tripId: trip.id,
        name: "Chợ Hội An",
        address: "Trần Phú",
        latitude: 15.88,
        longitude: 108.33,
        category: "market",
        addedBy: owner.id,
      },
    });
    await prisma.expense.create({
      data: {
        tripId: trip.id,
        paidBy: owner.id,
        createdBy: owner.id,
        amount: 100,
        description: "SECRET-EXPENSE",
        splitType: "EQUAL",
        expenseDate: new Date("2026-12-01T00:00:00.000Z"),
      },
    });
    return { owner, member, outsider, trip };
  }

  it("answers 403 or 404 before any AI call and without counting a limit", async () => {
    vi.stubEnv("RATE_LIMIT_DISABLED", "");
    const { provider, streamChat } = fakeProvider("Hi");
    getAiProvider.mockReturnValue(provider);
    const { outsider, trip } = await tripFixture();

    signedInAs(outsider.id);
    const foreign = await post({ ...ask(), tripId: trip.id });
    expect(foreign.status).toBe(403);
    expect((await foreign.json()).error.code).toBe("FORBIDDEN");

    const missing = await post({ ...ask(), tripId: "no-such-trip" });
    expect(missing.status).toBe(404);
    expect((await missing.json()).error.code).toBe("TRIP_NOT_FOUND");

    expect(streamChat).not.toHaveBeenCalled();
    expect(await bucketCount("assistant-")).toBe(0);
  });

  it("gives a member the trip's places in the prompt but nothing private", async () => {
    const { provider, streamChat } = fakeProvider("Sure.");
    getAiProvider.mockReturnValue(provider);
    const { owner, member, trip } = await tripFixture();
    signedInAs(member.id);

    const response = await post({ ...ask("Review my plan"), tripId: trip.id });

    expect(response.status).toBe(200);
    await events(response);
    const [messages] = streamChat.mock.calls[0] as unknown as [
      Array<{ role: string; content: string }>,
    ];
    const sent = JSON.stringify(messages);
    expect(sent).toContain("TRIP DATA");
    expect(sent).toContain("Chợ Hội An");
    expect(sent).toContain("Hội An weekend");
    for (const secret of [
      "SECRET-EXPENSE",
      "PRIVATE-DESCRIPTION",
      owner.email,
      member.email,
      owner.id,
      trip.id,
    ]) {
      expect(sent).not.toContain(secret);
    }
  });

  it("lets a member read a View-only trip", async () => {
    const { provider } = fakeProvider("Sure.");
    getAiProvider.mockReturnValue(provider);
    const { member, trip } = await tripFixture("VIEW");
    signedInAs(member.id);

    expect((await post({ ...ask(), tripId: trip.id })).status).toBe(200);
  });

  it("marks places the trip already has", async () => {
    const { provider } = fakeProvider("Go to [[Chợ Hội An|Hội An]] and [[Cafe Lạ|Hội An]].");
    getAiProvider.mockReturnValue(provider);
    const candidate = (name: string, latitude: number) => ({
      name,
      address: null,
      latitude,
      longitude: 108.33,
      category: null,
      countryCode: "VN",
      state: null,
      country: "Vietnam",
      extent: null,
      kind: "other",
    });
    geocode
      .mockResolvedValueOnce([candidate("Chợ Hội An", 15.88)])
      .mockResolvedValueOnce([candidate("Cafe Lạ", 15.9)]);
    const { member, trip } = await tripFixture();
    signedInAs(member.id);

    const received = await events(await post({ ...ask(), tripId: trip.id }));

    const places = received.find((event) => event.type === "places");
    expect(places).toMatchObject({
      places: [
        { name: "Chợ Hội An", alreadyInTrip: true },
        { name: "Cafe Lạ", alreadyInTrip: false },
      ],
    });
  });
});
