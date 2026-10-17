import { createHmac, randomBytes, randomUUID } from "node:crypto";

import { createClient, type LiveblocksError, type Status } from "@liveblocks/client";
import { Liveblocks, WebhookHandler, type RoomAccesses } from "@liveblocks/node";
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
  throw new Error("LIVEBLOCKS_SECRET_KEY is required for the isolated Liveblocks provider spike.");
}

const liveblocks = new Liveblocks({ secret });
const runId = `${Date.now()}-${randomUUID().slice(0, 8)}`;
const roomsToDelete = new Set<string>();

const initialSnapshot: PlanDocumentSnapshot = {
  schemaVersion: 1,
  days: [
    {
      id: "day-1",
      dayIndex: 1,
      date: "2026-10-01",
      notes: "Initial day",
      items: [
        {
          id: "item-1",
          placeId: "place-1",
          order: 0,
          startTime: "09:00",
          notes: "Initial item",
        },
      ],
    },
  ],
};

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

function roomId(label: string): string {
  const id = `trip:m4-spike-${label}-${runId}`;
  roomsToDelete.add(id);
  return id;
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  message: string,
  timeoutMs = 8_000,
): Promise<void> {
  const startedAt = Date.now();
  while (!(await predicate())) {
    if (Date.now() - startedAt > timeoutMs) throw new Error(`Timed out: ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function fetchSnapshot(targetRoomId: string): Promise<PlanDocumentSnapshot> {
  const binary = await liveblocks.getYjsDocumentAsBinaryUpdate(targetRoomId);
  return decodePlanSnapshot(new Uint8Array(binary));
}

async function createPrivateRoom(
  targetRoomId: string,
  usersAccesses: RoomAccesses = {},
): Promise<void> {
  await liveblocks.createRoom(targetRoomId, {
    defaultAccesses: [],
    usersAccesses,
    metadata: { purpose: "tripshare-m4-spike" },
  });
}

async function initializeRoom(targetRoomId: string): Promise<void> {
  await liveblocks.sendYjsBinaryUpdate(targetRoomId, encodePlanDocument(initialSnapshot));
}

async function connectYjsClient(targetRoomId: string, userId: string): Promise<ConnectedYjsClient> {
  const client = createClient({
    authEndpoint: async (requestedRoom) => {
      if (requestedRoom !== targetRoomId) {
        return { error: "forbidden", reason: "Unexpected room." };
      }
      const response = await liveblocks.identifyUser(userId);
      if (response.status !== 200) throw response.error ?? new Error("Liveblocks auth failed.");
      return JSON.parse(response.body) as { token: string };
    },
    throttle: 100,
  });
  const { room, leave } = client.enterRoom(targetRoomId, { initialPresence: {} });
  const provider = getYjsProviderForRoom(room);
  const observation: ConnectionObservation = { statuses: [room.getStatus()], errors: [] };
  room.subscribe("status", (status) => observation.statuses.push(status));
  room.subscribe("error", (error) =>
    observation.errors.push({ message: error.message, context: error.context }),
  );

  await waitFor(() => room.getStatus() === "connected", `${userId} connection`);
  await waitFor(() => provider.synced, `${userId} Yjs sync`);
  return { provider, room, leave, observation };
}

function setDayNotes(provider: LiveblocksYjsProvider, notes: string): void {
  const document = provider.getYDoc();
  const days = document.getMap("root").get("days");
  if (!(days instanceof Y.Array)) throw new Error("Canonical days array was not loaded.");
  const day = days.get(0);
  if (!(day instanceof Y.Map)) throw new Error("Canonical day was not loaded.");
  document.transact(() => day.set("notes", notes));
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

async function disposeConnection(connection: ConnectedYjsClient): Promise<void> {
  connection.provider.destroy();
  connection.leave();
  await new Promise((resolve) => setTimeout(resolve, 50));
}

afterAll(async () => {
  for (const targetRoomId of roomsToDelete) {
    try {
      await liveblocks.deleteRoom(targetRoomId);
    } catch {
      // Cleanup remains best-effort so an observed provider failure is not hidden.
    }
  }
  await prisma.$disconnect();
});

describe("M4 Liveblocks/Yjs provider spike", () => {
  test("A2 creates a private room and round-trips canonical binary Yjs updates", async () => {
    const targetRoomId = roomId("binary");
    await createPrivateRoom(targetRoomId);
    await initializeRoom(targetRoomId);

    expect(await fetchSnapshot(targetRoomId)).toEqual(initialSnapshot);

    const currentBinary = await liveblocks.getYjsDocumentAsBinaryUpdate(targetRoomId);
    const document = new Y.Doc();
    Y.applyUpdate(document, new Uint8Array(currentBinary));
    const stateVector = Y.encodeStateVector(document);
    const day = (document.getMap("root").get("days") as Y.Array<Y.Map<unknown>>).get(0);
    document.transact(() => day.set("notes", "Updated through binary API"));
    await liveblocks.sendYjsBinaryUpdate(
      targetRoomId,
      Y.encodeStateAsUpdate(document, stateVector),
    );

    await waitFor(
      async () =>
        (await fetchSnapshot(targetRoomId)).days[0]?.notes === "Updated through binary API",
      "server binary update convergence",
    );
  });

  test("A9 bootstraps idempotently and never sends stale SQL state over a live document", async () => {
    const targetRoomId = roomId("bootstrap");
    const sqlState = encodePlanDocument(initialSnapshot);

    async function bootstrap(): Promise<"initialized" | "existing"> {
      await liveblocks.createRoom(
        targetRoomId,
        { defaultAccesses: [], metadata: { purpose: "tripshare-m4-spike" } },
        { idempotent: true },
      );
      try {
        await fetchSnapshot(targetRoomId);
        return "existing";
      } catch {
        await liveblocks.sendYjsBinaryUpdate(targetRoomId, sqlState);
        return "initialized";
      }
    }

    const results = await Promise.all([bootstrap(), bootstrap()]);
    expect(results).toContain("initialized");
    expect(await fetchSnapshot(targetRoomId)).toEqual(initialSnapshot);

    const document = new Y.Doc();
    Y.applyUpdate(
      document,
      new Uint8Array(await liveblocks.getYjsDocumentAsBinaryUpdate(targetRoomId)),
    );
    const stateVector = Y.encodeStateVector(document);
    const day = (document.getMap("root").get("days") as Y.Array<Y.Map<unknown>>).get(0);
    document.transact(() => day.set("notes", "Live state is newer"));
    await liveblocks.sendYjsBinaryUpdate(
      targetRoomId,
      Y.encodeStateAsUpdate(document, stateVector),
    );
    expect(await bootstrap()).toBe("existing");
    expect((await fetchSnapshot(targetRoomId)).days[0]?.notes).toBe("Live state is newer");
  });

  test("A3/A4 observes active write downgrade and complete access removal", async () => {
    const targetRoomId = roomId("permissions");
    const ownerId = `owner-${runId}`;
    const memberId = `member-${runId}`;
    await createPrivateRoom(targetRoomId, {
      [ownerId]: ["*:write"],
      [memberId]: ["*:write"],
    });
    await initializeRoom(targetRoomId);

    const owner = await connectYjsClient(targetRoomId, ownerId);
    const member = await connectYjsClient(targetRoomId, memberId);
    try {
      expect(owner.room.getSelf()?.canWrite).toBe(true);
      expect(member.room.getSelf()?.canWrite).toBe(true);

      setDayNotes(member.provider, "Member write before downgrade");
      await waitFor(
        async () =>
          (await fetchSnapshot(targetRoomId)).days[0]?.notes === "Member write before downgrade",
        "member write before downgrade",
      );

      await liveblocks.updateRoom(targetRoomId, {
        usersAccesses: { [memberId]: ["*:read"] },
      });
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      const canWriteChangedWithoutReconnect = member.room.getSelf()?.canWrite === false;
      setDayNotes(member.provider, "Write after downgrade before reconnect");
      await new Promise((resolve) => setTimeout(resolve, 800));
      const writeAcceptedBeforeReconnect =
        (await fetchSnapshot(targetRoomId)).days[0]?.notes ===
        "Write after downgrade before reconnect";

      member.room.reconnect();
      await waitFor(
        () => member.room.getStatus() === "connected",
        "member reconnect after downgrade",
      );
      await waitFor(
        () => member.room.getSelf()?.canWrite === false,
        "member canWrite after reconnect",
      );
      const notesBeforeReadOnlyAttempt = (await fetchSnapshot(targetRoomId)).days[0]?.notes;
      setDayNotes(member.provider, "Rejected write after reconnect");
      await new Promise((resolve) => setTimeout(resolve, 800));
      expect((await fetchSnapshot(targetRoomId)).days[0]?.notes).toBe(notesBeforeReadOnlyAttempt);

      await liveblocks.updateRoom(targetRoomId, {
        usersAccesses: { [memberId]: null },
      });
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      const disconnectedWithoutReconnect = member.room.getStatus() === "disconnected";
      member.room.reconnect();
      await waitFor(
        () => member.room.getStatus() === "disconnected",
        "member disconnection after access removal",
      );
      expect(owner.room.getStatus()).toBe("connected");

      console.info(
        "LIVEBLOCKS_T1_OBSERVATION",
        JSON.stringify({
          canWriteChangedWithoutReconnect,
          writeAcceptedBeforeReconnect,
          canWriteAfterReconnect: false,
          disconnectedWithoutReconnect,
          finalStatus: member.room.getStatus(),
          statuses: member.observation.statuses,
          errors: member.observation.errors,
        }),
      );
    } finally {
      await disposeConnection(member);
      await disposeConnection(owner);
    }
  });

  test("A3 denies an unauthorized identity", async () => {
    const targetRoomId = roomId("unauthorized");
    await createPrivateRoom(targetRoomId);
    await initializeRoom(targetRoomId);
    const userId = `unauthorized-${runId}`;
    const client = createClient({
      authEndpoint: async () => {
        const response = await liveblocks.identifyUser(userId);
        return JSON.parse(response.body) as { token: string };
      },
      throttle: 100,
    });
    const { room, leave } = client.enterRoom(targetRoomId, { initialPresence: {} });
    const errors: Array<{ message: string; context: LiveblocksError["context"] }> = [];
    room.subscribe("error", (error) =>
      errors.push({ message: error.message, context: error.context }),
    );
    await waitFor(() => room.getStatus() === "disconnected", "unauthorized rejection");
    expect(room.getSelf()).toBeNull();
    expect(errors.length).toBeGreaterThan(0);
    console.info(
      "LIVEBLOCKS_UNAUTHORIZED_OBSERVATION",
      JSON.stringify({ status: room.getStatus(), errors }),
    );
    leave();
  });

  test("A5 debounces a payload-free sync hint and fetches the server document", async () => {
    const tripId = `m4-spike-sync-${runId}`;
    const targetRoomId = `trip:${tripId}`;
    roomsToDelete.add(targetRoomId);
    const ownerId = `sync-owner-${runId}`;
    await createPrivateRoom(targetRoomId, { [ownerId]: ["*:write"] });
    await initializeRoom(targetRoomId);
    const owner = await connectYjsClient(targetRoomId, ownerId);

    try {
      const receivedHints: Array<{
        tripId: string;
        elapsedMs: number;
        snapshot: PlanDocumentSnapshot;
      }> = [];
      const startedAt = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const updateListener = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(async () => {
          const hint = { tripId };
          expect(Object.keys(hint)).toEqual(["tripId"]);
          const derivedRoomId = `trip:${hint.tripId}`;
          const snapshot = await fetchSnapshot(derivedRoomId);
          receivedHints.push({ tripId: hint.tripId, elapsedMs: Date.now() - startedAt, snapshot });
        }, 2_000);
      };
      owner.provider.getYDoc().on("update", updateListener);

      setDayNotes(owner.provider, "Debounced authoritative fetch");
      await new Promise((resolve) => setTimeout(resolve, 1_850));
      expect(receivedHints).toHaveLength(0);
      await waitFor(() => receivedHints.length === 1, "two-second sync hint", 4_000);
      expect(receivedHints[0]?.elapsedMs).toBeGreaterThanOrEqual(1_950);
      expect(receivedHints[0]?.snapshot.days[0]?.notes).toBe("Debounced authoritative fetch");
      owner.provider.getYDoc().off("update", updateListener);
    } finally {
      await disposeConnection(owner);
    }
  });

  test("A6 validates signed YDocUpdated webhook requests with the installed SDK", () => {
    const secretBytes = randomBytes(32);
    const webhookSecret = `whsec_${secretBytes.toString("base64")}`;
    const handler = new WebhookHandler(webhookSecret);
    const webhookId = "m4-spike-webhook";
    const timestamp = Math.floor(Date.now() / 1_000).toString();
    const rawBody = JSON.stringify({
      type: "ydocUpdated",
      data: {
        projectId: "m4-spike-project",
        roomId: "trip:m4-spike",
        updatedAt: new Date().toISOString(),
      },
    });
    const signature = createHmac("sha256", secretBytes)
      .update(`${webhookId}.${timestamp}.${rawBody}`)
      .digest("base64");
    const headers = {
      "webhook-id": webhookId,
      "webhook-timestamp": timestamp,
      "webhook-signature": `v1,${signature}`,
    };

    expect(handler.verifyRequest({ headers, rawBody }).type).toBe("ydocUpdated");
    expect(() =>
      handler.verifyRequest({
        headers: { ...headers, "webhook-signature": "v1,invalid" },
        rawBody,
      }),
    ).toThrow(/Invalid signature/);
  });

  test("A7 serializes per-Trip work with a PostgreSQL advisory transaction lock", async () => {
    const targetRoomId = roomId("serialization");
    await createPrivateRoom(targetRoomId);
    await initializeRoom(targetRoomId);
    const sequence: string[] = [];
    let releaseFirst: (() => void) | undefined;
    const firstMayFinish = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const runLocked = (label: string, hold = false) =>
      prisma.$transaction(
        async (transaction) => {
          await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tripshare:m4-sync'), hashtext(${targetRoomId}))`;
          sequence.push(`${label}:acquired`);
          const fetchStartedAt = Date.now();
          await liveblocks.getYjsDocumentAsBinaryUpdate(targetRoomId);
          sequence.push(`${label}:fetched:${Date.now() - fetchStartedAt}`);
          if (hold) await firstMayFinish;
          sequence.push(`${label}:commit`);
        },
        { timeout: 10_000 },
      );

    const first = runLocked("first", true);
    await waitFor(() => sequence.includes("first:acquired"), "first advisory lock");
    const second = runLocked("second");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(sequence).not.toContain("second:acquired");
    releaseFirst?.();
    await Promise.all([first, second]);
    expect(sequence.indexOf("first:commit")).toBeLessThan(sequence.indexOf("second:acquired"));
    console.info("LIVEBLOCKS_T3_OBSERVATION", JSON.stringify({ sequence }));
  });

  test("A8 proves a temporary write freeze cannot prevent a later dangling Place reference", async () => {
    const targetRoomId = roomId("place-delete");
    const ownerId = `place-owner-${runId}`;
    await createPrivateRoom(targetRoomId, { [ownerId]: ["*:write"] });
    await initializeRoom(targetRoomId);
    const owner = await connectYjsClient(targetRoomId, ownerId);
    try {
      await liveblocks.updateRoom(targetRoomId, {
        usersAccesses: { [ownerId]: ["*:read"] },
      });
      owner.room.reconnect();
      await waitFor(() => owner.room.getStatus() === "connected", "owner reconnect for freeze");
      await waitFor(() => owner.room.getSelf()?.canWrite === false, "owner temporary freeze");
      expect((await fetchSnapshot(targetRoomId)).days[0]?.items).toHaveLength(1);

      await liveblocks.updateRoom(targetRoomId, {
        usersAccesses: { [ownerId]: ["*:write"] },
      });
      owner.room.reconnect();
      await waitFor(() => owner.room.getStatus() === "connected", "owner reconnect after freeze");
      await waitFor(() => owner.room.getSelf()?.canWrite === true, "owner write restore");
      addItem(owner.provider, "item-after-delete", "place-deleted-in-sql");
      await waitFor(
        async () =>
          (await fetchSnapshot(targetRoomId)).days[0]?.items.some(
            (item) => item.placeId === "place-deleted-in-sql",
          ) ?? false,
        "post-delete dangling reference accepted by provider",
      );

      console.info(
        "LIVEBLOCKS_T4_OBSERVATION",
        JSON.stringify({
          providerAcceptedUnknownPlaceId: true,
          serverSideSemanticYjsValidation: false,
        }),
      );
    } finally {
      await disposeConnection(owner);
    }
  });
});
