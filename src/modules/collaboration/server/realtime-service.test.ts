import type { RoomAccesses } from "@liveblocks/node";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/db", () => ({ prisma: {} }));

import {
  roomAccessesMatch,
  timeRealtimeStep,
} from "@/modules/collaboration/server/realtime-service";

type Room = Parameters<typeof roomAccessesMatch>[0];

const room = (usersAccesses: Record<string, string[]>, extra: Partial<Room> = {}): Room =>
  ({ defaultAccesses: [], usersAccesses, groupsAccesses: {}, ...extra }) as Room;

/** What roomAccesses derives for an OWNER and a MEMBER in VIEW mode. */
const permitted = (): RoomAccesses =>
  ({ owner: ["*:write"], viewer: ["*:read"] }) as unknown as RoomAccesses;

describe("WA-A5 roomAccessesMatch", () => {
  it("matches exactly the ACL applyRoomAccesses writes", () => {
    expect(roomAccessesMatch(room({ viewer: ["*:read"], owner: ["*:write"] }), permitted())).toBe(
      true,
    );
    expect(roomAccessesMatch(room({}), {})).toBe(true);
  });

  it("treats any difference as a mismatch so the full sync repairs it", () => {
    // A member who joined after the room was created (acceptTripInvite does not touch Liveblocks).
    expect(roomAccessesMatch(room({ owner: ["*:write"] }), permitted())).toBe(false);
    // A stale grant for a removed or disabled user.
    expect(
      roomAccessesMatch(
        room({ owner: ["*:write"], viewer: ["*:read"], gone: ["*:write"] }),
        permitted(),
      ),
    ).toBe(false);
    // EDIT → VIEW not yet reflected.
    expect(roomAccessesMatch(room({ owner: ["*:write"], viewer: ["*:write"] }), permitted())).toBe(
      false,
    );
    expect(
      roomAccessesMatch(
        room({ owner: ["*:write"], viewer: ["*:read"] }, { defaultAccesses: ["room:read"] }),
        permitted(),
      ),
    ).toBe(false);
    expect(
      roomAccessesMatch(
        room(
          { owner: ["*:write"], viewer: ["*:read"] },
          { groupsAccesses: { team: ["room:write"] } },
        ),
        permitted(),
      ),
    ).toBe(false);
    expect(
      roomAccessesMatch(room({ owner: ["*:write", "*:read"], viewer: ["*:read"] }), permitted()),
    ).toBe(false);
  });
});

describe("WA-A5 timeRealtimeStep", () => {
  it("runs the step unchanged outside realtime-auth", async () => {
    await expect(timeRealtimeStep("lb.getRoom.canonical", async () => 42)).resolves.toBe(42);
    await expect(
      timeRealtimeStep("lb.getYjs", async () => {
        throw new Error("provider down");
      }),
    ).rejects.toThrow("provider down");
  });
});
