import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { PUT as putTripCoverRoute } from "@/app/api/v1/trips/[tripId]/cover/route";
import { POST as leaveTripRoute } from "@/app/api/v1/trips/[tripId]/leave/route";
import { DELETE as removeMemberRoute } from "@/app/api/v1/trips/[tripId]/members/[userId]/route";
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
  updateTripCover,
  updateTripPlanMode,
} from "@/modules/trips/server";
import {
  createTripSchema,
  updateTripCoverSchema,
  updateTripSchema,
} from "@/modules/trips/domain/validation";
import {
  createExpenseSchema,
  createSettlementPaymentSchema,
} from "@/modules/expenses/domain/validation";
import {
  createExpense,
  createSettlementPayment,
  deleteExpense,
  readMemberBalance,
} from "@/modules/expenses/server";
import { PlanMode, TripRole, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { updateTrip } from "@/test/support/composed-services";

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

function coverRequest(tripId: string, body: unknown, origin = getAuthEnvironment().APP_URL) {
  return putTripCoverRoute(
    new Request(`http://localhost/api/v1/trips/${tripId}/cover`, {
      method: "PUT",
      headers: { "content-type": "application/json", origin: new URL(origin).origin },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ tripId }) },
  );
}

/** Wave H departure options; the routes pass the same reader. */
function departure(confirmBalance = false) {
  return { confirmBalance, readBalance: readMemberBalance };
}

/** Joins `userIds` as MEMBERs, then records one CUSTOM Expense per [payer, debtor, amount]. */
async function tripWithDebts(
  ownerId: string,
  userIds: string[],
  debts: Array<[string, string, string]>,
  currency = "VND",
) {
  const trip = await createTrip(ownerId, input({ currency }));
  await prisma.tripMember.createMany({
    data: userIds.map((userId) => ({ tripId: trip.id, userId, role: TripRole.MEMBER })),
  });
  for (const [paidBy, debtor, amount] of debts) {
    await createExpense(
      paidBy,
      trip.id,
      createExpenseSchema.parse({
        paidBy,
        amount,
        description: "Taxi",
        splitType: "CUSTOM",
        expenseDate: "2026-06-10T08:00:00.000Z",
        splits: [{ userId: debtor, amount }],
      }),
    );
  }
  return trip;
}

function departureRequest(method: "POST" | "DELETE", path: string, query = "") {
  return new Request(`http://localhost/api/v1/trips/${path}${query}`, {
    method,
    headers: { origin: new URL(getAuthEnvironment().APP_URL).origin },
  });
}

beforeEach(async () => {
  authMock.mockReset();
  await clearM2Tables();
});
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
      expect.objectContaining({
        id: created.id,
        role: "OWNER",
        startDate: "2026-06-10",
        coverKey: null,
      }),
    ]);
    expect(created.coverKey).toBeNull();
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
    await expect(removeTripMember(owner.id, trip.id, owner.id, departure())).rejects.toMatchObject({
      code: "OWNER_CANNOT_BE_REMOVED",
    });
    await expect(leaveTrip(owner.id, trip.id, departure())).rejects.toMatchObject({
      code: "OWNER_CANNOT_LEAVE",
    });
    await removeTripMember(owner.id, trip.id, removed.id, departure());
    await expect(getTripForUser(removed.id, trip.id)).rejects.toMatchObject({ status: 403 });
    expect(await prisma.user.count({ where: { id: removed.id } })).toBe(1);
    await leaveTrip(leaving.id, trip.id, departure());
    expect(await prisma.user.count({ where: { id: leaving.id } })).toBe(1);
    expect((await listTripMembers(owner.id, trip.id)).map((item) => item.userId)).toEqual([
      owner.id,
    ]);
    // Wave H (plan 37 H-D6): the OWNER's removal revokes the old link for that user only.
    await expect(acceptTripInvite(removed.id, invite.token)).rejects.toMatchObject({
      code: "MEMBER_REMOVED",
      status: 403,
      message: "You were removed from this trip. Ask the owner for a new invite link.",
    });
    expect(await prisma.tripMember.count({ where: { tripId: trip.id, userId: removed.id } })).toBe(
      0,
    );
    expect(await prisma.tripMemberRemoval.count({ where: { userId: leaving.id } })).toBe(0);
    expect((await acceptTripInvite(leaving.id, invite.token)).role).toBe("MEMBER");
  });

  it("warns before a member with a balance leaves, both directions (Wave H H-D1/H-D2)", async () => {
    const owner = await user("Owner");
    const debtor = await user("Debtor");
    const creditor = await user("Creditor");
    const trip = await tripWithDebts(
      owner.id,
      [debtor.id, creditor.id],
      [
        [owner.id, debtor.id, "120000"],
        [creditor.id, owner.id, "50000"],
      ],
    );
    await expect(leaveTrip(debtor.id, trip.id, departure())).rejects.toMatchObject({
      code: "OUTSTANDING_BALANCE",
      status: 409,
      message: "You still owe 120000 VND in this trip.",
    });
    await expect(leaveTrip(creditor.id, trip.id, departure())).rejects.toMatchObject({
      code: "OUTSTANDING_BALANCE",
      status: 409,
      message: "Other members still owe you 50000 VND in this trip.",
    });
    // The owner's own balance never hides the existing role error.
    await expect(leaveTrip(owner.id, trip.id, departure())).rejects.toMatchObject({
      code: "OWNER_CANNOT_LEAVE",
    });
    expect(await prisma.tripMember.count({ where: { tripId: trip.id } })).toBe(3);
    await leaveTrip(debtor.id, trip.id, departure(true));
    await leaveTrip(creditor.id, trip.id, departure(true));
    expect((await listTripMembers(owner.id, trip.id)).map((item) => item.userId)).toEqual([
      owner.id,
    ]);
    // Leaving writes no removal row, and the debt stays in the Expenses.
    expect(await prisma.tripMemberRemoval.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await prisma.expense.count({ where: { tripId: trip.id } })).toBe(2);
    // Not a member any more: the access error wins over the balance.
    await expect(leaveTrip(debtor.id, trip.id, departure())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("lets a member with a zero balance leave without confirming, also after a payment", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const idle = await user("Idle");
    const trip = await tripWithDebts(
      owner.id,
      [member.id, idle.id],
      [[owner.id, member.id, "100"]],
    );
    await leaveTrip(idle.id, trip.id, departure());
    await expect(leaveTrip(member.id, trip.id, departure())).rejects.toMatchObject({
      code: "OUTSTANDING_BALANCE",
    });
    await createSettlementPayment(
      member.id,
      trip.id,
      createSettlementPaymentSchema.parse({
        fromUserId: member.id,
        toUserId: owner.id,
        amount: "100",
      }),
    );
    await leaveTrip(member.id, trip.id, departure());
    expect((await listTripMembers(owner.id, trip.id)).map((item) => item.userId)).toEqual([
      owner.id,
    ]);
  });

  it("warns before the OWNER removes a member with a balance, after the existing checks", async () => {
    const owner = await user("Owner");
    const debtor = await user("Debtor");
    const creditor = await user("Creditor");
    const outsider = await user("Outsider");
    const trip = await tripWithDebts(
      owner.id,
      [debtor.id, creditor.id],
      [
        [owner.id, debtor.id, "120000"],
        [creditor.id, owner.id, "50000"],
      ],
    );
    await expect(removeTripMember(owner.id, trip.id, debtor.id, departure())).rejects.toMatchObject(
      {
        code: "OUTSTANDING_BALANCE",
        status: 409,
        message: "This member still owes 120000 VND in this trip.",
      },
    );
    await expect(
      removeTripMember(owner.id, trip.id, creditor.id, departure()),
    ).rejects.toMatchObject({
      code: "OUTSTANDING_BALANCE",
      status: 409,
      message: "This member is still owed 50000 VND in this trip.",
    });
    await expect(
      removeTripMember(creditor.id, trip.id, debtor.id, departure()),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(removeTripMember(owner.id, trip.id, owner.id, departure())).rejects.toMatchObject({
      code: "OWNER_CANNOT_BE_REMOVED",
    });
    await expect(
      removeTripMember(owner.id, trip.id, outsider.id, departure()),
    ).rejects.toMatchObject({
      code: "MEMBER_NOT_FOUND",
    });
    expect(await prisma.tripMemberRemoval.count({ where: { tripId: trip.id } })).toBe(0);
    await removeTripMember(owner.id, trip.id, debtor.id, departure(true));
    expect(await prisma.tripMember.count({ where: { tripId: trip.id, userId: debtor.id } })).toBe(
      0,
    );
    expect(
      await prisma.tripMemberRemoval.count({ where: { tripId: trip.id, userId: debtor.id } }),
    ).toBe(1);
  });

  it("revokes only invites issued at or before the removal and upserts a second removal", async () => {
    const owner = await user("Owner");
    const removed = await user("Removed");
    const trip = await createTrip(owner.id, input());
    const oldInvite = await issueTripInvite(owner.id, trip.id);
    await acceptTripInvite(removed.id, oldInvite.token);
    await removeTripMember(owner.id, trip.id, removed.id, departure());
    const first = await prisma.tripMemberRemoval.findUniqueOrThrow({
      where: { tripId_userId: { tripId: trip.id, userId: removed.id } },
    });
    await expect(acceptTripInvite(removed.id, oldInvite.token)).rejects.toMatchObject({
      code: "MEMBER_REMOVED",
    });

    const newInvite = await issueTripInvite(owner.id, trip.id, new Date(Date.now() + 2000));
    expect((await acceptTripInvite(removed.id, newInvite.token)).role).toBe("MEMBER");
    expect(await prisma.tripMemberRemoval.count({ where: { tripId: trip.id } })).toBe(0);
    await expect(acceptTripInvite(removed.id, newInvite.token)).rejects.toMatchObject({
      code: "ALREADY_MEMBER",
    });

    // An old link pressed while the owner's removal is still committing does not let them back in.
    let commitRemoval!: () => void;
    let removalStarted!: () => void;
    const started = new Promise<void>((resolve) => (removalStarted = resolve));
    const removing = prisma.$transaction(async (transaction) => {
      await transaction.tripMember.delete({
        where: { tripId_userId: { tripId: trip.id, userId: removed.id } },
      });
      await transaction.tripMemberRemoval.create({
        data: { tripId: trip.id, userId: removed.id, removedAt: new Date(Date.now() + 5000) },
      });
      removalStarted();
      await new Promise<void>((resolve) => (commitRemoval = resolve));
    });
    await started;
    const racing = acceptTripInvite(removed.id, newInvite.token).catch((error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 300));
    commitRemoval();
    await removing;
    expect(await racing).toMatchObject({ code: "MEMBER_REMOVED" });
    expect(await prisma.tripMember.count({ where: { userId: removed.id } })).toBe(0);
    await prisma.tripMemberRemoval.deleteMany({ where: { tripId: trip.id } });
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: removed.id, role: TripRole.MEMBER },
    });

    // A second removal while the row is still present updates removedAt instead of duplicating.
    await removeTripMember(owner.id, trip.id, removed.id, departure());
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: removed.id, role: TripRole.MEMBER },
    });
    await removeTripMember(owner.id, trip.id, removed.id, departure());
    const rows = await prisma.tripMemberRemoval.findMany({ where: { tripId: trip.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].removedAt.getTime()).toBeGreaterThan(first.removedAt.getTime());
    await expect(acceptTripInvite(removed.id, oldInvite.token)).rejects.toMatchObject({
      code: "MEMBER_REMOVED",
    });

    await deleteTrip(owner.id, trip.id);
    expect(await prisma.tripMemberRemoval.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await prisma.user.count({ where: { id: removed.id } })).toBe(1);
  });

  it("reads ?confirmBalance=1 on the leave and remove routes (Wave H H-D2)", async () => {
    const owner = await user("Owner");
    const leaving = await user("Leaving");
    const removed = await user("Removed");
    const trip = await tripWithDebts(
      owner.id,
      [leaving.id, removed.id],
      [
        [owner.id, leaving.id, "12.5"],
        [removed.id, owner.id, "3"],
      ],
      "USD",
    );
    authMock.mockResolvedValue({ user: { id: leaving.id } });
    const leaveParams = () => ({ params: Promise.resolve({ tripId: trip.id }) });
    const warned = await leaveTripRoute(
      departureRequest("POST", `${trip.id}/leave`, "?confirmBalance=0"),
      leaveParams(),
    );
    expect(warned.status).toBe(409);
    expect(await warned.json()).toEqual({
      error: { code: "OUTSTANDING_BALANCE", message: "You still owe 12.50 USD in this trip." },
    });
    const left = await leaveTripRoute(
      departureRequest("POST", `${trip.id}/leave`, "?confirmBalance=1"),
      leaveParams(),
    );
    expect(left.status).toBe(204);

    authMock.mockResolvedValue({ user: { id: owner.id } });
    const removeParams = () => ({
      params: Promise.resolve({ tripId: trip.id, userId: removed.id }),
    });
    const blocked = await removeMemberRoute(
      departureRequest("DELETE", `${trip.id}/members/${removed.id}`),
      removeParams(),
    );
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toEqual({
      error: {
        code: "OUTSTANDING_BALANCE",
        message: "This member is still owed 3.00 USD in this trip.",
      },
    });
    const done = await removeMemberRoute(
      departureRequest("DELETE", `${trip.id}/members/${removed.id}`, "?confirmBalance=1"),
      removeParams(),
    );
    expect(done.status).toBe(204);
    expect((await listTripMembers(owner.id, trip.id)).map((item) => item.userId)).toEqual([
      owner.id,
    ]);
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

  it("lets only an ACTIVE OWNER set and clear the cover, independent of planMode (M9-F5)", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const outsider = await user("Outsider");
    const trip = await createTrip(owner.id, input());
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
    });

    const set = await updateTripCover(
      owner.id,
      trip.id,
      updateTripCoverSchema.parse({ coverKey: "tropical-beach" }),
    );
    expect(set).toMatchObject({
      id: trip.id,
      name: "Da Nang 2026",
      destination: "Da Nang",
      coverKey: "tropical-beach",
      currentUserRole: "OWNER",
      attribution: null,
    });
    expect(await getTripForUser(member.id, trip.id)).toMatchObject({
      coverKey: "tropical-beach",
      currentUserRole: "MEMBER",
    });
    expect((await listTripsForUser(member.id))[0]).toMatchObject({
      id: trip.id,
      coverKey: "tropical-beach",
      role: "MEMBER",
    });

    for (const actor of [member, outsider]) {
      await expect(
        updateTripCover(actor.id, trip.id, { coverKey: "santorini" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    }
    await expect(
      updateTripCover(owner.id, `missing-${crypto.randomUUID()}`, { coverKey: "santorini" }),
    ).rejects.toMatchObject({ code: "TRIP_NOT_FOUND", status: 404 });

    await updateTripPlanMode(owner.id, trip.id, PlanMode.VIEW);
    expect(await updateTripCover(owner.id, trip.id, { coverKey: "coral-sea" })).toMatchObject({
      coverKey: "coral-sea",
      planMode: "VIEW",
    });
    await expect(
      updateTripCover(member.id, trip.id, { coverKey: "santorini" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    expect(await updateTripCover(owner.id, trip.id, { coverKey: null })).toMatchObject({
      coverKey: null,
    });
    expect((await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).coverKey).toBeNull();

    await prisma.user.update({ where: { id: owner.id }, data: { status: UserStatus.DELETED } });
    await expect(
      updateTripCover(owner.id, trip.id, { coverKey: "santorini" }),
    ).rejects.toMatchObject({ code: "ACCOUNT_DISABLED", status: 403 });
    expect((await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).coverKey).toBeNull();
  });

  it("serves PUT /cover with origin, auth, validation and owner checks (M9-F5)", async () => {
    const owner = await user("Owner");
    const member = await user("Member");
    const outsider = await user("Outsider");
    const banned = await user("Banned");
    const trip = await createTrip(owner.id, input());
    await prisma.tripMember.createMany({
      data: [
        { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
        { tripId: trip.id, userId: banned.id, role: TripRole.MEMBER },
      ],
    });

    authMock.mockResolvedValue(null);
    const anonymous = await coverRequest(trip.id, { coverKey: "mountain-temple" });
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toMatchObject({ error: { code: "AUTH_REQUIRED" } });

    authMock.mockResolvedValue({ user: { id: owner.id } });
    const crossOrigin = await coverRequest(
      trip.id,
      { coverKey: "mountain-temple" },
      "https://evil.example",
    );
    expect(crossOrigin.status).toBe(403);
    expect(await crossOrigin.json()).toMatchObject({ error: { code: "INVALID_ORIGIN" } });

    for (const body of [{}, { coverKey: "unknown-cover" }, { coverKey: "" }, { coverKey: 7 }]) {
      const invalid = await coverRequest(trip.id, body);
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }
    expect((await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).coverKey).toBeNull();

    const ok = await coverRequest(trip.id, { coverKey: "mountain-temple" });
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toMatchObject({
      id: trip.id,
      coverKey: "mountain-temple",
      currentUserRole: "OWNER",
      startDate: "2026-06-10",
    });
    expect(body).not.toHaveProperty("sourceAuthorId");
    expect(body).not.toHaveProperty("sourcePublicPlan");

    const missing = await coverRequest(`missing-${crypto.randomUUID()}`, {
      coverKey: "mountain-temple",
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: { code: "TRIP_NOT_FOUND" } });

    for (const actor of [member, outsider]) {
      authMock.mockResolvedValue({ user: { id: actor.id } });
      const forbidden = await coverRequest(trip.id, { coverKey: "santorini" });
      expect(forbidden.status).toBe(403);
      expect(await forbidden.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
    }

    await prisma.user.update({ where: { id: banned.id }, data: { status: UserStatus.BANNED } });
    authMock.mockResolvedValue({ user: { id: banned.id } });
    const disabled = await coverRequest(trip.id, { coverKey: "santorini" });
    expect(disabled.status).toBe(403);
    expect(await disabled.json()).toMatchObject({ error: { code: "ACCOUNT_DISABLED" } });

    authMock.mockResolvedValue({ user: { id: owner.id } });
    const cleared = await coverRequest(trip.id, { coverKey: null });
    expect(cleared.status).toBe(200);
    expect(await cleared.json()).toMatchObject({ coverKey: null });
    expect((await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).coverKey).toBeNull();
  });
});
