import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as activityRoute } from "@/app/api/v1/trips/[tripId]/activity/route";
import { TripRole, UserStatus } from "@/generated/prisma/client";
import { createExpense, deleteExpense, readMemberBalance } from "@/modules/expenses/server";
import { createBookingSchema } from "@/modules/trips/domain/booking";
import { ACTIVITY_PAGE_SIZE, type ActivityPage } from "@/modules/trips/domain/activity";
import { createTripSchema } from "@/modules/trips/domain/validation";
import { createBooking, createPoll, createTrip, leaveTrip } from "@/modules/trips/server";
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

/** Gọi route nhật ký với tư cách một người, có thể kèm con trỏ. */
async function readActivity(userId: string, tripId: string, cursor?: string) {
  authMock.mockResolvedValue({ user: { id: userId } });
  const query = cursor ? `?cursor=${cursor}` : "";
  return activityRoute(new Request(`${origin}/api/v1/trips/${tripId}/activity${query}`), {
    params: Promise.resolve({ tripId }),
  });
}

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("trip activity (plan 41 L6)", () => {
  it("records what members do, newest first, and shows it only to members", async () => {
    const [owner, member, outsider] = await Promise.all([
      person("Owner"),
      person("Member"),
      person("Outsider"),
    ]);
    const trip = await createTrip(
      owner.id,
      createTripSchema.parse({
        name: "Đà Lạt",
        destination: "Đà Lạt",
        startDate: "2027-03-01",
        endDate: "2027-03-03",
      }),
    );
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER, nickname: "Mèo" },
    });
    const expense = await createExpense(member.id, trip.id, {
      paidBy: member.id,
      amount: "300000",
      description: "Lẩu gà lá é",
      splitType: "EQUAL",
      expenseDate: "2027-03-01T12:00:00.000Z",
      splits: [{ userId: member.id }],
    });
    await createPoll(owner.id, trip.id, {
      question: "Đi Langbiang?",
      options: ["Có", "Không"],
      multiple: false,
    });
    await createBooking(
      member.id,
      trip.id,
      createBookingSchema.parse({ kind: "stay", title: "Homestay đồi thông" }),
    );
    await deleteExpense(member.id, trip.id, expense.id);
    await leaveTrip(member.id, trip.id, { confirmBalance: true, readBalance: readMemberBalance });

    const response = await readActivity(owner.id, trip.id);
    expect(response.status).toBe(200);
    const page = (await response.json()) as ActivityPage;
    expect(page.items.map((item) => item.type)).toEqual([
      "MEMBER_LEFT",
      "EXPENSE_DELETED",
      "BOOKING_ADDED",
      "POLL_CREATED",
      "EXPENSE_ADDED",
      "TRIP_CREATED",
    ]);
    // The member left, so the line shows the account name, not the old trip nickname.
    expect(page.items[0].actorName).toBe("Member");
    expect(page.items[1]).toMatchObject({
      data: { description: "Lẩu gà lá é", amount: "300000", currency: "VND" },
    });
    expect(page.nextCursor).toBeNull();

    expect((await readActivity(outsider.id, trip.id)).status).toBe(403);
  });

  it("pages older lines and hides the name of a deleted account", async () => {
    const owner = await person("Owner");
    const gone = await person("Gone");
    const trip = await createTrip(
      owner.id,
      createTripSchema.parse({
        name: "Huế",
        destination: "Huế",
        startDate: "2027-03-01",
        endDate: "2027-03-02",
      }),
    );
    const base = Date.parse("2027-01-01T00:00:00.000Z");
    await prisma.tripActivity.createMany({
      data: Array.from({ length: ACTIVITY_PAGE_SIZE + 3 }, (_, index) => ({
        tripId: trip.id,
        actorId: gone.id,
        type: "MEMBER_REMOVED",
        data: { userId: gone.id },
        createdAt: new Date(base + index * 1000),
      })),
    });
    await prisma.user.update({ where: { id: gone.id }, data: { status: UserStatus.DELETED } });

    const first = (await (await readActivity(owner.id, trip.id)).json()) as ActivityPage;
    expect(first.items).toHaveLength(ACTIVITY_PAGE_SIZE);
    expect(first.items[0]).toMatchObject({ actorName: null, actorImage: null });
    expect(first.people).toEqual({});
    expect(first.nextCursor).not.toBeNull();

    const second = (await (
      await readActivity(owner.id, trip.id, first.nextCursor!)
    ).json()) as ActivityPage;
    // 23 removals plus the TRIP_CREATED line written now (older than the 2027 rows).
    const seen = new Set([...first.items, ...second.items].map((item) => item.id));
    expect(seen.size).toBe(ACTIVITY_PAGE_SIZE + 4);
    expect(second.nextCursor).toBeNull();
  });
});
