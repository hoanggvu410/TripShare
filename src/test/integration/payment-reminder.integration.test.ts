import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { POST as remindRoute } from "@/app/api/v1/trips/[tripId]/settlement/reminders/route";
import { TripRole } from "@/generated/prisma/client";
import { createExpense, remindPayment } from "@/modules/expenses/server";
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

/** Gọi route nhắc trả tiền với tư cách một người. */
async function remind(userId: string, tripId: string, fromUserId: string) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return remindRoute(
    new Request(`${origin}/api/v1/trips/${tripId}/settlement/reminders`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ fromUserId }),
    }),
    { params: Promise.resolve({ tripId }) },
  );
}

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("payment reminders (plan 41 L8)", () => {
  it("lets the member who is owed remind the one who owes, once a day", async () => {
    const [owner, member, outsider] = await Promise.all([
      person("Owner"),
      person("Member"),
      person("Outsider"),
    ]);
    const trip = await prisma.trip.create({
      data: {
        name: "Quy Nhơn",
        destination: "Quy Nhơn",
        startDate: new Date("2027-06-01T00:00:00.000Z"),
        endDate: new Date("2027-06-03T00:00:00.000Z"),
        currency: "VND",
        createdBy: owner.id,
        members: {
          create: [
            { userId: owner.id, role: TripRole.OWNER },
            { userId: member.id, role: TripRole.MEMBER },
          ],
        },
      },
    });
    await createExpense(owner.id, trip.id, {
      paidBy: owner.id,
      amount: "200000",
      description: "Bánh xèo",
      splitType: "EQUAL",
      expenseDate: "2027-06-01T12:00:00.000Z",
      splits: [{ userId: owner.id }, { userId: member.id }],
    });

    expect((await remind(owner.id, trip.id, member.id)).status).toBe(204);
    const sent = await prisma.notification.findMany({
      where: { type: "PAYMENT_REMINDER" },
      select: { userId: true, actorId: true, tripId: true, data: true },
    });
    expect(sent).toEqual([
      {
        userId: member.id,
        actorId: owner.id,
        tripId: trip.id,
        data: { amount: "100000", currency: "VND" },
      },
    ]);

    const again = await remind(owner.id, trip.id, member.id);
    expect(again.status).toBe(429);
    expect(((await again.json()) as { error: { code: string } }).error.code).toBe(
      "REMINDER_TOO_SOON",
    );
    // A day later it may be sent again.
    await remindPayment(
      owner.id,
      trip.id,
      { fromUserId: member.id },
      new Date(Date.now() + 86_400_001),
    );
    expect(await prisma.notification.count({ where: { type: "PAYMENT_REMINDER" } })).toBe(2);

    // The member owes, so they cannot remind the owner.
    const backwards = await remind(member.id, trip.id, owner.id);
    expect(backwards.status).toBe(404);
    expect((await remind(outsider.id, trip.id, member.id)).status).toBe(403);
  });
});
