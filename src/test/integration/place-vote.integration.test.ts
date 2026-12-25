import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import {
  DELETE as unvoteRoute,
  PUT as voteRoute,
} from "@/app/api/v1/trips/[tripId]/places/[placeId]/vote/route";
import { GET as listRoute } from "@/app/api/v1/trips/[tripId]/places/votes/route";
import { TripRole } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Chuyến đi có chủ, một thành viên, một người ngoài và hai địa điểm. */
async function fixture() {
  const [owner, member, outsider] = await Promise.all([
    person("Owner"),
    person("Member"),
    person("Outsider"),
  ]);
  const trip = await prisma.trip.create({
    data: {
      name: "Hội An",
      destination: "Hội An",
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      endDate: new Date("2026-12-21T00:00:00.000Z"),
      createdBy: owner.id,
      members: {
        create: [
          { userId: owner.id, role: TripRole.OWNER },
          { userId: member.id, role: TripRole.MEMBER },
        ],
      },
    },
  });
  /** Tạo một địa điểm đã lưu. */
  const place = (name: string) =>
    prisma.place.create({
      data: { tripId: trip.id, name, latitude: 15.88, longitude: 108.33, addedBy: owner.id },
    });
  const bridge = await place("Chùa Cầu");
  const market = await place("Chợ Hội An");
  return { owner, member, outsider, trip, bridge, market };
}

/** Gọi route với tư cách người dùng. */
function as(userId: string) {
  authMock.mockResolvedValue({ user: { id: userId } });
}

/** Bầu hoặc bỏ phiếu một địa điểm. */
async function vote(userId: string, tripId: string, placeId: string, on = true, from = origin) {
  as(userId);
  const request = new Request(`${origin}/api/v1/trips/${tripId}/places/${placeId}/vote`, {
    method: on ? "PUT" : "DELETE",
    headers: { origin: from },
  });
  const context = { params: Promise.resolve({ tripId, placeId }) };
  return on ? voteRoute(request, context) : unvoteRoute(request, context);
}

/** Lấy phiếu bầu của chuyến đi. */
async function list(userId: string, tripId: string) {
  as(userId);
  return listRoute(new Request(`${origin}/api/v1/trips/${tripId}/places/votes`), {
    params: Promise.resolve({ tripId }),
  });
}

beforeEach(async () => {
  authMock.mockReset();
  await clean();
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("Place votes", () => {
  it("lets members like a place once each and lists the counts", async () => {
    const { owner, member, trip, bridge } = await fixture();

    const first = await vote(owner.id, trip.id, bridge.id);
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(await first.json()).toEqual({
      placeId: bridge.id,
      count: 1,
      mine: true,
      voterIds: [owner.id],
    });
    // Idempotent: a second like changes nothing.
    expect((await (await vote(owner.id, trip.id, bridge.id)).json()).count).toBe(1);
    expect((await (await vote(member.id, trip.id, bridge.id)).json()).count).toBe(2);

    expect(await (await list(member.id, trip.id)).json()).toEqual({
      [bridge.id]: { placeId: bridge.id, count: 2, mine: true, voterIds: [owner.id, member.id] },
    });

    const undone = await (await vote(member.id, trip.id, bridge.id, false)).json();
    expect(undone).toEqual({ placeId: bridge.id, count: 1, mine: false, voterIds: [owner.id] });
    expect((await (await vote(member.id, trip.id, bridge.id, false)).json()).count).toBe(1);
  });

  it("hides the trip from outsiders and refuses foreign, archived or cross-site votes", async () => {
    const { owner, outsider, trip, bridge, market } = await fixture();
    expect((await list(outsider.id, trip.id)).status).toBe(403);
    expect((await vote(outsider.id, trip.id, bridge.id)).status).toBe(403);

    const other = await prisma.trip.create({
      data: {
        name: "Other",
        destination: "Huế",
        startDate: new Date("2026-12-20T00:00:00.000Z"),
        endDate: new Date("2026-12-21T00:00:00.000Z"),
        createdBy: outsider.id,
        members: { create: [{ userId: outsider.id, role: TripRole.OWNER }] },
      },
    });
    // A place id from another trip is unknown here.
    expect((await vote(outsider.id, other.id, bridge.id)).status).toBe(404);

    await prisma.place.update({ where: { id: market.id }, data: { archivedAt: new Date() } });
    expect((await vote(owner.id, trip.id, market.id)).status).toBe(404);
    expect((await vote(owner.id, trip.id, bridge.id, true, "https://evil.example")).status).toBe(
      403,
    );
    expect(await prisma.placeVote.count()).toBe(0);
  });

  it("stops counting a vote once its member leaves", async () => {
    const { owner, member, trip, bridge } = await fixture();
    await vote(owner.id, trip.id, bridge.id);
    await vote(member.id, trip.id, bridge.id);
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: member.id } },
    });

    expect(await (await list(owner.id, trip.id)).json()).toEqual({
      [bridge.id]: { placeId: bridge.id, count: 1, mine: true, voterIds: [owner.id] },
    });
  });
});
