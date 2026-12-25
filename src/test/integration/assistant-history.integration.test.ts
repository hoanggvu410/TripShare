import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import {
  DELETE as deleteAllRoute,
  GET as listRoute,
} from "@/app/api/v1/assistant/conversations/route";
import {
  DELETE as deleteOneRoute,
  GET as readRoute,
} from "@/app/api/v1/assistant/conversations/[conversationId]/route";
import {
  ASSISTANT_CONVERSATIONS_MAX,
  ASSISTANT_STORED_MESSAGES_MAX,
} from "@/modules/community/domain/assistant";
import { saveAssistantTurn } from "@/modules/community/server";
import { prisma } from "@/shared/db";

const ORIGIN = "http://localhost:3000";
const place = {
  name: "Chợ Hàn",
  address: "Đà Nẵng",
  latitude: 16.0678,
  longitude: 108.223,
  mapUrl: "https://www.openstreetmap.org/?mlat=16.0678&mlon=108.223",
  category: "marketplace",
};
let owner: { id: string };
let other: { id: string };

/** Đăng nhập giả bằng một người dùng. */
const signIn = (user: { id: string } | null) =>
  authMock.mockResolvedValue(user ? { user: { id: user.id } } : null);
const context = (conversationId: string) => ({ params: Promise.resolve({ conversationId }) });
const deletion = (origin = ORIGIN) =>
  new Request(`${ORIGIN}/api/v1/assistant/conversations`, {
    method: "DELETE",
    headers: { origin, host: "localhost:3000" },
  });
/** Lưu một lượt hỏi đáp cho một người. */
const save = (userId: string, question: string, conversationId?: string, tripId = null) =>
  saveAssistantTurn(
    userId,
    { conversationId, tripId },
    { question, reply: `Answer to ${question}`, places: [place] },
  );

beforeEach(async () => {
  await prisma.assistantConversation.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
  [owner, other] = await Promise.all(
    ["owner", "other"].map((name) =>
      prisma.user.create({
        data: { email: `${name}@example.com`, name, emailVerified: new Date() },
      }),
    ),
  );
  signIn(owner);
});

afterAll(async () => {
  await prisma.assistantConversation.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("assistant conversations (plan 41 L24)", () => {
  it("stores turns in one conversation and reads them back with their places", async () => {
    const id = await save(owner.id, "  What to eat\n in Đà Nẵng?  ");
    expect(await save(owner.id, "And drinks?", id)).toBe(id);

    const list = await (await listRoute()).json();
    expect(list.conversations).toEqual([
      { id, title: "What to eat in Đà Nẵng?", updatedAt: expect.any(String) },
    ]);
    const response = await readRoute(new Request(ORIGIN), context(id));
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body).toMatchObject({ id, tripId: null });
    expect(body.messages.map((message: { role: string }) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(body.messages[1]).toEqual({
      role: "assistant",
      content: "Answer to   What to eat\n in Đà Nẵng?  ",
      places: [place],
    });
  });

  it("never shows, extends or deletes somebody else's conversation", async () => {
    const id = await save(owner.id, "Private question");

    signIn(other);
    expect((await (await listRoute()).json()).conversations).toEqual([]);
    expect((await readRoute(new Request(ORIGIN), context(id))).status).toBe(404);
    expect((await deleteOneRoute(deletion(), context(id))).status).toBe(404);
    expect((await deleteAllRoute(deletion())).status).toBe(204);
    expect(await save(other.id, "Mine", id)).not.toBe(id);

    const kept = await prisma.assistantConversation.findUniqueOrThrow({ where: { id } });
    expect(kept.messages).toHaveLength(2);

    signIn(null);
    expect((await listRoute()).status).toBe(401);
    expect((await readRoute(new Request(ORIGIN), context(id))).status).toBe(401);
  });

  it("deletes one or all, only from the same origin", async () => {
    const first = await save(owner.id, "One");
    await save(owner.id, "Two");
    await save(other.id, "Theirs");

    expect((await deleteAllRoute(deletion("https://evil.test"))).status).toBe(403);
    expect((await deleteOneRoute(deletion(), context(first))).status).toBe(204);
    expect(await prisma.assistantConversation.count({ where: { userId: owner.id } })).toBe(1);
    expect((await deleteAllRoute(deletion())).status).toBe(204);
    expect(await prisma.assistantConversation.count()).toBe(1);
  });

  it("keeps only the newest conversations and messages", async () => {
    const first = await save(owner.id, "Oldest");
    for (let index = 0; index < ASSISTANT_CONVERSATIONS_MAX; index += 1) {
      await save(owner.id, `Question ${index}`);
    }
    expect(await prisma.assistantConversation.count()).toBe(ASSISTANT_CONVERSATIONS_MAX);
    expect(await prisma.assistantConversation.findUnique({ where: { id: first } })).toBeNull();

    const long = await save(owner.id, "Start");
    for (let index = 0; index < ASSISTANT_STORED_MESSAGES_MAX / 2; index += 1) {
      await save(owner.id, `Follow-up ${index}`, long);
    }
    const row = await prisma.assistantConversation.findUniqueOrThrow({ where: { id: long } });
    expect(row.messages).toHaveLength(ASSISTANT_STORED_MESSAGES_MAX);
    expect((row.messages as { content: string }[])[0].content).toBe("Follow-up 0");
    expect(row.title).toBe("Start");
  });
});
