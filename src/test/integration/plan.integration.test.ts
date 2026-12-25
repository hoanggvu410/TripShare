import { access } from "node:fs/promises";
import path from "node:path";

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as placeSearchRoute } from "@/app/api/v1/trips/[tripId]/place-search/route";
import {
  createComment,
  deleteComment,
  listComments,
  getMaterializedItinerary,
  createPlace,
  deletePlace,
  getPlace,
  listPlaces,
  searchPlaces,
  updatePlace,
} from "@/modules/planning/server";
import {
  removeTripMember,
  createTrip,
  deleteTrip,
  updateTripPlanMode,
} from "@/modules/trips/server";
import { PlanMode, Prisma, TripRole, UserStatus } from "@/generated/prisma/client";
import { addPlanItem } from "@/modules/planning/domain/yjs-mutations";
import {
  decodePlanDocument,
  decodePlanSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import { prisma } from "@/shared/db";
import {
  canonicalRoomId,
  liveblocksServer,
  ensureRoomUnderLock,
  lockTripRealtime,
} from "@/modules/collaboration/server";
import * as Y from "yjs";

async function clearTables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: {
      sourcePublicPlanId: null,
      sourceAuthorId: null,
      sourceAuthorNameSnapshot: null,
    },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

async function user(label: string, status = UserStatus.ACTIVE) {
  return prisma.user.create({
    data: {
      name: label,
      email: `${label.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
      status,
    },
  });
}

async function fixture() {
  const owner = await user("Owner");
  const member = await user("Member");
  const outsider = await user("Outsider");
  const trip = await createTrip(owner.id, {
    name: "Da Nang 2026",
    destination: "Da Nang",
    description: null,
    startDate: "2026-06-10",
    endDate: "2026-06-13",
    currency: "VND",
  });
  await prisma.tripMember.create({
    data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
  });
  return { owner, member, outsider, trip };
}

const placeInput = {
  name: "My Khe Beach",
  address: "Da Nang",
  category: "ATTRACTION",
  latitude: 16.0544,
  longitude: 108.2461,
};

beforeEach(clearTables);
afterAll(async () => {
  await clearTables();
  await prisma.$disconnect();
});

describe("M3 PostgreSQL Place, Comment, and itinerary read model", () => {
  it("uses route Trip and authenticated actor fields and prevents non-member reads", async () => {
    const { owner, outsider, trip } = await fixture();
    const place = await createPlace(owner.id, trip.id, placeInput);
    expect(place).toMatchObject({ tripId: trip.id, addedBy: owner.id, name: "My Khe Beach" });
    expect(place).not.toHaveProperty("rating");
    expect(place).not.toHaveProperty("updatedAt");
    await expect(listPlaces(outsider.id, trip.id)).rejects.toMatchObject({ status: 403 });
    await expect(getPlace(outsider.id, trip.id, place.id)).rejects.toMatchObject({ status: 403 });
  });

  it("allows OWNER writes in VIEW and MEMBER writes only in EDIT", async () => {
    const { owner, member, trip } = await fixture();
    await updateTripPlanMode(owner.id, trip.id, PlanMode.VIEW);
    const ownerPlace = await createPlace(owner.id, trip.id, placeInput);
    await expect(
      createPlace(member.id, trip.id, { ...placeInput, name: "Blocked" }),
    ).rejects.toMatchObject({
      code: "PLAN_READ_ONLY",
      status: 403,
    });
    await expect(
      updatePlace(member.id, trip.id, ownerPlace.id, { name: "Blocked" }),
    ).rejects.toMatchObject({
      code: "PLAN_READ_ONLY",
    });
    expect(
      (await updatePlace(owner.id, trip.id, ownerPlace.id, { name: "Owner update" })).name,
    ).toBe("Owner update");
    await updateTripPlanMode(owner.id, trip.id, PlanMode.EDIT);
    const memberPlace = await createPlace(member.id, trip.id, {
      ...placeInput,
      name: "Member place",
    });
    expect(
      (await updatePlace(member.id, trip.id, memberPlace.id, { address: null })).address,
    ).toBeNull();
    await deletePlace(member.id, trip.id, memberPlace.id);
    await deletePlace(owner.id, trip.id, ownerPlace.id);
    expect(await prisma.place.count({ where: { tripId: trip.id, archivedAt: null } })).toBe(0);
    expect(
      await prisma.place.count({ where: { tripId: trip.id, archivedAt: { not: null } } }),
    ).toBe(2);
  });

  it("allows comments in VIEW, projects safe historical authors, and enforces creator-only deletion", async () => {
    const { owner, member, trip } = await fixture();
    const place = await createPlace(owner.id, trip.id, placeInput);
    await updateTripPlanMode(owner.id, trip.id, PlanMode.VIEW);
    const comment = await createComment(member.id, trip.id, place.id, {
      content: " Go early ",
      rating: 5,
    });
    expect(comment).toMatchObject({ placeId: place.id, userId: member.id, rating: 5 });
    expect(comment.author).toEqual({ userId: member.id, name: "Member", image: null });
    expect(comment.author).not.toHaveProperty("email");
    await expect(deleteComment(owner.id, trip.id, place.id, comment.id)).rejects.toMatchObject({
      status: 403,
    });
    await removeTripMember(owner.id, trip.id, member.id, {
      confirmBalance: true,
      readBalance: async () => null,
    });
    expect((await listComments(owner.id, trip.id, place.id))[0].author.userId).toBe(member.id);
    await expect(deleteComment(member.id, trip.id, place.id, comment.id)).rejects.toMatchObject({
      status: 403,
    });
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
    });
    await deleteComment(member.id, trip.id, place.id, comment.id);
    expect(await prisma.comment.count()).toBe(0);
  });

  it("preserves historical Place authors after removal and rejects disabled members", async () => {
    const { owner, member, trip } = await fixture();
    const place = await createPlace(member.id, trip.id, placeInput);
    await removeTripMember(owner.id, trip.id, member.id, {
      confirmBalance: true,
      readBalance: async () => null,
    });
    expect((await prisma.place.findUniqueOrThrow({ where: { id: place.id } })).addedBy).toBe(
      member.id,
    );
    await prisma.user.update({ where: { id: owner.id }, data: { status: UserStatus.BANNED } });
    await expect(listPlaces(owner.id, trip.id)).rejects.toMatchObject({ code: "ACCOUNT_DISABLED" });
  });

  it("resolves the full Trip, Place, Comment chain and prevents cross-Trip leakage", async () => {
    const { owner, trip } = await fixture();
    const second = await createTrip(owner.id, {
      name: "Second",
      destination: "Hue",
      description: null,
      startDate: "2026-07-01",
      endDate: "2026-07-02",
      currency: "VND",
    });
    const firstPlace = await createPlace(owner.id, trip.id, placeInput);
    const secondPlace = await createPlace(owner.id, second.id, {
      ...placeInput,
      name: "Hue Place",
    });
    const comment = await createComment(owner.id, trip.id, firstPlace.id, { content: "First" });
    await expect(getPlace(owner.id, trip.id, secondPlace.id)).rejects.toMatchObject({
      code: "PLACE_NOT_FOUND",
    });
    await expect(deleteComment(owner.id, trip.id, firstPlace.id, "missing")).rejects.toMatchObject({
      code: "COMMENT_NOT_FOUND",
    });
    await expect(
      deleteComment(owner.id, second.id, secondPlace.id, comment.id),
    ).rejects.toMatchObject({ code: "COMMENT_NOT_FOUND" });
  });

  it("returns PLACE_IN_USE for the authoritative Yjs reference and keeps FK Restrict", async () => {
    const { owner, trip } = await fixture();
    const place = await createPlace(owner.id, trip.id, placeInput);
    const day = await prisma.itinerary.create({
      data: { tripId: trip.id, date: new Date("2026-06-10T00:00:00.000Z"), dayIndex: 1 },
    });
    await prisma.itineraryItem.create({
      data: { itineraryId: day.id, placeId: place.id, order: 0 },
    });
    // Same budget as the services that call Liveblocks under the lock (CI can take >5 s).
    await prisma.$transaction(
      async (transaction) => {
        await lockTripRealtime(transaction, trip.id);
        await ensureRoomUnderLock(transaction, trip.id);
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
    const roomId = canonicalRoomId(trip.id);
    const source = new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId));
    const document = decodePlanDocument(source);
    const dayId = decodePlanSnapshot(source).days[0].id;
    const vector = Y.encodeStateVector(document);
    addPlanItem(document, dayId, place.id, 0);
    await liveblocksServer().sendYjsBinaryUpdate(roomId, Y.encodeStateAsUpdate(document, vector));
    const before = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: trip.id } });
    await expect(deletePlace(owner.id, trip.id, place.id)).rejects.toMatchObject({
      code: "PLACE_IN_USE",
      status: 409,
    });
    const after = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: trip.id } });
    expect(Buffer.from(after.docState)).toEqual(Buffer.from(before.docState));
    await expect(prisma.place.delete({ where: { id: place.id } })).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003",
    );
  });

  it("enforces itinerary constraints and returns a deterministic calendar-date DTO", async () => {
    const { owner, trip } = await fixture();
    const first = await createPlace(owner.id, trip.id, placeInput);
    const second = await createPlace(owner.id, trip.id, { ...placeInput, name: "Dragon Bridge" });
    const day = await prisma.itinerary.create({
      data: {
        tripId: trip.id,
        date: new Date("2026-06-11T00:00:00.000Z"),
        dayIndex: 1,
        notes: "Day one",
      },
    });
    await prisma.itineraryItem.createMany({
      data: [
        { id: "item-b", itineraryId: day.id, placeId: second.id, order: 1 },
        { id: "item-a", itineraryId: day.id, placeId: first.id, order: 0 },
      ],
    });
    expect(await getMaterializedItinerary(owner.id, trip.id)).toEqual({
      tripId: trip.id,
      planMode: "EDIT",
      days: [
        {
          id: day.id,
          date: "2026-06-11",
          dayIndex: 1,
          notes: "Day one",
          items: [
            { id: "item-a", placeId: first.id, order: 0, startTime: null, notes: null },
            { id: "item-b", placeId: second.id, order: 1, startTime: null, notes: null },
          ],
        },
      ],
    });
    await expect(
      prisma.itinerary.create({
        data: { tripId: trip.id, date: new Date("2026-06-12Z"), dayIndex: 1 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.itinerary.create({
        data: { tripId: trip.id, date: new Date("2026-06-11Z"), dayIndex: 2 },
      }),
    ).rejects.toThrow();
    const outOfRange = await prisma.itinerary.create({
      data: { tripId: trip.id, date: new Date("2026-06-20Z"), dayIndex: 2 },
    });
    await expect(getMaterializedItinerary(owner.id, trip.id)).rejects.toMatchObject({
      code: "ITINERARY_DATE_OUT_OF_RANGE",
    });
    await prisma.itinerary.delete({ where: { id: outOfRange.id } });
  });

  it("rejects cross-Trip itinerary references and cascades the private graph without deleting Users", async () => {
    const { owner, member, trip } = await fixture();
    const place = await createPlace(member.id, trip.id, placeInput);
    await createComment(member.id, trip.id, place.id, { content: "Historical" });
    const second = await createTrip(owner.id, {
      name: "Second",
      destination: "Hue",
      description: null,
      startDate: "2026-07-01",
      endDate: "2026-07-02",
      currency: "VND",
    });
    const day = await prisma.itinerary.create({
      data: { tripId: second.id, date: new Date("2026-07-01Z"), dayIndex: 1 },
    });
    await prisma.itineraryItem.create({
      data: { itineraryId: day.id, placeId: place.id, order: 0 },
    });
    await expect(getMaterializedItinerary(owner.id, second.id)).rejects.toMatchObject({
      code: "ITINERARY_TRIP_MISMATCH",
    });
    await deleteTrip(owner.id, second.id);
    await deleteTrip(owner.id, trip.id);
    expect(await prisma.place.count()).toBe(0);
    expect(await prisma.comment.count()).toBe(0);
    expect(await prisma.itinerary.count()).toBe(0);
    expect(await prisma.itineraryItem.count()).toBe(0);
    expect(await prisma.user.count({ where: { id: { in: [owner.id, member.id] } } })).toBe(2);
  });

  it("does not expose a REST ItineraryItem write route", async () => {
    const forbidden = path.join(
      process.cwd(),
      "src/app/api/v1/trips/[tripId]/itineraries/[itineraryId]/items/route.ts",
    );
    await expect(access(forbidden)).rejects.toMatchObject({ code: "ENOENT" });
  });
});

describe("FEAT-01 place search route (Photon mocked, no network)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  function photonBody() {
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [108.2461, 16.0544] },
          properties: {
            name: "My Khe Beach",
            city: "Da Nang",
            country: "Vietnam",
            osm_value: "beach",
          },
        },
      ],
    };
  }

  async function search(tripId: string, query: string) {
    return placeSearchRoute(
      new Request(`http://localhost/api/v1/trips/${tripId}/place-search?${query}`),
      { params: Promise.resolve({ tripId }) },
    );
  }

  // Installed after fixture setup: plan-mode changes call Liveblocks through the real fetch.
  function stubPhoton() {
    fetchMock.mockImplementation(async () => Response.json(photonBody()));
    vi.stubGlobal("fetch", fetchMock);
  }

  beforeEach(() => {
    authMock.mockReset();
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns normalized results to a MEMBER while the Plan is in VIEW mode", async () => {
    const { owner, member, trip } = await fixture();
    await updateTripPlanMode(owner.id, trip.id, PlanMode.VIEW);
    authMock.mockResolvedValue({ user: { id: member.id } });
    stubPhoton();

    const response = await search(trip.id, "q=%20My%20Khe%20&lat=16.05&lon=108.2");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      results: [
        {
          name: "My Khe Beach",
          address: "Da Nang, Vietnam",
          latitude: 16.0544,
          longitude: 108.2461,
          category: "beach",
        },
      ],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const upstream = new URL(String(fetchMock.mock.calls[0][0]));
    expect(upstream.pathname.endsWith("/api/")).toBe(true);
    expect(Object.fromEntries(upstream.searchParams)).toEqual({
      q: "My Khe",
      limit: "5",
      lat: "16.05",
      lon: "108.2",
    });
  });

  it("rejects a non-member with 403 before calling Photon", async () => {
    const { outsider, trip } = await fixture();
    authMock.mockResolvedValue({ user: { id: outsider.id } });
    stubPhoton();
    const response = await search(trip.id, "q=My%20Khe");
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "FORBIDDEN", message: "You do not have access to this trip." },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a DELETED member with 403 ACCOUNT_DISABLED at the route and in the service", async () => {
    const { member, trip } = await fixture();
    await prisma.user.update({ where: { id: member.id }, data: { status: UserStatus.DELETED } });
    authMock.mockResolvedValue({ user: { id: member.id } });
    stubPhoton();
    const response = await search(trip.id, "q=My%20Khe");
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("ACCOUNT_DISABLED");
    await expect(searchPlaces(member.id, trip.id, { q: "My Khe" })).rejects.toMatchObject({
      code: "ACCOUNT_DISABLED",
      status: 403,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_ERROR for an invalid q or an unpaired bias without calling Photon", async () => {
    const { member, trip } = await fixture();
    authMock.mockResolvedValue({ user: { id: member.id } });
    stubPhoton();
    for (const query of ["", "q=ab", "q=%20%20ab%20%20", `q=${"x".repeat(201)}`, "q=abc&lat=16"]) {
      const response = await search(trip.id, query);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 401 without a session and 503 GEOCODING_UNAVAILABLE when Photon fails", async () => {
    const { member, trip } = await fixture();
    stubPhoton();
    authMock.mockResolvedValue(null);
    expect((await search(trip.id, "q=My%20Khe")).status).toBe(401);

    authMock.mockResolvedValue({ user: { id: member.id } });
    fetchMock.mockImplementationOnce(async () => new Response("busy", { status: 502 }));
    const response = await search(trip.id, "q=My%20Khe");
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("GEOCODING_UNAVAILABLE");
  });
});
