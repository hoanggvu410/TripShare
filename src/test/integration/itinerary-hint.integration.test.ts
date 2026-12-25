// WA-F2: the routine itinerary-sync hint and the Liveblocks webhook answer "nothing to persist"
// without the per-Trip advisory lock, and any reason runs the unchanged full sync. Uses the real
// Liveblocks test project (like realtime-auth.integration.test.ts); a second database transaction
// holds the advisory lock to stand in for a slow full sync, and spies prove which provider calls
// are made.
import { createHmac, randomBytes } from "node:crypto";

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import * as Y from "yjs";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { POST as webhookRoute } from "@/app/api/v1/liveblocks/webhook/route";
import { POST as hintRoute } from "@/app/api/v1/trips/[tripId]/itinerary-sync/route";
import { TripRole, UserStatus } from "@/generated/prisma/client";
import { encodeDateIntent, newDateIntent } from "@/modules/planning/domain/date-intent";
import { setPlanDayNotes } from "@/modules/planning/domain/yjs-mutations";
import {
  decodePlanDocument,
  decodePlanSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import {
  canonicalRoomId,
  getRoomOrNull,
  liveblocksServer,
  lockTripRealtime,
} from "@/modules/collaboration/server";
import { syncItinerary } from "@/modules/planning/server";
import { createTrip } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { authorizeRealtime } from "@/test/support/composed-services";

const EMAIL_PREFIX = "hint-";
const rooms: string[] = [];
const previousSecret = process.env.LIVEBLOCKS_WEBHOOK_SECRET;

async function user(label: string) {
  return prisma.user.create({
    data: {
      name: `Hint ${label}`,
      email: `${EMAIL_PREFIX}${label}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
}

/** OWNER + MEMBER Trip (EDIT), 3 days. `connected` runs the full sync once, as a first Plan open does. */
async function fixture({ connected = true } = {}) {
  const owner = await user("owner");
  const member = await user("member");
  const trip = await createTrip(owner.id, {
    name: "Hint test",
    destination: "Hue",
    description: null,
    startDate: "2026-06-10",
    endDate: "2026-06-12",
    currency: "VND",
  });
  await prisma.tripMember.create({
    data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
  });
  rooms.push(trip.id);
  if (connected) await syncItinerary(trip.id, owner.id);
  return { owner, member, trip, roomId: canonicalRoomId(trip.id) };
}

async function roomSnapshot(roomId: string) {
  return decodePlanSnapshot(
    new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId)),
  );
}

async function editRoom(roomId: string, edit: (document: Y.Doc) => void) {
  const binary = new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId));
  const document = decodePlanDocument(binary);
  const vector = Y.encodeStateVector(document);
  edit(document);
  await liveblocksServer().sendYjsBinaryUpdate(roomId, Y.encodeStateAsUpdate(document, vector));
}

const WRITES = [
  "createRoom",
  "updateRoom",
  "updateRoomId",
  "deleteRoom",
  "sendYjsBinaryUpdate",
] as const;

function spyProvider() {
  const client = liveblocksServer();
  return Object.fromEntries(
    [...WRITES, "getRoom", "getYjsDocumentAsBinaryUpdate", "identifyUser"].map((method) => [
      method,
      vi.spyOn(client, method as "getRoom"),
    ]),
  ) as unknown as Record<string, MockInstance>;
}

function hintLogs(info: MockInstance) {
  return info.mock.calls
    .map(([line]) => {
      try {
        return JSON.parse(String(line)) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter((entry): entry is Record<string, unknown> => entry?.event === "realtime_hint");
}

/**
 * Holds the Trip advisory lock in its own transaction, like a slow full sync, until released.
 * Resolves once the lock is held.
 */
async function holdLock(tripId: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held!: () => void;
  const acquired = new Promise<void>((resolve) => (held = resolve));
  const finished = prisma.$transaction(
    async (transaction) => {
      await lockTripRealtime(transaction, tripId);
      held();
      await gate;
    },
    { timeout: 60_000 },
  );
  await acquired;
  return { release, finished };
}

/** Rejects if `work` does not finish within `ms`; used to prove nothing waits on a held lock. */
async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`still waiting after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function hintRequest(tripId: string) {
  return hintRoute(
    new Request(`http://localhost/api/v1/trips/${tripId}/itinerary-sync`, {
      method: "POST",
      headers: { origin: getAuthEnvironment().APP_URL, "content-type": "application/json" },
      body: "{}",
    }),
    { params: Promise.resolve({ tripId }) },
  );
}

function signedWebhook(roomId: string) {
  const secretBytes = randomBytes(32);
  process.env.LIVEBLOCKS_WEBHOOK_SECRET = `whsec_${secretBytes.toString("base64")}`;
  const id = crypto.randomUUID();
  const timestamp = Math.floor(Date.now() / 1_000).toString();
  const body = JSON.stringify({
    type: "ydocUpdated",
    data: { projectId: "test-project", roomId, updatedAt: new Date().toISOString() },
  });
  const digest = createHmac("sha256", secretBytes)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");
  return new Request("http://localhost/api/v1/liveblocks/webhook", {
    method: "POST",
    headers: {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${digest}`,
    },
    body,
  });
}

beforeEach(() => {
  authMock.mockReset();
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (previousSecret === undefined) delete process.env.LIVEBLOCKS_WEBHOOK_SECRET;
  else process.env.LIVEBLOCKS_WEBHOOK_SECRET = previousSecret;
  for (const tripId of rooms.splice(0)) {
    for (const roomId of [canonicalRoomId(tripId), `${canonicalRoomId(tripId)}:quarantine`]) {
      if (await getRoomOrNull(roomId)) await liveblocksServer().deleteRoom(roomId);
    }
    await prisma.itinerary.deleteMany({ where: { tripId } });
    await prisma.trip.deleteMany({ where: { id: tripId } });
  }
  await prisma.user.deleteMany({ where: { email: { startsWith: EMAIL_PREFIX } } });
});

afterAll(async () => prisma.$disconnect());

describe("WA-F2 hint with nothing to persist", () => {
  it("answers 200 without the advisory lock and writes nothing to Liveblocks or SQL", async () => {
    const { owner, member, trip } = await fixture();
    const before = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: trip.id } });
    const info = vi.spyOn(console, "info");
    const provider = spyProvider();
    const holder = await holdLock(trip.id);
    try {
      authMock.mockResolvedValue({ user: { id: member.id } });
      const response = await within(hintRequest(trip.id), 15_000);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ tripId: trip.id, dayCount: 3 });
      authMock.mockResolvedValue({ user: { id: owner.id } });
      expect((await within(hintRequest(trip.id), 15_000)).status).toBe(200);
    } finally {
      holder.release();
      await holder.finished;
    }

    for (const method of WRITES) expect(provider[method], method).not.toHaveBeenCalled();
    const after = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: trip.id } });
    expect(after.updatedAt).toEqual(before.updatedAt);
    const logs = hintLogs(info);
    expect(logs).toHaveLength(2);
    for (const log of logs) {
      expect(log).toMatchObject({ outcome: "ok", source: "hint", path: "fast" });
      const steps = (log.steps as Array<{ step: string }>).map((entry) => entry.step);
      expect(steps).toEqual(expect.arrayContaining(["hint.check", "db.access", "db.snapshot"]));
      expect(steps).not.toContain("db.lock");
      expect(steps.some((step) => step.startsWith("sync."))).toBe(false);
      for (const id of [trip.id, owner.id, member.id]) {
        expect(JSON.stringify(log)).not.toContain(id);
      }
    }
  });

  it("answers a webhook no-op event 204 without the lock, and still persists a real edit", async () => {
    const { trip, roomId } = await fixture();
    const info = vi.spyOn(console, "info");
    const provider = spyProvider();
    const holder = await holdLock(trip.id);
    try {
      const response = await within(webhookRoute(signedWebhook(roomId)), 15_000);
      expect(response.status).toBe(204);
    } finally {
      holder.release();
      await holder.finished;
    }
    for (const method of WRITES) expect(provider[method], method).not.toHaveBeenCalled();
    expect(hintLogs(info)[0]).toMatchObject({ outcome: "ok", source: "webhook", path: "fast" });

    const dayId = (await roomSnapshot(roomId)).days[0].id;
    await editRoom(roomId, (document) => setPlanDayNotes(document, dayId, "Bring a raincoat"));
    expect((await webhookRoute(signedWebhook(roomId))).status).toBe(204);
    expect((await prisma.itinerary.findUniqueOrThrow({ where: { id: dayId } })).notes).toBe(
      "Bring a raincoat",
    );
    expect(hintLogs(info)[1]).toMatchObject({ path: "full", reason: "read_model_stale" });
  });

  it("acknowledges a webhook for a Trip this database does not own without touching Liveblocks", async () => {
    const foreignTripId = `foreign-${crypto.randomUUID()}`;
    const info = vi.spyOn(console, "info");
    const provider = spyProvider();
    expect((await webhookRoute(signedWebhook(canonicalRoomId(foreignTripId)))).status).toBe(204);
    for (const method of [...WRITES, "getRoom", "getYjsDocumentAsBinaryUpdate"]) {
      expect(provider[method], method).not.toHaveBeenCalled();
    }
    expect(hintLogs(info)).toHaveLength(0);
  });

  it("rejects outsiders, banned members and unknown Trips before any provider call", async () => {
    const { member, trip } = await fixture();
    const outsider = await user("outsider");
    await prisma.user.update({ where: { id: member.id }, data: { status: UserStatus.BANNED } });
    const provider = spyProvider();

    authMock.mockResolvedValue({ user: { id: outsider.id } });
    expect((await hintRequest(trip.id)).status).toBe(403);
    authMock.mockResolvedValue({ user: { id: member.id } });
    expect((await hintRequest(trip.id)).status).toBe(403);
    authMock.mockResolvedValue({ user: { id: outsider.id } });
    expect((await hintRequest(`missing-${crypto.randomUUID()}`)).status).toBe(404);
    for (const method of Object.keys(provider))
      expect(provider[method], method).not.toHaveBeenCalled();
  });
});

describe("WA-F2 hint with something to do runs the unchanged full sync", () => {
  it("repairs a pending date intent", async () => {
    const { owner, trip, roomId } = await fixture();
    const intent = newDateIntent(
      owner.id,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
      "SHIFT",
    );
    await liveblocksServer().updateRoom(roomId, {
      metadata: { pendingDateChange: encodeDateIntent(intent) },
    });
    const info = vi.spyOn(console, "info");
    authMock.mockResolvedValue({ user: { id: owner.id } });

    expect((await hintRequest(trip.id)).status).toBe(200);

    expect((await roomSnapshot(roomId)).days.map((day) => day.date)).toEqual([
      "2026-06-11",
      "2026-06-12",
      "2026-06-13",
    ]);
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).startDate.toISOString(),
    ).toContain("2026-06-11");
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
    expect(hintLogs(info)[0]).toMatchObject({ path: "full", reason: "date_pending" });
    expect((await hintRequest(trip.id)).status).toBe(200);
    expect(hintLogs(info)[1]).toMatchObject({ path: "fast" });
  });

  it("rejects a forged date intent with the full sync's 409", async () => {
    const { owner, trip, roomId } = await fixture();
    await liveblocksServer().updateRoom(roomId, { metadata: { pendingDateChange: "not-json" } });
    authMock.mockResolvedValue({ user: { id: owner.id } });
    const response = await hintRequest(trip.id);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "UNAUTHORIZED_DATE_STATE" } });
  });

  it("repairs room ACL drift", async () => {
    const { owner, trip, roomId } = await fixture();
    const joined = await user("joined");
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: joined.id, role: TripRole.MEMBER },
    });
    await liveblocksServer().updateRoom(roomId, { usersAccesses: { stranger: ["*:write"] } });
    const info = vi.spyOn(console, "info");
    authMock.mockResolvedValue({ user: { id: owner.id } });

    expect((await hintRequest(trip.id)).status).toBe(200);

    const room = await liveblocksServer().getRoom(roomId);
    expect(room.usersAccesses[joined.id]).toEqual(["*:write"]);
    expect(room.usersAccesses.stranger).toBeUndefined();
    expect(hintLogs(info)[0]).toMatchObject({ path: "full", reason: "acl" });
  });

  it("persists a Yjs edit the read model has not seen", async () => {
    const { owner, trip, roomId } = await fixture();
    const dayId = (await roomSnapshot(roomId)).days[0].id;
    await editRoom(roomId, (document) => setPlanDayNotes(document, dayId, "Pack light"));
    const info = vi.spyOn(console, "info");
    authMock.mockResolvedValue({ user: { id: owner.id } });

    expect((await hintRequest(trip.id)).status).toBe(200);

    expect((await prisma.itinerary.findUniqueOrThrow({ where: { id: dayId } })).notes).toBe(
      "Pack light",
    );
    expect(hintLogs(info)[0]).toMatchObject({ path: "full", reason: "read_model_stale" });
  });

  it("creates a missing room", async () => {
    const { owner, trip, roomId } = await fixture({ connected: false });
    expect(await getRoomOrNull(roomId)).toBeNull();
    const info = vi.spyOn(console, "info");
    authMock.mockResolvedValue({ user: { id: owner.id } });

    expect((await hintRequest(trip.id)).status).toBe(200);

    expect((await roomSnapshot(roomId)).days).toHaveLength(3);
    expect(await prisma.itinerary.count({ where: { tripId: trip.id } })).toBe(3);
    expect(hintLogs(info)[0]).toMatchObject({ path: "full", reason: "room_missing" });
  });

  it("recovers a room left in quarantine by an interrupted cutover", async () => {
    const { owner, member, trip, roomId } = await fixture();
    const before = await roomSnapshot(roomId);
    const quarantineId = `${roomId}:quarantine`;
    const room = await liveblocksServer().getRoom(roomId);
    await liveblocksServer().updateRoom(roomId, {
      defaultAccesses: [],
      usersAccesses: Object.fromEntries(Object.keys(room.usersAccesses).map((id) => [id, null])),
    });
    await liveblocksServer().updateRoomId({ currentRoomId: roomId, newRoomId: quarantineId });
    const info = vi.spyOn(console, "info");
    authMock.mockResolvedValue({ user: { id: owner.id } });

    expect((await hintRequest(trip.id)).status).toBe(200);

    expect(await getRoomOrNull(quarantineId)).toBeNull();
    expect((await liveblocksServer().getRoom(roomId)).usersAccesses).toEqual({
      [owner.id]: ["*:write"],
      [member.id]: ["*:write"],
    });
    expect(await roomSnapshot(roomId)).toEqual(before);
    expect(hintLogs(info)[0]).toMatchObject({ path: "full", reason: "quarantine" });
  });

  it("waits for the Trip lock like any full sync, then repairs", async () => {
    const { owner, trip, roomId } = await fixture();
    const dayId = (await roomSnapshot(roomId)).days[0].id;
    await editRoom(roomId, (document) => setPlanDayNotes(document, dayId, "Late edit"));
    authMock.mockResolvedValue({ user: { id: owner.id } });
    const holder = await holdLock(trip.id);
    let settled = false;
    const pending = hintRequest(trip.id).then((response) => {
      settled = true;
      return response;
    });
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(settled).toBe(false);
    holder.release();
    await holder.finished;
    expect((await within(pending, 30_000)).status).toBe(200);
    expect((await prisma.itinerary.findUniqueOrThrow({ where: { id: dayId } })).notes).toBe(
      "Late edit",
    );
  });
});

describe("WA-F2 a connect is not blocked by a running sync", () => {
  it("issues credentials for a Trip that needs no repair while another request holds the lock", async () => {
    const { owner, member, trip } = await fixture();
    const info = vi.spyOn(console, "info");
    const holder = await holdLock(trip.id);
    try {
      for (const { id } of [owner, member]) {
        const body = await within(authorizeRealtime(id, trip.id), 15_000);
        expect(body).toMatchObject({ token: expect.any(String) });
      }
    } finally {
      holder.release();
      await holder.finished;
    }
    const connects = info.mock.calls
      .map(([line]) => {
        try {
          return JSON.parse(String(line)) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .filter((entry) => entry?.event === "realtime_auth");
    expect(connects).toHaveLength(2);
    for (const log of connects) {
      expect(log).toMatchObject({ outcome: "ok", path: "fast" });
      const steps = (log!.steps as Array<{ step: string }>).map((entry) => entry.step);
      expect(steps).not.toContain("db.lock");
    }
  });

  it("still waits for the lock, then repairs, when the Trip does need a repair", async () => {
    const { member, trip, roomId } = await fixture();
    const dayId = (await roomSnapshot(roomId)).days[0].id;
    await editRoom(roomId, (document) => setPlanDayNotes(document, dayId, "Edited"));
    const holder = await holdLock(trip.id);
    let settled = false;
    const pending = authorizeRealtime(member.id, trip.id).then((body) => {
      settled = true;
      return body;
    });
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(settled).toBe(false);
    holder.release();
    await holder.finished;
    expect(await within(pending, 30_000)).toMatchObject({ token: expect.any(String) });
    expect((await prisma.itinerary.findUniqueOrThrow({ where: { id: dayId } })).notes).toBe(
      "Edited",
    );
  });
});
