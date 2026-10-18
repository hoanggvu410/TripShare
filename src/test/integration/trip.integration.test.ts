import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { decodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import {
  createInviteToken,
  acceptTripInvite,
  issueTripInvite,
  leaveTrip,
  listTripMembers,
  removeTripMember,
  createTrip,
  deleteTrip,
  getTripForUser,
  listTripsForUser,
  updateTrip,
  updateTripPlanMode,
} from "@/modules/trips/server";
import { createTripSchema, updateTripSchema } from "@/modules/trips/domain/validation";
import {
  createExpenseSchema,
  createSettlementPaymentSchema,
} from "@/modules/expenses/domain/validation";
import { createExpense, createSettlementPayment, deleteExpense } from "@/modules/expenses/server";
import { PlanMode, TripRole } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

async function clearM2Tables() {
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

async function user(label: string) {
  return prisma.user.create({
    data: {
      name: label,
      email: `${label.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
}

function input(overrides: Record<string, unknown> = {}) {
  return createTripSchema.parse({
    name: "Da Nang 2026",
    destination: "Da Nang",
    description: "Summer trip",
    startDate: "2026-06-10",
    endDate: "2026-06-13",
    currency: "VND",
    ...overrides,
  });
}

beforeEach(clearM2Tables);
afterAll(async () => {
  await clearM2Tables();
  await prisma.$disconnect();
});

describe("M2 PostgreSQL Trip, membership, and invitations", () => {
  it("atomically creates one Trip, OWNER membership, and valid empty Yjs document", async () => {
    const owner = await user("Owner");
    const created = await createTrip(owner.id, input());
    expect(created).toMatchObject({
      destination: "Da Nang",
      startDate: "2026-06-10",
      endDate: "2026-06-13",
      currentUserRole: "OWNER",
      planMode: "EDIT",
    });
    expect(
      await prisma.tripMember.count({ where: { tripId: created.id, role: TripRole.OWNER } }),
    ).toBe(1);
    const safeMember = (await listTripMembers(owner.id, created.id))[0];
    expect(safeMember).not.toHaveProperty("email");
    expect(safeMember).not.toHaveProperty("passwordHash");
    const stored = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: created.id } });
    expect(
      (decodePlanDocument(stored.docState).getMap("root").get("days") as { length: number }).length,
    ).toBe(0);
    expect(await listTripsForUser(owner.id)).toEqual([
      expect.objectContaining({ id: created.id, role: "OWNER", startDate: "2026-06-10" }),
    ]);
  });

  it("rolls back Trip creation when OWNER membership creation fails", async () => {
    const owner = await user("Owner");
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION fail_m2_member() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'membership failure'; END; $$ LANGUAGE plpgsql`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_m2_member BEFORE INSERT ON "TripMember" FOR EACH ROW EXECUTE FUNCTION fail_m2_member()`,
    );
    try {
      await expect(createTrip(owner.id, input())).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_m2_member ON "TripMember"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_m2_member()`);
    }
    expect(await prisma.trip.count()).toBe(0);
  });

  it("rolls back Trip and membership when YjsDocument creation fails", async () => {
    const owner = await user("Owner");
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION fail_m2_yjs() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'yjs failure'; END; $$ LANGUAGE plpgsql`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_m2_yjs BEFORE INSERT ON "YjsDocument" FOR EACH ROW EXECUTE FUNCTION fail_m2_yjs()`,
    );
    try {
      await expect(createTrip(owner.id, input())).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_m2_yjs ON "YjsDocument"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_m2_yjs()`);
    }
    expect(await prisma.trip.count()).toBe(0);
    expect(await prisma.tripMember.count()).toBe(0);
  });

  it("enforces database destination/date invariants and owner-only mutations", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const outsider = await user("Outsider");
    const trip = await createTrip(owner.id, input());
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
    });
    await expect(updateTrip(member.id, trip.id, { destination: "Hoi An" })).rejects.toMatchObject({
      status: 403,
    });
    await expect(updateTripPlanMode(member.id, trip.id, PlanMode.VIEW)).rejects.toMatchObject({
      status: 403,
    });
    await expect(getTripForUser(outsider.id, trip.id)).rejects.toMatchObject({ status: 403 });
    expect(
      await updateTrip(owner.id, trip.id, { description: null, destination: "Hoi An" }),
    ).toMatchObject({ destination: "Hoi An", description: null });
    expect(await updateTripPlanMode(owner.id, trip.id, PlanMode.VIEW)).toEqual({
      tripId: trip.id,
      planMode: "VIEW",
    });
    await expect(
      prisma.trip.create({
        data: {
          name: "x",
          destination: " ",
          startDate: new Date("2026-06-11Z"),
          endDate: new Date("2026-06-10Z"),
          createdBy: owner.id,
        },
      }),
    ).rejects.toThrow();
  });

  it("allows different users to reuse one invite and resolves duplicate concurrency", async () => {
    const owner = await user("Owner");
    const first = await user("First");
    const second = await user("Second");
    const trip = await createTrip(owner.id, input());
    const invite = await issueTripInvite(owner.id, trip.id);
    expect((await acceptTripInvite(first.id, invite.token)).role).toBe("MEMBER");
    expect((await acceptTripInvite(second.id, invite.token)).role).toBe("MEMBER");
    const race = await user("Race");
    const duplicate = await Promise.allSettled([
      acceptTripInvite(race.id, invite.token),
      acceptTripInvite(race.id, invite.token),
    ]);
    expect(duplicate.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(duplicate.filter((result) => result.status === "rejected")).toHaveLength(1);
    await expect(acceptTripInvite(first.id, invite.token)).rejects.toMatchObject({
      code: "ALREADY_MEMBER",
      status: 409,
    });
    expect(
      await prisma.tripMember.count({ where: { tripId: trip.id, role: TripRole.OWNER } }),
    ).toBe(1);
  });

  it("rejects expired, invalid-signature, wrong-purpose, and deleted-Trip invites", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const trip = await createTrip(owner.id, input());
    const secret = getAuthEnvironment().TRIP_INVITE_SECRET;
    const expired = createInviteToken(trip.id, secret, new Date("2026-01-01T00:00:00Z"), 1).token;
    await expect(
      acceptTripInvite(member.id, expired, new Date("2026-01-01T00:00:02Z")),
    ).rejects.toMatchObject({ code: "INVITE_EXPIRED" });
    await expect(acceptTripInvite(member.id, `${expired}x`)).rejects.toMatchObject({
      code: "INVALID_INVITE_TOKEN",
    });
    const invite = await issueTripInvite(owner.id, trip.id);
    await deleteTrip(owner.id, trip.id);
    await expect(acceptTripInvite(member.id, invite.token)).rejects.toMatchObject({
      code: "TRIP_NOT_FOUND",
    });
  });

  it("removes and leaves only memberships while preserving Users and stale-session denial", async () => {
    const owner = await user("Owner");
    const removed = await user("Removed");
    const leaving = await user("Leaving");
    const trip = await createTrip(owner.id, input());
    const invite = await issueTripInvite(owner.id, trip.id);
    await acceptTripInvite(removed.id, invite.token);
    await acceptTripInvite(leaving.id, invite.token);
    await expect(removeTripMember(owner.id, trip.id, owner.id)).rejects.toMatchObject({
      code: "OWNER_CANNOT_BE_REMOVED",
    });
    await expect(leaveTrip(owner.id, trip.id)).rejects.toMatchObject({
      code: "OWNER_CANNOT_LEAVE",
    });
    await removeTripMember(owner.id, trip.id, removed.id);
    await expect(getTripForUser(removed.id, trip.id)).rejects.toMatchObject({ status: 403 });
    expect(await prisma.user.count({ where: { id: removed.id } })).toBe(1);
    await leaveTrip(leaving.id, trip.id);
    expect(await prisma.user.count({ where: { id: leaving.id } })).toBe(1);
    expect((await listTripMembers(owner.id, trip.id)).map((item) => item.userId)).toEqual([
      owner.id,
    ]);
    expect((await acceptTripInvite(removed.id, invite.token)).role).toBe("MEMBER");
  });

  it("deleting a Trip cascades memberships and YjsDocument but keeps User rows", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const trip = await createTrip(owner.id, input());
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
    });
    await deleteTrip(owner.id, trip.id);
    expect(await prisma.tripMember.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await prisma.yjsDocument.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await prisma.user.count({ where: { id: { in: [owner.id, member.id] } } })).toBe(2);
  });

  it("locks the currency when only SettlementPayments remain (FEAT-01 S7)", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const trip = await createTrip(owner.id, input());
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
    });
    const expense = await createExpense(
      owner.id,
      trip.id,
      createExpenseSchema.parse({
        paidBy: owner.id,
        amount: "100",
        description: "Taxi",
        splitType: "CUSTOM",
        expenseDate: "2026-06-10T08:00:00.000Z",
        splits: [{ userId: member.id, amount: "100" }],
      }),
    );
    await createSettlementPayment(
      member.id,
      trip.id,
      createSettlementPaymentSchema.parse({
        fromUserId: member.id,
        toUserId: owner.id,
        amount: "100",
      }),
    );
    await deleteExpense(owner.id, trip.id, expense.id);
    expect(await prisma.expense.count({ where: { tripId: trip.id } })).toBe(0);
    await expect(
      updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "USD" })),
    ).rejects.toMatchObject({ code: "TRIP_CURRENCY_LOCKED", status: 409 });
    await expect(
      updateTrip(
        owner.id,
        trip.id,
        updateTripSchema.parse({ currency: "USD", startDate: "2026-06-11" }),
      ),
    ).rejects.toMatchObject({ code: "TRIP_CURRENCY_LOCKED", status: 409 });
    const current = await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } });
    expect(current.currency).toBe("VND");
    expect(current.startDate.toISOString().slice(0, 10)).toBe("2026-06-10");
    await prisma.settlementPayment.deleteMany({ where: { tripId: trip.id } });
    await expect(
      updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "USD" })),
    ).resolves.toMatchObject({ currency: "USD" });
  });
});
