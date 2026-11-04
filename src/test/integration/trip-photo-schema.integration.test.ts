import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { TripRole } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";

// Wave D O1: the TripPhoto table, its CHECK constraints and its foreign keys.

async function clearTables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

async function tripWithOwner() {
  const user = await prisma.user.create({
    data: { name: "Owner", email: `owner-${crypto.randomUUID()}@example.com` },
  });
  const trip = await prisma.trip.create({
    data: {
      name: "Photo trip",
      destination: "Hoi An",
      startDate: new Date("2026-12-12T00:00:00.000Z"),
      endDate: new Date("2026-12-14T00:00:00.000Z"),
      createdBy: user.id,
      members: { create: [{ userId: user.id, role: TripRole.OWNER }] },
    },
  });
  return { user, trip };
}

function photo(tripId: string, uploadedBy: string, overrides: Record<string, unknown> = {}) {
  return {
    tripId,
    uploadedBy,
    storageKey: `trips/${tripId}/p-${crypto.randomUUID()}.webp`,
    url: "https://photos.test/p.webp",
    contentType: "image/webp",
    sizeBytes: 120_000,
    width: 1600,
    height: 1200,
    position: 0,
    ...overrides,
  };
}

beforeEach(clearTables);
afterAll(async () => {
  await clearTables();
  await prisma.$disconnect();
});

describe("TripPhoto", () => {
  it("stores a photo with defaults and no public position", async () => {
    const { user, trip } = await tripWithOwner();

    const created = await prisma.tripPhoto.create({ data: photo(trip.id, user.id) });

    expect(created.caption).toBeNull();
    expect(created.publishedPosition).toBeNull();
    expect(created.createdAt).toBeInstanceOf(Date);
  });

  it.each([
    ["an unsupported content type", { contentType: "image/png" }],
    ["a zero size", { sizeBytes: 0 }],
    ["a zero width", { width: 0 }],
    ["a width above 4096", { width: 4097 }],
    ["a height above 4096", { height: 4097 }],
    ["a negative position", { position: -1 }],
    ["a negative public position", { publishedPosition: -1 }],
  ])("rejects %s", async (_name, overrides) => {
    const { user, trip } = await tripWithOwner();

    await expect(
      prisma.tripPhoto.create({ data: photo(trip.id, user.id, overrides) }),
    ).rejects.toThrow();
    expect(await prisma.tripPhoto.count()).toBe(0);
  });

  it("allows the 80-character caption limit and rejects 81", async () => {
    const { user, trip } = await tripWithOwner();

    await prisma.tripPhoto.create({
      data: photo(trip.id, user.id, { caption: "c".repeat(80) }),
    });
    await expect(
      prisma.tripPhoto.create({ data: photo(trip.id, user.id, { caption: "c".repeat(81) }) }),
    ).rejects.toThrow();
  });

  it("is deleted with its Trip, and blocks deleting the uploader first", async () => {
    const { user, trip } = await tripWithOwner();
    await prisma.tripPhoto.create({ data: photo(trip.id, user.id) });

    await expect(prisma.user.delete({ where: { id: user.id } })).rejects.toThrow();

    await prisma.trip.delete({ where: { id: trip.id } });
    expect(await prisma.tripPhoto.count()).toBe(0);
  });
});
