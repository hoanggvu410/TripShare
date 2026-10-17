import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createExpenseSchema, updateExpenseSchema } from "@/domain/expense/validation";
import { createTripSchema, updateTripSchema } from "@/modules/trips/domain/validation";
import { PlanMode, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpenses,
  updateExpense,
} from "@/services/expense-service";
import { getSettlement } from "@/services/settlement-service";
import { createTrip, updateTrip } from "@/modules/trips/server";

async function clean() {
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

async function person(name: string) {
  return prisma.user.create({
    data: {
      name,
      email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
}

async function fixture(currency = "VND") {
  const [owner, creator, payer] = await Promise.all([
    person("Owner"),
    person("Creator"),
    person("Payer"),
  ]);
  const trip = await createTrip(
    owner.id,
    createTripSchema.parse({
      name: "M5 test",
      destination: "Da Nang",
      startDate: "2026-10-01",
      endDate: "2026-10-04",
      currency,
    }),
  );
  await prisma.tripMember.createMany({
    data: [
      { tripId: trip.id, userId: creator.id, role: "MEMBER" },
      { tripId: trip.id, userId: payer.id, role: "MEMBER" },
    ],
  });
  return { trip, owner, creator, payer };
}

function input(paidBy: string, participants: string[], amount = "101") {
  return createExpenseSchema.parse({
    paidBy,
    amount,
    description: "Dinner",
    splitType: "EQUAL",
    expenseDate: "2026-10-02T12:00:00.000Z",
    splits: participants.map((userId) => ({ userId })),
  });
}

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("M5 PostgreSQL expense accounting", () => {
  it("creates atomic exact splits, keeps payer and creator distinct, and calculates settlement", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(
      creator.id,
      trip.id,
      input(payer.id, [owner.id, creator.id], "101"),
    );
    expect(expense).toMatchObject({
      paidBy: payer.id,
      createdBy: creator.id,
      amount: "101",
      splitType: "EQUAL",
    });
    expect(expense.splits.map((split) => split.amount).sort()).toEqual(["50", "51"]);
    expect(await prisma.expenseSplit.count({ where: { expenseId: expense.id } })).toBe(2);
    const result = await getSettlement(owner.id, trip.id);
    expect(result.balances).toEqual(
      expect.arrayContaining([
        { userId: payer.id, balance: "101" },
        {
          userId: owner.id,
          balance:
            expense.splits.find((split) => split.userId === owner.id)?.amount === "51"
              ? "-51"
              : "-50",
        },
      ]),
    );
    expect(result.transfers).toHaveLength(2);
    expect(await listExpenses(owner.id, trip.id)).toHaveLength(1);
  });

  it("rejects OWNER and payer edits to another creator's expense", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(creator.id, trip.id, input(payer.id, [owner.id]));
    const change = updateExpenseSchema.parse({ description: "Changed" });
    await expect(updateExpense(owner.id, trip.id, expense.id, change)).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
    });
    await expect(deleteExpense(payer.id, trip.id, expense.id)).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
    });
    expect((await getExpense(creator.id, trip.id, expense.id)).description).toBe("Dinner");
  });

  it("replaces splits atomically and requires current participants on every write", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(
      creator.id,
      trip.id,
      input(payer.id, [owner.id, creator.id]),
    );
    const updated = await updateExpense(
      creator.id,
      trip.id,
      expense.id,
      updateExpenseSchema.parse({
        amount: "100",
        splitType: "CUSTOM",
        splits: [
          { userId: owner.id, amount: "75" },
          { userId: creator.id, amount: "25" },
        ],
      }),
    );
    expect(updated.splits.map((split) => split.amount).sort()).toEqual(["25", "75"]);
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: owner.id } },
    });
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({ description: "Again" }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_SPLIT" });
    expect((await getExpense(creator.id, trip.id, expense.id)).description).toBe("Dinner");
  });

  it("locks currency after first expense including combined date and currency PATCH", async () => {
    const { trip, owner, creator, payer } = await fixture();
    await createExpense(creator.id, trip.id, input(payer.id, [owner.id]));
    await expect(
      updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "USD" })),
    ).rejects.toMatchObject({ code: "TRIP_CURRENCY_LOCKED", status: 409 });
    await expect(
      updateTrip(
        owner.id,
        trip.id,
        updateTripSchema.parse({ currency: "USD", startDate: "2026-10-02" }),
      ),
    ).rejects.toMatchObject({ code: "TRIP_CURRENCY_LOCKED", status: 409 });
    const current = await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } });
    expect(current.currency).toBe("VND");
    expect(current.startDate.toISOString().slice(0, 10)).toBe("2026-10-01");
  });

  it("retains historical accounting after membership removal and user DELETED", async () => {
    const { trip, owner, creator, payer } = await fixture();
    await createExpense(creator.id, trip.id, input(payer.id, [creator.id]));
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: payer.id } },
    });
    await prisma.user.update({ where: { id: payer.id }, data: { status: UserStatus.DELETED } });
    const settlement = await getSettlement(owner.id, trip.id);
    expect(settlement.balances).toContainEqual({ userId: payer.id, balance: "101" });
    expect(settlement.transfers).toContainEqual({
      fromUserId: creator.id,
      toUserId: payer.id,
      amount: "101",
    });
  });

  it("permits expenses in VIEW mode and fails closed for unsupported currency", async () => {
    const { trip, creator, payer } = await fixture();
    await prisma.trip.update({ where: { id: trip.id }, data: { planMode: PlanMode.VIEW } });
    await expect(
      createExpense(creator.id, trip.id, input(payer.id, [creator.id])),
    ).resolves.toMatchObject({ amount: "101" });
    const other = await fixture("KWD");
    await expect(
      createExpense(other.creator.id, other.trip.id, input(other.payer.id, [other.creator.id])),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_EXPENSE_CURRENCY", status: 422 });
    await expect(getSettlement(other.owner.id, other.trip.id)).rejects.toMatchObject({
      code: "UNSUPPORTED_EXPENSE_CURRENCY",
      status: 422,
    });
  });

  it("allows a pre-expense currency change and enforces VND, JPY, USD, EUR precision", async () => {
    const { trip, owner, creator, payer } = await fixture("VND");
    await updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "JPY" }));
    await expect(
      createExpense(creator.id, trip.id, input(payer.id, [creator.id], "1.01")),
    ).rejects.toMatchObject({ code: "INVALID_AMOUNT" });
    const yen = await createExpense(creator.id, trip.id, input(payer.id, [creator.id], "1"));
    expect(yen.amount).toBe("1");
    await deleteExpense(creator.id, trip.id, yen.id);
    await updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "USD" }));
    const dollars = await createExpense(creator.id, trip.id, input(payer.id, [creator.id], "1.23"));
    expect(dollars.amount).toBe("1.23");
    await deleteExpense(creator.id, trip.id, dollars.id);
    await updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "EUR" }));
    const euros = await createExpense(creator.id, trip.id, input(payer.id, [creator.id], "1.23"));
    expect(euros.amount).toBe("1.23");
    await expect(
      updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "VND" })),
    ).rejects.toMatchObject({ code: "TRIP_CURRENCY_LOCKED" });
  });

  it("persists percentage allocations and rejects malformed custom totals without replacing rows", async () => {
    const { trip, owner, creator, payer } = await fixture("USD");
    const expense = await createExpense(
      creator.id,
      trip.id,
      createExpenseSchema.parse({
        paidBy: payer.id,
        amount: "0.01",
        description: "Tiny cost",
        splitType: "PERCENTAGE",
        expenseDate: "2026-10-02T12:00:00.000Z",
        splits: [
          { userId: creator.id, percentage: 50 },
          { userId: owner.id, percentage: 50 },
        ],
      }),
    );
    expect(expense.splits.map((split) => split.amount)).toEqual(
      expect.arrayContaining(["0.00", "0.01"]),
    );
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({
          splitType: "CUSTOM",
          splits: [{ userId: creator.id, amount: "0.02" }],
        }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_SPLIT" });
    const persisted = await getExpense(creator.id, trip.id, expense.id);
    expect(persisted.splitType).toBe("PERCENTAGE");
    expect(persisted.splits).toEqual(expense.splits);
  });

  it("rolls back Expense creation when split insert fails", async () => {
    const { trip, creator, payer } = await fixture();
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION fail_m5_split() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'split failure'; END; $$ LANGUAGE plpgsql`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_m5_split BEFORE INSERT ON "ExpenseSplit" FOR EACH ROW EXECUTE FUNCTION fail_m5_split()`,
    );
    try {
      await expect(
        createExpense(creator.id, trip.id, input(payer.id, [creator.id])),
      ).rejects.toThrow();
      expect(await prisma.expense.count({ where: { tripId: trip.id } })).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER fail_m5_split ON "ExpenseSplit"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION fail_m5_split()`);
    }
  });

  it("rolls back split replacement and Expense fields when a new split insert fails", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(creator.id, trip.id, input(payer.id, [creator.id]));
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION fail_m5_split_update() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'split replacement failure'; END; $$ LANGUAGE plpgsql`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_m5_split_update BEFORE INSERT ON "ExpenseSplit" FOR EACH ROW EXECUTE FUNCTION fail_m5_split_update()`,
    );
    try {
      await expect(
        updateExpense(
          creator.id,
          trip.id,
          expense.id,
          updateExpenseSchema.parse({
            amount: "200",
            description: "Changed",
            splits: [{ userId: owner.id }, { userId: creator.id }],
          }),
        ),
      ).rejects.toThrow();
      const persisted = await getExpense(creator.id, trip.id, expense.id);
      expect(persisted.amount).toBe("101");
      expect(persisted.description).toBe("Dinner");
      expect(persisted.splits).toEqual(expense.splits);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER fail_m5_split_update ON "ExpenseSplit"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION fail_m5_split_update()`);
    }
  });

  it("waits for member-row removal and rejects a stale participant without partial expense", async () => {
    const { trip, owner, creator, payer } = await fixture();
    let locked!: () => void;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const removal = prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`SELECT "id" FROM "TripMember" WHERE "tripId" = ${trip.id} AND "userId" = ${owner.id} FOR UPDATE`;
        locked();
        await gate;
        await transaction.tripMember.delete({
          where: { tripId_userId: { tripId: trip.id, userId: owner.id } },
        });
      },
      { timeout: 10_000 },
    );
    await ready;
    const creation = createExpense(creator.id, trip.id, input(payer.id, [owner.id]));
    release();
    await removal;
    await expect(creation).rejects.toMatchObject({ code: "INVALID_SPLIT" });
    expect(await prisma.expense.count({ where: { tripId: trip.id } })).toBe(0);
  });

  it("serializes concurrent currency change and Expense creation on the Trip row", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const [created, changed] = await Promise.allSettled([
      createExpense(creator.id, trip.id, input(payer.id, [creator.id])),
      updateTrip(owner.id, trip.id, updateTripSchema.parse({ currency: "USD" })),
    ]);
    const current = await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } });
    const expenses = await prisma.expense.findMany({ where: { tripId: trip.id } });
    if (created.status !== "fulfilled") throw created.reason;
    expect(expenses).toHaveLength(1);
    if (changed.status === "fulfilled") {
      expect(current.currency).toBe("USD");
      expect(created.value.amount).toBe("101.00");
    } else {
      expect(changed.reason).toMatchObject({ code: "TRIP_CURRENCY_LOCKED" });
      expect(current.currency).toBe("VND");
      expect(created.value.amount).toBe("101");
    }
  });

  it("fails settlement closed for corrupted persisted split sums", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(creator.id, trip.id, input(payer.id, [creator.id]));
    await prisma.expenseSplit.update({
      where: { expenseId_userId: { expenseId: expense.id, userId: creator.id } },
      data: { amount: "100" },
    });
    await expect(getSettlement(owner.id, trip.id)).rejects.toMatchObject({
      code: "INVALID_ACCOUNTING_STATE",
    });
  });

  it("enforces DB amount checks and Trip cascade", async () => {
    const { trip, creator, payer } = await fixture();
    const expense = await createExpense(creator.id, trip.id, input(payer.id, [creator.id]));
    await expect(
      prisma.expense.update({ where: { id: expense.id }, data: { amount: "0" } }),
    ).rejects.toThrow();
    await expect(
      prisma.expenseSplit.update({
        where: { expenseId_userId: { expenseId: expense.id, userId: creator.id } },
        data: { amount: "-1" },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.expenseSplit.update({
        where: { expenseId_userId: { expenseId: expense.id, userId: creator.id } },
        data: { percentage: 101 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.expenseSplit.create({
        data: { expenseId: expense.id, userId: creator.id, amount: "0" },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.expenseSplit.create({
        data: { expenseId: expense.id, userId: "missing-user", amount: "0" },
      }),
    ).rejects.toThrow();
    await prisma.trip.delete({ where: { id: trip.id } });
    expect(await prisma.expense.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await prisma.expenseSplit.count({ where: { expenseId: expense.id } })).toBe(0);
  });
});
