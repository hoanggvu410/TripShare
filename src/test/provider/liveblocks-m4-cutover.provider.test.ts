import { randomUUID } from "node:crypto";

import { createClient, type LiveblocksError, type Status } from "@liveblocks/client";
import { Liveblocks, type RoomAccesses } from "@liveblocks/node";
import { getYjsProviderForRoom, type LiveblocksYjsProvider } from "@liveblocks/yjs";
import { afterAll, describe, expect, test } from "vitest";
import * as Y from "yjs";

import {
  decodePlanSnapshot,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import { prisma } from "@/shared/db";

const secret = process.env.LIVEBLOCKS_SECRET_KEY;

if (!secret) {
  throw new Error("LIVEBLOCKS_SECRET_KEY is required for the isolated Liveblocks cutover spike.");
}

const liveblocks = new Liveblocks({ secret });
const runId = `${Date.now()}-${randomUUID().slice(0, 8)}`;
const roomsToDelete = new Set<string>();
const tripsToDelete = new Set<string>();
const usersToDelete = new Set<string>();

interface ConnectionObservation {
  statuses: Status[];
  errors: Array<{ message: string; context: LiveblocksError["context"] }>;
}

interface ConnectedYjsClient {
  provider: LiveblocksYjsProvider;
  room: ReturnType<ReturnType<typeof createClient>["enterRoom"]>["room"];
  leave: () => void;
  observation: ConnectionObservation;
}

function canonicalRoomId(label: string): string {
  const id = `trip:m4-cutover-${label}-${runId}`;
  roomsToDelete.add(id);
  roomsToDelete.add(`${id}:quarantine`);
  return id;
}

function snapshot(
  notes: string,
  items: PlanDocumentSnapshot["days"][number]["items"] = [],
): PlanDocumentSnapshot {
  return {
    schemaVersion: 1,
    days: [
      {
        id: `day-${runId}`,
        dayIndex: 1,
        date: "2026-10-01",
        notes,
        items,
      },
    ],
  };
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  message: string,
  timeoutMs = 10_000,
): Promise<void> {
  const startedAt = Date.now();
  while (!(await predicate())) {
    if (Date.now() - startedAt > timeoutMs) throw new Error(`Timed out: ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function roomExists(roomId: string): Promise<boolean> {
  try {
    await liveblocks.getRoom(roomId);
    return true;
  } catch {
    return false;
  }
}

async function fetchSnapshot(roomId: string): Promise<PlanDocumentSnapshot> {
  const binary = await liveblocks.getYjsDocumentAsBinaryUpdate(roomId);
  return decodePlanSnapshot(new Uint8Array(binary));
}

async function fetchValidSnapshot(roomId: string): Promise<PlanDocumentSnapshot | null> {
  try {
    return await fetchSnapshot(roomId);
  } catch {
    return null;
  }
}

async function createPrivateRoom(
  roomId: string,
  usersAccesses: RoomAccesses,
  initialSnapshot?: PlanDocumentSnapshot,
): Promise<void> {
  await liveblocks.createRoom(
    roomId,
    {
      defaultAccesses: [],
      usersAccesses,
      metadata: { purpose: "tripshare-m4-cutover-spike" },
    },
    { idempotent: true },
  );
  if (initialSnapshot) {
    await liveblocks.sendYjsBinaryUpdate(roomId, encodePlanDocument(initialSnapshot));
  }
}

async function clearRoomAccesses(roomId: string): Promise<void> {
  const room = await liveblocks.getRoom(roomId);
  const usersAccesses = Object.fromEntries(
    Object.keys(room.usersAccesses).map((userId) => [userId, null]),
  );
  const groupsAccesses = Object.fromEntries(
    Object.keys(room.groupsAccesses).map((groupId) => [groupId, null]),
  );
  await liveblocks.updateRoom(roomId, {
    defaultAccesses: [],
    usersAccesses,
    groupsAccesses,
  });
}

async function identifyUserToken(userId: string): Promise<string> {
  const response = await liveblocks.identifyUser(userId);
  if (response.status !== 200) throw response.error ?? new Error("Liveblocks auth failed.");
  return (JSON.parse(response.body) as { token: string }).token;
}

async function connectYjsClient(roomId: string, userId: string): Promise<ConnectedYjsClient> {
  const client = createClient({
    authEndpoint: async (requestedRoom) => {
      if (requestedRoom !== roomId) {
        return { error: "forbidden", reason: "Unexpected room." };
      }
      const response = await liveblocks.identifyUser(userId);
      if (response.status !== 200) throw response.error ?? new Error("Liveblocks auth failed.");
      return JSON.parse(response.body) as { token: string };
    },
    throttle: 100,
  });
  const { room, leave } = client.enterRoom(roomId, { initialPresence: {} });
  const provider = getYjsProviderForRoom(room);
  const observation: ConnectionObservation = { statuses: [room.getStatus()], errors: [] };
  room.subscribe("status", (status) => observation.statuses.push(status));
  room.subscribe("error", (error) =>
    observation.errors.push({ message: error.message, context: error.context }),
  );
  await waitFor(() => room.getStatus() === "connected", `${userId} connection`);
  await waitFor(() => provider.synced, `${userId} provider sync`);
  return { provider, room, leave, observation };
}

async function connectYjsClientWithToken(
  roomId: string,
  token: string,
): Promise<ConnectedYjsClient> {
  const client = createClient({ authEndpoint: async () => ({ token }), throttle: 100 });
  const { room, leave } = client.enterRoom(roomId, { initialPresence: {} });
  const provider = getYjsProviderForRoom(room);
  const observation: ConnectionObservation = { statuses: [room.getStatus()], errors: [] };
  room.subscribe("status", (status) => observation.statuses.push(status));
  room.subscribe("error", (error) =>
    observation.errors.push({ message: error.message, context: error.context }),
  );
  await waitFor(() => room.getStatus() === "connected", `cached-token ${roomId} connection`);
  await waitFor(() => provider.synced, `cached-token ${roomId} provider sync`);
  return { provider, room, leave, observation };
}

async function observeTokenDenied(roomId: string, token: string) {
  const client = createClient({ authEndpoint: async () => ({ token }), throttle: 100 });
  const { room, leave } = client.enterRoom(roomId, { initialPresence: {} });
  const errors: Array<{ message: string; context: LiveblocksError["context"] }> = [];
  room.subscribe("error", (error) =>
    errors.push({ message: error.message, context: error.context }),
  );
  await waitFor(() => room.getStatus() === "disconnected", "cached-token denial");
  leave();
  return errors;
}

async function observeUnavailableRoom(roomId: string, userId: string) {
  const client = createClient({
    authEndpoint: async () => {
      const response = await liveblocks.identifyUser(userId);
      return JSON.parse(response.body) as { token: string };
    },
    throttle: 100,
  });
  const { room, leave } = client.enterRoom(roomId, { initialPresence: {} });
  const errors: Array<{ message: string; context: LiveblocksError["context"] }> = [];
  room.subscribe("error", (error) =>
    errors.push({ message: error.message, context: error.context }),
  );
  await waitFor(() => room.getStatus() === "disconnected", `${userId} unavailable room rejection`);
  const status = room.getStatus();
  leave();
  return { status, errors };
}

function addItem(provider: LiveblocksYjsProvider, id: string, placeId: string): void {
  const document = provider.getYDoc();
  const days = document.getMap("root").get("days");
  if (!(days instanceof Y.Array)) throw new Error("Canonical days array was not loaded.");
  const day = days.get(0);
  if (!(day instanceof Y.Map)) throw new Error("Canonical day was not loaded.");
  const items = day.get("items");
  if (!(items instanceof Y.Array)) throw new Error("Canonical items array was not loaded.");
  const item = new Y.Map<unknown>();
  item.set("id", id);
  item.set("placeId", placeId);
  item.set("order", items.length);
  document.transact(() => items.push([item]));
}

function setDayNotes(provider: LiveblocksYjsProvider, notes: string): void {
  const days = provider.getYDoc().getMap("root").get("days");
  if (!(days instanceof Y.Array)) throw new Error("Canonical days array was not loaded.");
  const day = days.get(0);
  if (!(day instanceof Y.Map)) throw new Error("Canonical day was not loaded.");
  provider.getYDoc().transact(() => day.set("notes", notes));
}

async function disposeConnection(connection: ConnectedYjsClient): Promise<void> {
  connection.provider.destroy();
  connection.leave();
  await new Promise((resolve) => setTimeout(resolve, 50));
}

async function recreateCanonical(
  canonicalId: string,
  quarantineId: string,
  usersAccesses: RoomAccesses,
): Promise<PlanDocumentSnapshot> {
  const selected = await fetchSnapshot(quarantineId);
  await createPrivateRoom(canonicalId, usersAccesses);
  await liveblocks.updateRoom(canonicalId, { defaultAccesses: [], usersAccesses });
  await liveblocks.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(selected));
  expect(await fetchSnapshot(canonicalId)).toEqual(selected);
  return selected;
}

async function recoverDeterministicCutover(
  canonicalId: string,
  quarantineId: string,
  usersAccesses: RoomAccesses,
): Promise<"canonical" | "recreated-from-quarantine"> {
  const quarantine = (await roomExists(quarantineId))
    ? await fetchValidSnapshot(quarantineId)
    : null;
  if (quarantine) {
    await createPrivateRoom(canonicalId, usersAccesses);
    await liveblocks.updateRoom(canonicalId, { defaultAccesses: [], usersAccesses });
    await liveblocks.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(quarantine));
    await waitFor(
      async () => (await fetchValidSnapshot(canonicalId)) !== null,
      "canonical verification after quarantine recovery",
    );
    return "recreated-from-quarantine";
  }

  const canonical = (await roomExists(canonicalId)) ? await fetchValidSnapshot(canonicalId) : null;
  if (!canonical) throw new Error("REALTIME_STATE_MISSING");
  await liveblocks.updateRoom(canonicalId, { defaultAccesses: [], usersAccesses });
  return "canonical";
}

async function createDatabaseFixture(label: string, initialSnapshot: PlanDocumentSnapshot) {
  const userId = `m4-cutover-user-${label}-${runId}`;
  const tripId = `m4-cutover-trip-${label}-${runId}`;
  const placeId = `m4-cutover-place-${label}-${runId}`;
  usersToDelete.add(userId);
  tripsToDelete.add(tripId);
  await prisma.user.create({
    data: {
      id: userId,
      email: `${label}-${runId}@tripshare.test`,
      emailVerified: new Date(),
      status: "ACTIVE",
    },
  });
  await prisma.trip.create({
    data: {
      id: tripId,
      name: `M4 cutover ${label}`,
      destination: "Cutover test",
      startDate: new Date("2026-10-01T00:00:00.000Z"),
      endDate: new Date("2026-10-01T00:00:00.000Z"),
      createdBy: userId,
      members: { create: { userId, role: "OWNER" } },
      yjsDocument: { create: { docState: Buffer.from(encodePlanDocument(initialSnapshot)) } },
      places: {
        create: {
          id: placeId,
          name: `Place ${label}`,
          latitude: 10.75,
          longitude: 106.67,
          addedBy: userId,
        },
      },
    },
  });
  return { userId, tripId, placeId };
}

afterAll(async () => {
  for (const roomId of roomsToDelete) {
    try {
      await liveblocks.deleteRoom(roomId);
    } catch {
      // Cleanup is best-effort; the room prefix remains discoverable for manual cleanup.
    }
  }
  if (tripsToDelete.size > 0) {
    await prisma.itinerary.deleteMany({ where: { tripId: { in: [...tripsToDelete] } } });
    await prisma.trip.deleteMany({ where: { id: { in: [...tripsToDelete] } } });
  }
  if (usersToDelete.size > 0) {
    await prisma.user.deleteMany({ where: { id: { in: [...usersToDelete] } } });
  }
  await prisma.$disconnect();
});

describe("M4 strict authoritative room-cutover spike", () => {
  test("server-written date intent metadata survives rename and can be copied to canonical", async () => {
    const canonicalId = canonicalRoomId("date-intent-metadata");
    const quarantineId = `${canonicalId}:quarantine`;
    const intent = JSON.stringify({
      v: 1,
      id: randomUUID(),
      a: `owner-${runId}`,
      fs: "2026-10-01",
      fe: "2026-10-02",
      ts: "2026-10-02",
      te: "2026-10-03",
      k: "S",
      p: "P",
      c: new Date().toISOString(),
    });

    await createPrivateRoom(canonicalId, {}, snapshot("date intent metadata"));
    await liveblocks.updateRoom(canonicalId, { metadata: { pendingDateChange: intent } });
    expect((await liveblocks.getRoom(canonicalId)).metadata.pendingDateChange).toBe(intent);

    await clearRoomAccesses(canonicalId);
    await liveblocks.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
    const quarantine = await liveblocks.getRoom(quarantineId);
    expect(quarantine.metadata.pendingDateChange).toBe(intent);

    await createPrivateRoom(canonicalId, {});
    await liveblocks.updateRoom(canonicalId, {
      metadata: { pendingDateChange: quarantine.metadata.pendingDateChange },
    });
    expect((await liveblocks.getRoom(canonicalId)).metadata.pendingDateChange).toBe(intent);

    await liveblocks.updateRoom(canonicalId, { metadata: { pendingDateChange: null } });
    expect((await liveblocks.getRoom(canonicalId)).metadata.pendingDateChange).toBeUndefined();
  });

  test("updateRoomId disconnects both writers and old room objects keep the old deterministic ID", async () => {
    const canonicalId = canonicalRoomId("rename");
    const quarantineId = `${canonicalId}:quarantine`;
    const ownerId = `owner-rename-${runId}`;
    const memberId = `member-rename-${runId}`;
    await createPrivateRoom(
      canonicalId,
      { [ownerId]: ["*:write"], [memberId]: ["*:write"] },
      snapshot("before rename"),
    );
    const owner = await connectYjsClient(canonicalId, ownerId);
    const member = await connectYjsClient(canonicalId, memberId);
    try {
      setDayNotes(owner.provider, "converged before rename");
      await waitFor(
        async () => (await fetchSnapshot(canonicalId)).days[0]?.notes === "converged before rename",
        "pre-rename convergence",
      );
      await liveblocks.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
      await waitFor(
        () =>
          owner.observation.errors.some((error) => error.context.code === 4006) &&
          member.observation.errors.some((error) => error.context.code === 4006),
        "room rename errors",
      );
      await waitFor(
        () =>
          owner.room.getStatus() === "disconnected" && member.room.getStatus() === "disconnected",
        "renamed room disconnection",
      );
      expect(owner.room.id).toBe(canonicalId);
      expect(member.room.id).toBe(canonicalId);
      expect(await roomExists(canonicalId)).toBe(false);
      expect(await roomExists(quarantineId)).toBe(true);

      const unavailable = await observeUnavailableRoom(canonicalId, `new-before-recreate-${runId}`);
      expect(unavailable.status).toBe("disconnected");

      addItem(owner.provider, `owner-buffered-${runId}`, `owner-place-${runId}`);
      addItem(member.provider, `member-buffered-${runId}`, `member-place-${runId}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect((await fetchSnapshot(quarantineId)).days[0]?.items).toHaveLength(0);

      await recreateCanonical(canonicalId, quarantineId, {
        [ownerId]: ["*:write"],
        [memberId]: ["*:read"],
      });
      const freshMember = await connectYjsClient(canonicalId, memberId);
      expect(freshMember.room.getSelf()?.canWrite).toBe(false);
      setDayNotes(freshMember.provider, "read-only write attempt");
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect((await fetchSnapshot(canonicalId)).days[0]?.notes).toBe("converged before rename");
      await disposeConnection(freshMember);

      expect(
        (await fetchSnapshot(canonicalId)).days[0]?.items.some(
          (item) => item.id === `member-buffered-${runId}`,
        ),
      ).toBe(false);

      owner.room.reconnect();
      await waitFor(() => owner.room.getStatus() === "connected", "stale owner reconnect");
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      const authorizedOwnerBufferedWriteReachedCanonical =
        (await fetchSnapshot(canonicalId)).days[0]?.items.some(
          (item) => item.id === `owner-buffered-${runId}`,
        ) ?? false;
      addItem(owner.provider, `owner-after-reconnect-${runId}`, `owner-place-${runId}`);
      await waitFor(
        async () =>
          (await fetchSnapshot(canonicalId)).days[0]?.items.some(
            (item) => item.id === `owner-after-reconnect-${runId}`,
          ) ?? false,
        "authorized owner write after reconnect reaching recreated canonical room",
      );
      expect((await fetchSnapshot(quarantineId)).days[0]?.items).toHaveLength(0);

      console.info(
        "LIVEBLOCKS_CUTOVER_RENAME_OBSERVATION",
        JSON.stringify({
          socketsDisconnected: true,
          clientRoomIdAfterRename: owner.room.id,
          renameErrorCodes: owner.observation.errors.map((error) => error.context.code),
          oldIdUnavailableBeforeRecreate: true,
          disconnectedWritesReachedQuarantine: false,
          revokedMemberBufferedWriteReachedCanonical: false,
          authorizedOwnerBufferedWriteReachedCanonical,
          authorizedOwnerPostReconnectWriteReachedCanonical: true,
        }),
      );
    } finally {
      await disposeConnection(member);
      await disposeConnection(owner);
    }
  });

  test("quarantine must have all accesses cleared before rename to reject cached ID tokens", async () => {
    const memberId = `member-cached-token-${runId}`;
    const token = await identifyUserToken(memberId);

    const unsafeCanonical = canonicalRoomId("unsafe-quarantine");
    const unsafeQuarantine = `${unsafeCanonical}:quarantine`;
    await createPrivateRoom(
      unsafeCanonical,
      { [memberId]: ["*:write"] },
      snapshot("unsafe quarantine"),
    );
    await liveblocks.updateRoomId({
      currentRoomId: unsafeCanonical,
      newRoomId: unsafeQuarantine,
    });
    const malicious = await connectYjsClientWithToken(unsafeQuarantine, token);
    try {
      expect(malicious.room.getSelf()?.canWrite).toBe(true);
      addItem(malicious.provider, `quarantine-write-${runId}`, `quarantine-place-${runId}`);
      await waitFor(
        async () =>
          (await fetchSnapshot(unsafeQuarantine)).days[0]?.items.some(
            (item) => item.id === `quarantine-write-${runId}`,
          ) ?? false,
        "cached-token quarantine write",
      );
    } finally {
      await disposeConnection(malicious);
    }

    const safeCanonical = canonicalRoomId("safe-quarantine");
    const safeQuarantine = `${safeCanonical}:quarantine`;
    await createPrivateRoom(
      safeCanonical,
      { [memberId]: ["*:write"] },
      snapshot("safe quarantine"),
    );
    await clearRoomAccesses(safeCanonical);
    await liveblocks.updateRoomId({ currentRoomId: safeCanonical, newRoomId: safeQuarantine });
    const errors = await observeTokenDenied(safeQuarantine, token);
    expect(errors.some((error) => error.context.code === 4001)).toBe(true);

    console.info(
      "LIVEBLOCKS_QUARANTINE_TOKEN_OBSERVATION",
      JSON.stringify({
        cachedTokenEnteredQuarantineWhenAccessRetained: true,
        cachedTokenWroteQuarantineWhenAccessRetained: true,
        cachedTokenDeniedAfterPreRenameAccessClear: true,
      }),
    );
  });

  test.each(["removed", "disabled"] as const)(
    "cutover keeps a stale %s member out of the recreated canonical room",
    async (scenario) => {
      const canonicalId = canonicalRoomId(scenario);
      const quarantineId = `${canonicalId}:quarantine`;
      const ownerId = `owner-${scenario}-${runId}`;
      const memberId = `member-${scenario}-${runId}`;
      await createPrivateRoom(
        canonicalId,
        { [ownerId]: ["*:write"], [memberId]: ["*:write"] },
        snapshot(`${scenario} baseline`),
      );
      const member = await connectYjsClient(canonicalId, memberId);
      try {
        await clearRoomAccesses(canonicalId);
        await liveblocks.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
        await waitFor(() => member.room.getStatus() === "disconnected", `${scenario} disconnect`);
        addItem(member.provider, `${scenario}-buffered-${runId}`, `${scenario}-place-${runId}`);
        await recreateCanonical(canonicalId, quarantineId, { [ownerId]: ["*:write"] });
        member.room.reconnect();
        await waitFor(
          () =>
            member.room.getStatus() === "disconnected" &&
            member.observation.errors.some((error) => error.context.code === 4001),
          `${scenario} access rejection`,
        );
        expect(
          (await fetchSnapshot(canonicalId)).days[0]?.items.some(
            (item) => item.id === `${scenario}-buffered-${runId}`,
          ),
        ).toBe(false);
      } finally {
        await disposeConnection(member);
      }
    },
  );

  test("C07 cutover isolates a disconnected socket only until an authorized stale owner reconnects", async () => {
    const emptySnapshot = snapshot("delete candidate");
    const fixture = await createDatabaseFixture("delete", emptySnapshot);
    const canonicalId = `trip:${fixture.tripId}`;
    const quarantineId = `${canonicalId}:quarantine`;
    roomsToDelete.add(canonicalId);
    roomsToDelete.add(quarantineId);
    await createPrivateRoom(canonicalId, { [fixture.userId]: ["*:write"] }, emptySnapshot);
    const staleOwner = await connectYjsClient(canonicalId, fixture.userId);
    try {
      await prisma.$transaction(
        async (transaction) => {
          await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tripshare:m4-sync'), hashtext(${fixture.tripId}))`;
          await clearRoomAccesses(canonicalId);
          await liveblocks.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
          await waitFor(
            () => staleOwner.room.getStatus() === "disconnected",
            "C07 stale disconnect",
          );
          addItem(staleOwner.provider, `stale-delete-item-${runId}`, fixture.placeId);

          const finalBoundary = await fetchSnapshot(quarantineId);
          expect(finalBoundary.days[0]?.items).toHaveLength(0);
          await transaction.place.delete({ where: { id: fixture.placeId } });
          await createPrivateRoom(canonicalId, { [fixture.userId]: ["*:write"] });
          await liveblocks.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(finalBoundary));
          const verifiedBinary = await liveblocks.getYjsDocumentAsBinaryUpdate(canonicalId);
          expect(decodePlanSnapshot(new Uint8Array(verifiedBinary)).days[0]?.items).toHaveLength(0);
          await transaction.yjsDocument.update({
            where: { tripId: fixture.tripId },
            data: { docState: Buffer.from(verifiedBinary) },
          });
          await transaction.itinerary.deleteMany({ where: { tripId: fixture.tripId } });
        },
        { timeout: 20_000 },
      );

      expect(await prisma.place.findUnique({ where: { id: fixture.placeId } })).toBeNull();
      const persisted = await prisma.yjsDocument.findUniqueOrThrow({
        where: { tripId: fixture.tripId },
      });
      expect(decodePlanSnapshot(new Uint8Array(persisted.docState)).days[0]?.items).toHaveLength(0);
      expect(
        await prisma.itineraryItem.count({ where: { itinerary: { tripId: fixture.tripId } } }),
      ).toBe(0);

      staleOwner.room.reconnect();
      await waitFor(() => staleOwner.room.getStatus() === "connected", "C07 stale owner reconnect");
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      const disconnectedBufferedWriteWasReplayed =
        (await fetchSnapshot(canonicalId)).days[0]?.items.some(
          (item) => item.id === `stale-delete-item-${runId}`,
        ) ?? false;
      addItem(staleOwner.provider, `post-delete-item-${runId}`, fixture.placeId);
      await waitFor(
        async () =>
          (await fetchSnapshot(canonicalId)).days[0]?.items.some(
            (item) => item.placeId === fixture.placeId,
          ) ?? false,
        "deleted Place reference entering recreated canonical room",
      );
      expect(await prisma.place.findUnique({ where: { id: fixture.placeId } })).toBeNull();

      console.info(
        "LIVEBLOCKS_C07_CUTOVER_OBSERVATION",
        JSON.stringify({
          deleteCommittedWithoutReference: true,
          disconnectedWriteInitiallyIsolated: true,
          disconnectedBufferedWriteWasReplayed,
          authorizedPostReconnectWriteReachedCanonical: true,
          canonicalContainsDeletedPlaceId: true,
          strictC07Invariant: false,
        }),
      );
    } finally {
      await disposeConnection(staleOwner);
    }

    const referencedSnapshot = snapshot("referenced delete", [
      {
        id: `referenced-item-${runId}`,
        placeId: `placeholder-${runId}`,
        order: 0,
        startTime: null,
        notes: null,
      },
    ]);
    const referencedFixture = await createDatabaseFixture("referenced", referencedSnapshot);
    referencedSnapshot.days[0]!.items[0]!.placeId = referencedFixture.placeId;
    await prisma.yjsDocument.update({
      where: { tripId: referencedFixture.tripId },
      data: { docState: Buffer.from(encodePlanDocument(referencedSnapshot)) },
    });
    const referencedCanonical = `trip:${referencedFixture.tripId}`;
    const referencedQuarantine = `${referencedCanonical}:quarantine`;
    roomsToDelete.add(referencedCanonical);
    roomsToDelete.add(referencedQuarantine);
    await createPrivateRoom(
      referencedCanonical,
      { [referencedFixture.userId]: ["*:write"] },
      referencedSnapshot,
    );
    await clearRoomAccesses(referencedCanonical);
    await liveblocks.updateRoomId({
      currentRoomId: referencedCanonical,
      newRoomId: referencedQuarantine,
    });
    const finalBoundary = await fetchSnapshot(referencedQuarantine);
    const inUse = finalBoundary.days.some((day) =>
      day.items.some((item) => item.placeId === referencedFixture.placeId),
    );
    expect(inUse).toBe(true);
    await recreateCanonical(referencedCanonical, referencedQuarantine, {
      [referencedFixture.userId]: ["*:write"],
    });
    expect(
      await prisma.place.findUnique({ where: { id: referencedFixture.placeId } }),
    ).not.toBeNull();
    expect(
      (await fetchSnapshot(referencedCanonical)).days[0]?.items.some(
        (item) => item.placeId === referencedFixture.placeId,
      ),
    ).toBe(true);
  });

  test("deterministic quarantine supports fail-closed auth and idempotent crash recovery", async () => {
    const ownerId = `owner-recovery-${runId}`;
    const permissions: RoomAccesses = { [ownerId]: ["*:write"] };
    const stages = [
      "before-rename",
      "after-rename",
      "after-snapshot",
      "after-empty-recreate",
      "after-initialize",
      "cleanup-pending",
    ] as const;
    const outcomes: Record<string, string> = {};

    for (const stage of stages) {
      const canonicalId = canonicalRoomId(`recovery-${stage}`);
      const quarantineId = `${canonicalId}:quarantine`;
      const expected = snapshot(`recovery ${stage}`);
      await createPrivateRoom(canonicalId, permissions, expected);
      if (stage !== "before-rename") {
        await clearRoomAccesses(canonicalId);
        await liveblocks.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
      }
      if (stage === "after-snapshot") await fetchSnapshot(quarantineId);
      if (stage === "after-empty-recreate") await createPrivateRoom(canonicalId, permissions);
      if (stage === "after-initialize" || stage === "cleanup-pending") {
        await recreateCanonical(canonicalId, quarantineId, permissions);
      }

      outcomes[stage] = await recoverDeterministicCutover(canonicalId, quarantineId, permissions);
      let recovered: PlanDocumentSnapshot | null = null;
      await waitFor(async () => {
        recovered = await fetchValidSnapshot(canonicalId);
        return recovered !== null;
      }, `recovery stage ${stage} canonical verification`);
      if (!recovered)
        throw new Error(`Recovery stage ${stage} left an invalid canonical document.`);
      expect(recovered).toEqual(expected);
      if (await roomExists(quarantineId)) {
        await liveblocks.deleteRoom(quarantineId);
        expect(await roomExists(quarantineId)).toBe(false);
      }
    }

    const authCanonical = canonicalRoomId("auth-gap");
    const authQuarantine = `${authCanonical}:quarantine`;
    await createPrivateRoom(authCanonical, permissions, snapshot("auth gap"));
    let releaseCutover: (() => void) | undefined;
    const cutoverMayFinish = new Promise<void>((resolve) => {
      releaseCutover = resolve;
    });
    const cutover = prisma
      .$transaction(
        async (transaction) => {
          await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tripshare:m4-sync'), hashtext(${authCanonical}))`;
          await clearRoomAccesses(authCanonical);
          await liveblocks.updateRoomId({
            currentRoomId: authCanonical,
            newRoomId: authQuarantine,
          });
          await cutoverMayFinish;
          throw new Error("simulated process failure after rename");
        },
        { timeout: 20_000 },
      )
      .catch((error: unknown) => error);
    await waitFor(() => roomExists(authQuarantine), "auth-gap quarantine");

    let authLockAcquired = false;
    const authAttempt = prisma.$transaction(
      async (transaction) => {
        await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tripshare:m4-sync'), hashtext(${authCanonical}))`;
        authLockAcquired = true;
        const canonicalReady =
          (await roomExists(authCanonical)) && (await fetchValidSnapshot(authCanonical)) !== null;
        const quarantineReady =
          (await roomExists(authQuarantine)) && (await fetchValidSnapshot(authQuarantine)) !== null;
        if (!canonicalReady && quarantineReady) {
          throw new Error("REALTIME_CUTOVER_IN_PROGRESS");
        }
      },
      { timeout: 20_000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(authLockAcquired).toBe(false);
    releaseCutover?.();
    await cutover;
    await expect(authAttempt).rejects.toThrow("REALTIME_CUTOVER_IN_PROGRESS");
    expect(await roomExists(authCanonical)).toBe(false);
    expect(await fetchSnapshot(authQuarantine)).toEqual(snapshot("auth gap"));
    expect(await recoverDeterministicCutover(authCanonical, authQuarantine, permissions)).toBe(
      "recreated-from-quarantine",
    );

    const rollbackFixture = await createDatabaseFixture(
      "rollback-after-sql",
      snapshot("rollback after SQL"),
    );
    const rollbackCanonical = `trip:${rollbackFixture.tripId}`;
    const rollbackQuarantine = `${rollbackCanonical}:quarantine`;
    roomsToDelete.add(rollbackCanonical);
    roomsToDelete.add(rollbackQuarantine);
    const rollbackPermissions: RoomAccesses = {
      [rollbackFixture.userId]: ["*:write"],
    };
    await createPrivateRoom(rollbackCanonical, rollbackPermissions, snapshot("rollback after SQL"));
    await expect(
      prisma.$transaction(
        async (transaction) => {
          await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tripshare:m4-sync'), hashtext(${rollbackFixture.tripId}))`;
          await clearRoomAccesses(rollbackCanonical);
          await liveblocks.updateRoomId({
            currentRoomId: rollbackCanonical,
            newRoomId: rollbackQuarantine,
          });
          await fetchSnapshot(rollbackQuarantine);
          await transaction.place.delete({ where: { id: rollbackFixture.placeId } });
          throw new Error("simulated process failure after SQL operation");
        },
        { timeout: 20_000 },
      ),
    ).rejects.toThrow("simulated process failure after SQL operation");
    expect(
      await prisma.place.findUnique({ where: { id: rollbackFixture.placeId } }),
    ).not.toBeNull();
    expect(await roomExists(rollbackCanonical)).toBe(false);
    expect(await fetchSnapshot(rollbackQuarantine)).toEqual(snapshot("rollback after SQL"));
    expect(
      await recoverDeterministicCutover(rollbackCanonical, rollbackQuarantine, rollbackPermissions),
    ).toBe("recreated-from-quarantine");

    const discovered: string[] = [];
    for await (const room of liveblocks.iterRooms({
      query: { roomId: { startsWith: `${authCanonical}` } },
    })) {
      discovered.push(room.id);
    }
    expect(discovered).toContain(authCanonical);
    expect(discovered).toContain(authQuarantine);

    console.info(
      "LIVEBLOCKS_CUTOVER_RECOVERY_OBSERVATION",
      JSON.stringify({
        outcomes,
        authDuringGap: "503 REALTIME_CUTOVER_IN_PROGRESS",
        deterministicRecoverySource: authQuarantine,
        persistentDatabaseCutoverMetadataRequired: false,
        discoveryApiFoundCanonicalAndQuarantine: true,
      }),
    );
  });
});
