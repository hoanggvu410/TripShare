import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { POST as duplicateRoute } from "@/app/api/v1/trips/[tripId]/duplicate/route";
import { TripRole } from "@/generated/prisma/client";
import {
  decodePlanSnapshot,
  encodePlanDocument,
} from "@/modules/collaboration/domain/yjs-document";
import type { DuplicateTripDto } from "@/modules/community/domain/duplicate-trip";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

/** Xóa dữ liệu giữa các test. */
async function clean() {
  // Itinerary items hold places with a restrictive key: remove them before the trips.
  await prisma.itinerary.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Gọi route nhân bản với tư cách một người. */
async function duplicate(userId: string, tripId: string, body: unknown) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return duplicateRoute(
    new Request(`${origin}/api/v1/trips/${tripId}/duplicate`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ tripId }) },
  );
}

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("duplicate trip (plan 41 L7)", () => {
  it("copies places, plan, checklist, cover and budget to new dates, for the owner only", async () => {
    const [owner, member] = await Promise.all([person("Owner"), person("Member")]);
    const source = await prisma.trip.create({
      data: {
        name: "Ninh Bình",
        destination: "Ninh Bình",
        startDate: new Date("2026-04-10T00:00:00.000Z"),
        endDate: new Date("2026-04-12T00:00:00.000Z"),
        currency: "VND",
        coverKey: "tropical-beach",
        budgetAmount: "5000000",
        createdBy: owner.id,
        members: {
          create: [
            { userId: owner.id, role: TripRole.OWNER },
            { userId: member.id, role: TripRole.MEMBER },
          ],
        },
      },
    });
    const [tamCoc, hangMua] = await Promise.all(
      ["Tam Cốc", "Hang Múa"].map((name, index) =>
        prisma.place.create({
          data: {
            tripId: source.id,
            name,
            latitude: 20.2 + index / 100,
            longitude: 105.9,
            addedBy: owner.id,
          },
        }),
      ),
    );
    await prisma.place.create({
      data: {
        tripId: source.id,
        name: "Archived",
        latitude: 20,
        longitude: 105,
        addedBy: owner.id,
        archivedAt: new Date(),
      },
    });
    await prisma.yjsDocument.create({
      data: {
        tripId: source.id,
        docState: Buffer.from(
          encodePlanDocument({
            schemaVersion: 1,
            days: [
              {
                id: crypto.randomUUID(),
                dayIndex: 1,
                date: "2026-04-10",
                notes: "Thuê xe máy",
                items: [
                  {
                    id: crypto.randomUUID(),
                    placeId: tamCoc.id,
                    order: 0,
                    startTime: "08:00",
                    notes: null,
                  },
                ],
              },
            ],
          }),
        ),
      },
    });
    await prisma.tripChecklistItem.createMany({
      data: [
        {
          tripId: source.id,
          text: "Kem chống nắng",
          createdBy: member.id,
          assigneeId: member.id,
          doneAt: new Date(),
          createdAt: new Date("2026-04-01T00:00:00.000Z"),
        },
        {
          tripId: source.id,
          text: "Áo mưa",
          createdBy: owner.id,
          createdAt: new Date("2026-04-02T00:00:00.000Z"),
        },
      ],
    });
    await prisma.expense.create({
      data: {
        tripId: source.id,
        paidBy: owner.id,
        createdBy: owner.id,
        amount: 100000,
        description: "Vé thuyền",
        splitType: "EQUAL",
        expenseDate: new Date("2026-04-10T00:00:00.000Z"),
      },
    });

    expect((await duplicate(member.id, source.id, { startDate: "2027-01-05" })).status).toBe(403);

    const response = await duplicate(owner.id, source.id, {
      startDate: "2027-01-05",
      name: "Ninh Bình lần 2",
    });
    expect(response.status).toBe(201);
    const created = (await response.json()) as DuplicateTripDto;
    expect(created).toMatchObject({
      name: "Ninh Bình lần 2",
      startDate: "2027-01-05",
      endDate: "2027-01-07",
    });

    const copy = await prisma.trip.findUniqueOrThrow({
      where: { id: created.id },
      select: {
        coverKey: true,
        budgetAmount: true,
        currency: true,
        members: { select: { userId: true, role: true } },
        places: { select: { id: true, name: true }, orderBy: { name: "asc" } },
        expenses: { select: { id: true } },
        checklistItems: {
          select: { text: true, doneAt: true, assigneeId: true },
          orderBy: { createdAt: "asc" },
        },
        yjsDocument: { select: { docState: true } },
      },
    });
    expect(copy.coverKey).toBe("tropical-beach");
    expect(copy.budgetAmount?.toString()).toBe("5000000");
    expect(copy.members).toEqual([{ userId: owner.id, role: TripRole.OWNER }]);
    expect(copy.expenses).toEqual([]);
    expect(copy.places.map((place) => place.name)).toEqual(["Hang Múa", "Tam Cốc"]);
    expect(copy.places.some((place) => place.id === tamCoc.id || place.id === hangMua.id)).toBe(
      false,
    );
    expect(copy.checklistItems).toEqual([
      { text: "Kem chống nắng", doneAt: null, assigneeId: null },
      { text: "Áo mưa", doneAt: null, assigneeId: null },
    ]);
    const plan = decodePlanSnapshot(new Uint8Array(copy.yjsDocument!.docState));
    expect(plan.days.map((day) => day.date)).toEqual(["2027-01-05", "2027-01-06", "2027-01-07"]);
    expect(plan.days[0].notes).toBe("Thuê xe máy");
    const copiedTamCoc = copy.places.find((place) => place.name === "Tam Cốc")!;
    expect(plan.days[0].items).toMatchObject([{ placeId: copiedTamCoc.id, startTime: "08:00" }]);
    expect(
      await prisma.tripActivity.count({ where: { tripId: created.id, type: "TRIP_CREATED" } }),
    ).toBe(1);
  });
});
