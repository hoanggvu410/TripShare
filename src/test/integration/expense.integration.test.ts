import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { POST as createPaymentRoute } from "@/app/api/v1/trips/[tripId]/settlement/payments/route";
import { DELETE as deletePaymentRoute } from "@/app/api/v1/trips/[tripId]/settlement/payments/[paymentId]/route";
import { GET as settlementRoute } from "@/app/api/v1/trips/[tripId]/settlement/route";
import {
  createExpenseSchema,
  createSettlementPaymentSchema,
  updateExpenseSchema,
} from "@/modules/expenses/domain/validation";
import { createTripSchema, updateTripSchema } from "@/modules/trips/domain/validation";
import { PlanMode, UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import {
  createExpense,
  createSettlementPayment,
  deleteExpense,
  deleteSettlementPayment,
  getExpense,
  listExpenses,
  updateExpense,
  getSettlement,
  getExpenseDisplayNames,
  readMemberBalance,
} from "@/modules/expenses/server";
import {
  acceptTripInvite,
  createTrip,
  issueTripInvite,
  leaveTrip,
  removeTripMember,
} from "@/modules/trips/server";
import { updateTrip } from "@/test/support/composed-services";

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

  it("replaces splits atomically and requires current participants for people an edit adds", async () => {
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
    const gone = await person("Gone");
    await prisma.tripMember.create({ data: { tripId: trip.id, userId: gone.id, role: "MEMBER" } });
    await prisma.tripMember.deleteMany({
      where: { tripId: trip.id, userId: { in: [owner.id, gone.id] } },
    });
    // Wave H (plan 37 H-D5): an edit that does not add the former member is allowed.
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({ description: "Again" }),
      ),
    ).resolves.toMatchObject({ description: "Again" });
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({
          splitType: "CUSTOM",
          splits: [
            { userId: gone.id, amount: "50" },
            { userId: creator.id, amount: "50" },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_SPLIT" });
    expect((await getExpense(creator.id, trip.id, expense.id)).description).toBe("Again");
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
    // Settled into a value at once, like the tick race below: an early rejection must not be
    // reported as unhandled while `removal` is still pending.
    const creationOutcome = createExpense(creator.id, trip.id, input(payer.id, [owner.id])).then(
      () => null,
      (error: unknown) => error,
    );
    release();
    await removal;
    expect(await creationOutcome).toMatchObject({ code: "INVALID_SPLIT" });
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

// --- FEAT-01-B2 settlement payments (plan 24 §1.6) ---

type Transfer = { fromUserId: string; toUserId: string; amount: string };

function custom(paidBy: string, userId: string, amount: string) {
  return createExpenseSchema.parse({
    paidBy,
    amount,
    description: "Transfer fixture",
    splitType: "CUSTOM",
    expenseDate: "2026-10-02T12:00:00.000Z",
    splits: [{ userId, amount }],
  });
}

function tick(transfer: Transfer) {
  return createSettlementPaymentSchema.parse(transfer);
}

/** Payer paid 300 split evenly by owner, creator, payer; Bystander is a member in no transfer. */
async function paymentFixture(currency = "VND") {
  const base = await fixture(currency);
  const bystander = await person("Bystander");
  await prisma.tripMember.create({
    data: { tripId: base.trip.id, userId: bystander.id, role: "MEMBER" },
  });
  await createExpense(
    base.creator.id,
    base.trip.id,
    input(base.payer.id, [base.owner.id, base.creator.id, base.payer.id], "300"),
  );
  const { transfers } = await getSettlement(base.owner.id, base.trip.id);
  expect(transfers).toHaveLength(2);
  return { ...base, bystander, transfers };
}

/** Balances A 8, B −8, C −9, D −2, E −7, F 18 (plan 24 §1.6): five suggested transfers. */
async function sixFixture() {
  const users = await Promise.all(["A", "B", "C", "D", "E", "F"].map((name) => person(name)));
  const [a, ...others] = users;
  const trip = await createTrip(
    a.id,
    createTripSchema.parse({
      name: "Stable list",
      destination: "Hue",
      startDate: "2026-10-01",
      endDate: "2026-10-02",
      currency: "VND",
    }),
  );
  await prisma.tripMember.createMany({
    data: others.map((user) => ({ tripId: trip.id, userId: user.id, role: "MEMBER" as const })),
  });
  const balances = [-8, -9, -2, -7, 18];
  for (const [index, user] of others.entries()) {
    const value = balances[index];
    await createExpense(
      a.id,
      trip.id,
      value > 0 ? custom(user.id, a.id, String(value)) : custom(a.id, user.id, String(-value)),
    );
  }
  return { trip, users };
}

function mutation(url: string, method: "POST" | "DELETE", body?: unknown) {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      origin: new URL(getAuthEnvironment().APP_URL).origin,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function postPayment(tripId: string, body: unknown) {
  return createPaymentRoute(
    mutation(`http://localhost/api/v1/trips/${tripId}/settlement/payments`, "POST", body),
    { params: Promise.resolve({ tripId }) },
  );
}

function deletePayment(tripId: string, paymentId: string) {
  return deletePaymentRoute(
    mutation(`http://localhost/api/v1/trips/${tripId}/settlement/payments/${paymentId}`, "DELETE"),
    { params: Promise.resolve({ tripId, paymentId }) },
  );
}

async function waitForLockWaiters(count: number) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const rows = await prisma.$queryRaw<Array<{ waiting: number }>>`
      SELECT COUNT(*)::int AS "waiting" FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `;
    if ((rows[0]?.waiting ?? 0) >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for ${count} lock waiter(s).`);
}

describe("FEAT-01-B2 PostgreSQL settlement payments", () => {
  beforeEach(() => authMock.mockReset());

  it("payer ticks (201) and payee unticks (204) through the routes; GET reflects both", async () => {
    const { trip, owner, payer, transfers } = await paymentFixture();
    const [first, second] = transfers;
    authMock.mockResolvedValue({ user: { id: first.fromUserId } });
    const created = await postPayment(trip.id, first);
    expect(created.status).toBe(201);
    const payment = await created.json();
    expect(payment).toEqual({
      id: expect.any(String),
      fromUserId: first.fromUserId,
      toUserId: payer.id,
      amount: "100",
      original: null,
      createdBy: first.fromUserId,
      createdAt: expect.any(String),
    });

    authMock.mockResolvedValue({ user: { id: owner.id } });
    const read = await settlementRoute(new Request("http://localhost"), {
      params: Promise.resolve({ tripId: trip.id }),
    });
    expect(read.status).toBe(200);
    const settlement = await read.json();
    expect(settlement.transfers).toEqual([second]);
    expect(settlement.balances).toContainEqual({ userId: first.fromUserId, balance: "0" });
    expect(settlement.balances).toContainEqual({ userId: payer.id, balance: "100" });
    expect(settlement.payments).toEqual([payment]);
    expect(settlement.reduction).toEqual({ directCount: 2, simplifiedCount: 2 });

    authMock.mockResolvedValue({ user: { id: payer.id } });
    const removed = await deletePayment(trip.id, payment.id);
    expect(removed.status).toBe(204);
    expect(await removed.text()).toBe("");
    const after = await getSettlement(owner.id, trip.id);
    expect(after.transfers).toEqual(transfers);
    expect(after.payments).toEqual([]);
  });

  it("rejects malformed bodies and cross-origin mutations at the route", async () => {
    const { trip, transfers } = await paymentFixture();
    authMock.mockResolvedValue({ user: { id: transfers[0].fromUserId } });
    for (const body of [
      { ...transfers[0], amount: "1e2" },
      { ...transfers[0], toUserId: transfers[0].fromUserId },
      { ...transfers[0], extra: true },
    ]) {
      const response = await postPayment(trip.id, body);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    }
    const foreign = await createPaymentRoute(
      new Request(`http://localhost/api/v1/trips/${trip.id}/settlement/payments`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.example" },
        body: JSON.stringify(transfers[0]),
      }),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    expect(foreign.status).toBe(403);
    expect(await prisma.settlementPayment.count()).toBe(0);
  });

  it("undo of a non-latest payment returns 204 and the original list minus the other line", async () => {
    const { trip, users } = await sixFixture();
    const original = (await getSettlement(users[0].id, trip.id)).transfers;
    expect(original).toHaveLength(5);
    const lineA = original[1];
    const lineB = original[3];
    const paymentA = await createSettlementPayment(lineA.fromUserId, trip.id, tick(lineA));
    await createSettlementPayment(lineB.toUserId, trip.id, tick(lineB));
    expect((await getSettlement(users[0].id, trip.id)).transfers).toEqual([
      original[0],
      original[2],
      original[4],
    ]);
    authMock.mockResolvedValue({ user: { id: lineA.toUserId } });
    expect((await deletePayment(trip.id, paymentA.id)).status).toBe(204);
    expect((await getSettlement(users[0].id, trip.id)).transfers).toEqual(
      original.filter((_, index) => index !== 3),
    );
  });

  it("orders createdAt by commit, not transaction start (clock_timestamp default)", async () => {
    const defaults = await prisma.$queryRaw<Array<{ expression: string }>>`
      SELECT pg_get_expr(d.adbin, d.adrelid) AS "expression"
      FROM pg_attrdef d
      JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
      WHERE d.adrelid = '"SettlementPayment"'::regclass AND a.attname = 'createdAt'
    `;
    expect(defaults).toEqual([{ expression: "clock_timestamp()" }]);

    const { trip, transfers } = await paymentFixture();
    const [early, late] = transfers;
    let locked!: () => void;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Hold the first actor's User row so its tick starts its transaction and then waits.
    const holder = prisma.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${early.fromUserId} FOR UPDATE`;
        locked();
        await gate;
      },
      { timeout: 10_000 },
    );
    await ready;
    const startedFirst = createSettlementPayment(early.fromUserId, trip.id, tick(early));
    await waitForLockWaiters(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const committedFirst = await createSettlementPayment(late.fromUserId, trip.id, tick(late));
    release();
    await holder;
    const committedSecond = await startedFirst;
    expect(Date.parse(committedSecond.createdAt)).toBeGreaterThan(
      Date.parse(committedFirst.createdAt),
    );
    const settlement = await getSettlement(early.fromUserId, trip.id);
    expect(settlement.transfers).toEqual([]);
    expect(settlement.payments.map((payment) => payment.id)).toEqual([
      committedSecond.id,
      committedFirst.id,
    ]);
  });

  it("allows only the payer or the receiver, as ACTIVE current members", async () => {
    const { trip, payer, bystander, transfers } = await paymentFixture();
    const [line] = transfers;
    const outsider = await person("Outsider");
    for (const actor of [bystander.id, outsider.id]) {
      await expect(createSettlementPayment(actor, trip.id, tick(line))).rejects.toMatchObject({
        code: "FORBIDDEN",
        status: 403,
      });
    }
    const payment = await createSettlementPayment(payer.id, trip.id, tick(line));
    expect(payment.createdBy).toBe(payer.id);
    for (const actor of [bystander.id, outsider.id]) {
      await expect(deleteSettlementPayment(actor, trip.id, payment.id)).rejects.toMatchObject({
        code: "FORBIDDEN",
        status: 403,
      });
    }
    await prisma.user.update({ where: { id: payer.id }, data: { status: UserStatus.DELETED } });
    await expect(deleteSettlementPayment(payer.id, trip.id, payment.id)).rejects.toMatchObject({
      code: "ACCOUNT_DISABLED",
      status: 403,
    });
    await expect(
      createSettlementPayment(payer.id, trip.id, tick(transfers[1])),
    ).rejects.toMatchObject({ code: "ACCOUNT_DISABLED", status: 403 });
    await deleteSettlementPayment(line.fromUserId, trip.id, payment.id);
    expect(await prisma.settlementPayment.count({ where: { tripId: trip.id } })).toBe(0);
  });

  it("returns 409 SETTLEMENT_CHANGED for a stale or non-matching transfer", async () => {
    const { trip, owner, creator, payer, transfers } = await paymentFixture();
    const [line] = transfers;
    await createExpense(creator.id, trip.id, input(payer.id, [owner.id, creator.id], "60"));
    await expect(
      createSettlementPayment(line.fromUserId, trip.id, tick(line)),
    ).rejects.toMatchObject({ code: "SETTLEMENT_CHANGED", status: 409 });
    const current = (await getSettlement(owner.id, trip.id)).transfers[0];
    for (const amount of ["1", "130.5", "0"]) {
      await expect(
        createSettlementPayment(current.fromUserId, trip.id, tick({ ...current, amount })),
      ).rejects.toMatchObject({ code: "SETTLEMENT_CHANGED", status: 409 });
    }
    await expect(
      createSettlementPayment(
        current.toUserId,
        trip.id,
        tick({
          fromUserId: current.toUserId,
          toUserId: current.fromUserId,
          amount: current.amount,
        }),
      ),
    ).rejects.toMatchObject({ code: "SETTLEMENT_CHANGED", status: 409 });
    expect(await prisma.settlementPayment.count()).toBe(0);
    await expect(
      createSettlementPayment(
        current.fromUserId,
        trip.id,
        tick({ ...current, amount: `${current.amount}.0` }),
      ),
    ).resolves.toMatchObject({ amount: current.amount });
  });

  it("serializes two concurrent ticks of one transfer: exactly one 201 and one 409", async () => {
    const { trip, payer, transfers } = await paymentFixture();
    const [line] = transfers;
    const results = await Promise.allSettled([
      createSettlementPayment(line.fromUserId, trip.id, tick(line)),
      createSettlementPayment(payer.id, trip.id, tick(line)),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "SETTLEMENT_CHANGED",
      status: 409,
    });
    expect(await prisma.settlementPayment.count({ where: { tripId: trip.id } })).toBe(1);
  });

  it("returns 404 for a payment of another Trip and cascades on Trip delete", async () => {
    const first = await paymentFixture();
    const second = await paymentFixture();
    const payment = await createSettlementPayment(
      first.payer.id,
      first.trip.id,
      tick(first.transfers[0]),
    );
    authMock.mockResolvedValue({ user: { id: second.payer.id } });
    for (const paymentId of [payment.id, "missing-payment"]) {
      const response = await deletePayment(second.trip.id, paymentId);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: {
          code: "SETTLEMENT_PAYMENT_NOT_FOUND",
          message: "Settlement payment was not found.",
        },
      });
    }
    expect(await prisma.settlementPayment.count({ where: { id: payment.id } })).toBe(1);
    const foreignKeys = await prisma.$queryRaw<Array<{ column: string; onDelete: string }>>`
      SELECT a.attname AS "column", c.confdeltype::text AS "onDelete"
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.conrelid = '"SettlementPayment"'::regclass AND c.contype = 'f'
      ORDER BY a.attname
    `;
    expect(foreignKeys).toEqual([
      { column: "createdBy", onDelete: "r" },
      { column: "fromUserId", onDelete: "r" },
      { column: "toUserId", onDelete: "r" },
      { column: "tripId", onDelete: "c" },
    ]);
    await prisma.trip.delete({ where: { id: first.trip.id } });
    expect(await prisma.settlementPayment.count({ where: { id: payment.id } })).toBe(0);
  });

  it("waits for an in-flight member removal and then rejects the removed actor's tick", async () => {
    const { trip, transfers } = await paymentFixture();
    const [line] = transfers;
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
        await transaction.$queryRaw`SELECT "id" FROM "TripMember" WHERE "tripId" = ${trip.id} AND "userId" = ${line.fromUserId} FOR UPDATE`;
        locked();
        await gate;
        await transaction.tripMember.delete({
          where: { tripId_userId: { tripId: trip.id, userId: line.fromUserId } },
        });
      },
      { timeout: 10_000 },
    );
    await ready;
    // Settle the tick into a value at once: it may reject before `removal` resolves, and a
    // rejection with no handler yet is reported by Vitest as an unhandled error.
    const tickOutcome = createSettlementPayment(line.fromUserId, trip.id, tick(line)).then(
      () => null,
      (error: unknown) => error,
    );
    await waitForLockWaiters(1);
    release();
    await removal;
    expect(await tickOutcome).toMatchObject({ code: "FORBIDDEN", status: 403 });
    expect(await prisma.settlementPayment.count({ where: { tripId: trip.id } })).toBe(0);
  });

  it("does not depend on planMode VIEW", async () => {
    const { trip, transfers } = await paymentFixture();
    await prisma.trip.update({ where: { id: trip.id }, data: { planMode: PlanMode.VIEW } });
    const payment = await createSettlementPayment(
      transfers[0].toUserId,
      trip.id,
      tick(transfers[0]),
    );
    await expect(
      deleteSettlementPayment(transfers[0].fromUserId, trip.id, payment.id),
    ).resolves.toBeUndefined();
  });

  it("keeps historical payments of former and DELETED members; the other party can still tick", async () => {
    const { trip, owner, payer, transfers } = await paymentFixture();
    const [line, other] = transfers;
    const kept = await createSettlementPayment(line.fromUserId, trip.id, tick(line));
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: other.fromUserId } },
    });
    await prisma.user.update({
      where: { id: other.fromUserId },
      data: { status: UserStatus.DELETED },
    });
    await expect(deleteSettlementPayment(other.fromUserId, trip.id, kept.id)).rejects.toMatchObject(
      { status: 403 },
    );
    const departed = await createSettlementPayment(payer.id, trip.id, tick(other));
    expect(departed).toMatchObject({ fromUserId: other.fromUserId, createdBy: payer.id });
    const settlement = await getSettlement(owner.id, trip.id);
    expect(settlement.transfers).toEqual([]);
    expect(settlement.payments.map((payment) => payment.id)).toEqual([departed.id, kept.id]);
    expect(settlement.balances).toContainEqual({ userId: other.fromUserId, balance: "0" });
  });

  it("enforces amount and distinct-party CHECK constraints in the database", async () => {
    const { trip, payer, transfers } = await paymentFixture();
    const from = transfers[0].fromUserId;
    for (const data of [
      { fromUserId: from, toUserId: payer.id, amount: "0" },
      { fromUserId: from, toUserId: payer.id, amount: "-1" },
      { fromUserId: payer.id, toUserId: payer.id, amount: "1" },
    ]) {
      await expect(
        prisma.settlementPayment.create({
          data: { ...data, tripId: trip.id, createdBy: payer.id },
        }),
      ).rejects.toThrow();
    }
    expect(await prisma.settlementPayment.count()).toBe(0);
  });

  it("records a transfer paid in another currency without changing the balances", async () => {
    const { trip, owner, transfers } = await paymentFixture();
    const [first, second] = transfers;
    authMock.mockResolvedValue({ user: { id: first.fromUserId } });
    const created = await postPayment(trip.id, {
      ...first,
      original: { amount: "4.10", currency: "USD" },
    });
    expect(created.status).toBe(201);
    const payment = await created.json();
    expect(payment).toMatchObject({ amount: "100", original: { amount: "4.1", currency: "USD" } });

    const after = await getSettlement(owner.id, trip.id);
    expect(after.transfers).toEqual([second]);
    expect(after.payments[0].original).toEqual({ amount: "4.1", currency: "USD" });
    const row = await prisma.settlementPayment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(row.originalAmount?.toString()).toBe("4.1");
    expect(row.originalCurrency).toBe("USD");

    // The notification and the activity log keep the trip currency.
    const note = await prisma.notification.findFirstOrThrow({
      where: { type: "SETTLEMENT_MARKED_PAID" },
    });
    expect(note.data).toMatchObject({ amount: "100", currency: "VND" });
  });

  it("refuses the trip currency, too many decimals and a missing field as the other currency", async () => {
    const { trip, transfers } = await paymentFixture();
    const [first] = transfers;
    authMock.mockResolvedValue({ user: { id: first.fromUserId } });
    for (const [original, status, code] of [
      [{ amount: "100", currency: "VND" }, 422, "INVALID_ORIGINAL_CURRENCY"],
      [{ amount: "4.123", currency: "USD" }, 422, "INVALID_AMOUNT"],
      [{ amount: "1.5", currency: "KRW" }, 422, "INVALID_AMOUNT"],
      [{ amount: "4" }, 400, "VALIDATION_ERROR"],
      [{ amount: "4", currency: "QQQ" }, 400, "VALIDATION_ERROR"],
    ] as const) {
      const response = await postPayment(trip.id, { ...first, original });
      expect(response.status).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    }
    expect(await prisma.settlementPayment.count()).toBe(0);
  });

  it("enforces the other-currency CHECK constraint in the database", async () => {
    const { trip, payer, transfers } = await paymentFixture();
    const base = {
      tripId: trip.id,
      fromUserId: transfers[0].fromUserId,
      toUserId: payer.id,
      amount: "100",
      createdBy: payer.id,
    };
    for (const extra of [
      { originalAmount: "4" },
      { originalCurrency: "USD" },
      { originalAmount: "0", originalCurrency: "USD" },
      { originalAmount: "4", originalCurrency: "usd" },
    ]) {
      await expect(
        prisma.settlementPayment.create({ data: { ...base, ...extra } }),
      ).rejects.toThrow();
    }
    expect(await prisma.settlementPayment.count()).toBe(0);
  });

  it("keeps reduction counts from Expenses only while transfers are ticked", async () => {
    const { trip, owner, transfers } = await paymentFixture("USD");
    expect(transfers.map((transfer) => transfer.amount)).toEqual(["100.00", "100.00"]);
    const before = await getSettlement(owner.id, trip.id);
    expect(before.reduction).toEqual({ directCount: 2, simplifiedCount: 2 });
    for (const line of transfers) await createSettlementPayment(line.toUserId, trip.id, tick(line));
    const after = await getSettlement(owner.id, trip.id);
    expect(after.transfers).toEqual([]);
    expect(after.reduction).toEqual(before.reduction);
    expect(after.payments.every((payment) => payment.amount === "100.00")).toBe(true);
  });
});

describe("Wave H readMemberBalance (plan 37 §4.1)", () => {
  const balanceOf = (tripId: string, userId: string) =>
    prisma.$transaction((transaction) => readMemberBalance(transaction, tripId, userId));

  it("equals the settlement balance of every member, signed, and is null at zero", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const idle = await person("Idle");
    await prisma.tripMember.create({ data: { tripId: trip.id, userId: idle.id, role: "MEMBER" } });
    await createExpense(creator.id, trip.id, input(payer.id, [owner.id, creator.id], "101"));
    const { balances } = await getSettlement(owner.id, trip.id);
    for (const { userId, balance } of balances) {
      expect(await balanceOf(trip.id, userId)).toEqual(
        /^-?0$/.test(balance) ? null : { balance, currency: "VND" },
      );
    }
    expect(await balanceOf(trip.id, payer.id)).toEqual({ balance: "101", currency: "VND" });
    expect(await balanceOf(trip.id, idle.id)).toBeNull();
    expect(await balanceOf(`missing-${crypto.randomUUID()}`, payer.id)).toBeNull();
  });

  it("includes SettlementPayments, keeps currency precision, and still reads former members", async () => {
    const { trip, owner, creator, payer } = await fixture("USD");
    await createExpense(creator.id, trip.id, input(creator.id, [owner.id, payer.id], "10"));
    expect(await balanceOf(trip.id, owner.id)).toEqual({ balance: "-5.00", currency: "USD" });
    await createSettlementPayment(
      owner.id,
      trip.id,
      createSettlementPaymentSchema.parse({
        fromUserId: owner.id,
        toUserId: creator.id,
        amount: "5.00",
      }),
    );
    expect(await balanceOf(trip.id, owner.id)).toBeNull();
    expect(await balanceOf(trip.id, creator.id)).toEqual({ balance: "5.00", currency: "USD" });
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: payer.id } },
    });
    expect(await balanceOf(trip.id, payer.id)).toEqual({ balance: "-5.00", currency: "USD" });
  });

  it("returns null for a Trip currency that Expenses do not support", async () => {
    const { trip, owner, creator } = await fixture();
    await createExpense(creator.id, trip.id, input(creator.id, [owner.id], "100"));
    await prisma.trip.update({ where: { id: trip.id }, data: { currency: "GBP" } });
    expect(await balanceOf(trip.id, owner.id)).toBeNull();
  });
});

describe("Wave H orphaned and former-member Expenses (plan 37 §4.2)", () => {
  const confirmed = { confirmBalance: true, readBalance: readMemberBalance };
  const describeOnly = (description: string) => updateExpenseSchema.parse({ description });

  it("edits an Expense that names a former member without adding anyone (H-D5)", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(
      creator.id,
      trip.id,
      input(payer.id, [payer.id, creator.id], "100"),
    );
    await leaveTrip(payer.id, trip.id, confirmed);
    await expect(
      updateExpense(creator.id, trip.id, expense.id, describeOnly("Renamed")),
    ).resolves.toMatchObject({ description: "Renamed", paidBy: payer.id });
    const resplit = await updateExpense(
      creator.id,
      trip.id,
      expense.id,
      updateExpenseSchema.parse({
        amount: "200",
        splitType: "CUSTOM",
        splits: [
          { userId: payer.id, amount: "120" },
          { userId: creator.id, amount: "80" },
        ],
      }),
    );
    expect(resplit).toMatchObject({ amount: "200", paidBy: payer.id, createdBy: creator.id });
    expect(resplit.splits.map((split) => [split.userId, split.amount])).toEqual(
      expect.arrayContaining([
        [payer.id, "120"],
        [creator.id, "80"],
      ]),
    );
    // The owner was never on this Expense, so making them payer adds a person: still checked.
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: owner.id } },
    });
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({ paidBy: owner.id }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_SPLIT", status: 422 });
    // Moving the payment to a current participant keeps the former member as a participant.
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({ paidBy: creator.id }),
      ),
    ).resolves.toMatchObject({ paidBy: creator.id });
  });

  it("rejects adding a former member as payer or participant with 422 INVALID_SPLIT", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(
      creator.id,
      trip.id,
      input(creator.id, [owner.id, creator.id]),
    );
    await leaveTrip(payer.id, trip.id, confirmed);
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({ paidBy: payer.id }),
      ),
    ).rejects.toMatchObject({
      code: "INVALID_SPLIT",
      status: 422,
      message: "Payer and participants must be current Trip members.",
    });
    await expect(
      updateExpense(
        creator.id,
        trip.id,
        expense.id,
        updateExpenseSchema.parse({ splits: [{ userId: payer.id }, { userId: creator.id }] }),
      ),
    ).rejects.toMatchObject({ code: "INVALID_SPLIT", status: 422 });
    const persisted = await getExpense(creator.id, trip.id, expense.id);
    expect(persisted.paidBy).toBe(creator.id);
    expect(persisted.splits.map((split) => split.userId).sort()).toEqual(
      [owner.id, creator.id].sort(),
    );
  });

  it("lets only the OWNER edit and delete an Expense whose creator left (H-D4)", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(
      creator.id,
      trip.id,
      input(payer.id, [owner.id, creator.id]),
    );
    await leaveTrip(creator.id, trip.id, confirmed);
    await expect(
      updateExpense(payer.id, trip.id, expense.id, describeOnly("Payer edit")),
    ).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
      message: "Only the Expense creator may change it.",
    });
    await expect(deleteExpense(payer.id, trip.id, expense.id)).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
      message: "Only the Expense creator may delete it.",
    });
    const edited = await updateExpense(
      owner.id,
      trip.id,
      expense.id,
      updateExpenseSchema.parse({
        description: "Owner fix",
        amount: "300",
        splitType: "CUSTOM",
        splits: [
          { userId: owner.id, amount: "200" },
          { userId: creator.id, amount: "100" },
        ],
      }),
    );
    expect(edited).toMatchObject({
      description: "Owner fix",
      amount: "300",
      createdBy: creator.id,
    });
    expect((await prisma.expense.findUniqueOrThrow({ where: { id: expense.id } })).createdBy).toBe(
      creator.id,
    );
    await expect(deleteExpense(owner.id, trip.id, expense.id)).resolves.toBeUndefined();
    expect(await prisma.expense.count({ where: { id: expense.id } })).toBe(0);
  });

  it("keeps a current member's Expense creator-only, also for the OWNER", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(creator.id, trip.id, input(payer.id, [owner.id]));
    await expect(
      updateExpense(owner.id, trip.id, expense.id, describeOnly("Owner edit")),
    ).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
      message: "Only the Expense creator may change it.",
    });
    await expect(deleteExpense(owner.id, trip.id, expense.id)).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
      message: "Only the Expense creator may delete it.",
    });
    expect((await getExpense(owner.id, trip.id, expense.id)).description).toBe("Dinner");
  });

  it("makes an Expense creator-only again when its creator rejoins (leave and removal)", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const expense = await createExpense(
      creator.id,
      trip.id,
      input(payer.id, [owner.id, creator.id]),
    );
    const invite = await issueTripInvite(owner.id, trip.id);
    await leaveTrip(creator.id, trip.id, confirmed);
    await updateExpense(owner.id, trip.id, expense.id, describeOnly("While away"));
    await acceptTripInvite(creator.id, invite.token);
    await expect(
      updateExpense(owner.id, trip.id, expense.id, describeOnly("Owner again")),
    ).rejects.toMatchObject({ code: "NOT_RESOURCE_OWNER", status: 403 });
    await expect(deleteExpense(owner.id, trip.id, expense.id)).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
    });
    await expect(
      updateExpense(creator.id, trip.id, expense.id, describeOnly("Creator back")),
    ).resolves.toMatchObject({ description: "Creator back", createdBy: creator.id });

    await removeTripMember(owner.id, trip.id, creator.id, confirmed);
    await updateExpense(owner.id, trip.id, expense.id, describeOnly("Removed meanwhile"));
    const fresh = await issueTripInvite(owner.id, trip.id, new Date(Date.now() + 2000));
    await acceptTripInvite(creator.id, fresh.token);
    await expect(deleteExpense(owner.id, trip.id, expense.id)).rejects.toMatchObject({
      code: "NOT_RESOURCE_OWNER",
      status: 403,
    });
    await expect(deleteExpense(creator.id, trip.id, expense.id)).resolves.toBeUndefined();
  });

  it("labels referenced former members '(left)' and nameless ones 'Former member' (H-D3)", async () => {
    const { trip, owner, creator, payer } = await fixture();
    const nameless = await person("Nameless");
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: nameless.id, role: "MEMBER" },
    });
    await prisma.tripMember.update({
      where: { tripId_userId: { tripId: trip.id, userId: owner.id } },
      data: { nickname: "Boss" },
    });
    await createExpense(creator.id, trip.id, input(payer.id, [nameless.id, creator.id]));
    await leaveTrip(payer.id, trip.id, confirmed);
    await removeTripMember(owner.id, trip.id, nameless.id, confirmed);
    await prisma.user.update({ where: { id: nameless.id }, data: { name: null } });
    const names = await getExpenseDisplayNames(owner.id, trip.id, [
      payer.id,
      nameless.id,
      creator.id,
    ]);
    expect(names).toEqual({
      [payer.id]: "Payer (left)",
      [nameless.id]: "Former member",
      [creator.id]: "Creator",
      [owner.id]: "Boss",
    });
  });
});
