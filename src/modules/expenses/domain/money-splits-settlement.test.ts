import { describe, expect, it } from "vitest";

import {
  currencyPrecision,
  decimalToMinorUnits,
  minorUnitsToDecimalString,
} from "@/modules/expenses/domain/money";
import {
  type AccountingExpense,
  type AccountingPayment,
  calculateSettlement,
  countBaselineObligations,
  simplifyBalances,
} from "@/modules/expenses/domain/settlement";
import { normalizeSplits } from "@/modules/expenses/domain/splits";
import {
  createExpenseSchema,
  createSettlementPaymentSchema,
} from "@/modules/expenses/domain/validation";

describe("M5 exact currency and split arithmetic", () => {
  it("uses the explicit precision map and rejects unknown currency", () => {
    expect(["VND", "JPY", "USD", "EUR"].map(currencyPrecision)).toEqual([0, 0, 2, 2]);
    expect(() => currencyPrecision("KWD")).toThrowError(
      expect.objectContaining({ code: "UNSUPPORTED_EXPENSE_CURRENCY", status: 422 }),
    );
  });

  it("round-trips exact minor units without binary floating-point arithmetic", () => {
    expect(decimalToMinorUnits("100.00", "VND")).toBe(100n);
    expect(decimalToMinorUnits("12.34", "USD")).toBe(1234n);
    expect(minorUnitsToDecimalString(1234n, "EUR")).toBe("12.34");
    expect(minorUnitsToDecimalString(-5n, "USD")).toBe("-0.05");
  });

  it("rejects excess precision, zero total, malformed and overflowing amounts", () => {
    for (const value of ["1.1", "-1", "abc", "10000000000000000"]) {
      expect(() => decimalToMinorUnits(value, "VND")).toThrow();
    }
    expect(() => decimalToMinorUnits("1.001", "USD")).toThrow();
    expect(() => decimalToMinorUnits("0", "USD")).toThrow();
    expect(decimalToMinorUnits("0", "USD", { allowZero: true })).toBe(0n);
  });

  it("classifies malformed request decimal text as schema validation", () => {
    expect(() =>
      createExpenseSchema.parse({
        paidBy: "payer",
        amount: "1e3",
        description: "Dinner",
        splitType: "CUSTOM",
        expenseDate: "2026-10-02T12:00:00.000Z",
        splits: [{ userId: "payer", amount: "1e3" }],
      }),
    ).toThrow();
  });

  it("allocates EQUAL VND remainder in client order", () => {
    expect(
      normalizeSplits("EQUAL", 100000n, "VND", [
        { userId: "z" },
        { userId: "a" },
        { userId: "b" },
      ]).map((split) => split.amountMinor),
    ).toEqual([33334n, 33333n, 33333n]);
  });

  it("supports EQUAL cents and zero-valued individual splits", () => {
    expect(
      normalizeSplits("EQUAL", 1n, "USD", [{ userId: "b" }, { userId: "a" }, { userId: "c" }]).map(
        (split) => split.amountMinor,
      ),
    ).toEqual([1n, 0n, 0n]);
  });

  it("requires exact PERCENTAGE 100 and allocates largest fractional remainder", () => {
    expect(() =>
      normalizeSplits("PERCENTAGE", 1n, "USD", [
        { userId: "a", percentage: 49.99 },
        { userId: "b", percentage: 49.99 },
      ]),
    ).toThrow();
    expect(
      normalizeSplits("PERCENTAGE", 1n, "USD", [
        { userId: "a", percentage: 33.33 },
        { userId: "b", percentage: 33.34 },
        { userId: "c", percentage: 33.33 },
      ]).map((split) => split.amountMinor),
    ).toEqual([0n, 1n, 0n]);
  });

  it("breaks equal PERCENTAGE fractional remainders by userId ASC", () => {
    expect(
      normalizeSplits("PERCENTAGE", 1n, "USD", [
        { userId: "z", percentage: 50 },
        { userId: "a", percentage: 50 },
      ]).map((split) => split.amountMinor),
    ).toEqual([0n, 1n]);
  });

  it("keeps large PERCENTAGE shares exact at the Decimal(20,4) limit", () => {
    expect(
      normalizeSplits("PERCENTAGE", 999999999999999999n, "USD", [
        { userId: "z", percentage: 50 },
        { userId: "a", percentage: 50 },
      ]).map((split) => split.amountMinor),
    ).toEqual([499999999999999999n, 500000000000000000n]);
  });

  it("validates CUSTOM exact totals, duplicate and empty participants", () => {
    expect(
      normalizeSplits("CUSTOM", 100n, "VND", [
        { userId: "a", amount: "100" },
        { userId: "b", amount: "0" },
      ]).map((split) => split.amountMinor),
    ).toEqual([100n, 0n]);
    expect(() => normalizeSplits("CUSTOM", 100n, "VND", [{ userId: "a", amount: "99" }])).toThrow();
    expect(() => normalizeSplits("EQUAL", 1n, "VND", [])).toThrow();
    expect(() => normalizeSplits("EQUAL", 1n, "VND", [{ userId: "a" }, { userId: "a" }])).toThrow();
  });
});

describe("M5 live settlement", () => {
  it("includes zero/current and historical IDs with correct signed balances", () => {
    const result = calculateSettlement(
      "VND",
      ["payer", "current"],
      [
        {
          paidBy: "payer",
          amount: "100",
          splits: [{ userId: "historical", amount: "100" }],
        },
      ],
    );
    expect(result.balances).toEqual([
      { userId: "current", balance: "0" },
      { userId: "historical", balance: "-100" },
      { userId: "payer", balance: "100" },
    ]);
    expect(result.transfers).toEqual([
      { fromUserId: "historical", toUserId: "payer", amount: "100" },
    ]);
  });

  it("does not create a self-paid obligation or transfer", () => {
    const expenses = [{ paidBy: "a", amount: "10.00", splits: [{ userId: "a", amount: "10.00" }] }];
    expect(countBaselineObligations(expenses)).toBe(0);
    expect(calculateSettlement("USD", ["a"], expenses).transfers).toEqual([]);
  });

  it("uses largest debtor/creditor and independent userId ASC ties", () => {
    const expenses = [
      { paidBy: "z", amount: "10", splits: [{ userId: "d", amount: "10" }] },
      { paidBy: "a", amount: "10", splits: [{ userId: "b", amount: "10" }] },
    ];
    expect(calculateSettlement("VND", [], expenses).transfers).toEqual([
      { fromUserId: "b", toUserId: "a", amount: "10" },
      { fromUserId: "d", toUserId: "z", amount: "10" },
    ]);
    expect(calculateSettlement("VND", [], [...expenses].reverse()).transfers).toEqual(
      calculateSettlement("VND", [], expenses).transfers,
    );
  });

  it("fails closed when persisted split amounts do not conserve the total", () => {
    expect(() =>
      calculateSettlement(
        "VND",
        [],
        [{ paidBy: "a", amount: "100", splits: [{ userId: "b", amount: "99" }] }],
      ),
    ).toThrowError(expect.objectContaining({ code: "INVALID_ACCOUNTING_STATE" }));
  });
});

// --- FEAT-01-B2: settlement payments and the stable transfer list (plan 24 §1.3, §1.6) ---

type Transfer = { fromUserId: string; toUserId: string; amount: string };
type Settlement = ReturnType<typeof calculateSettlement>;

/** Expenses whose Expense-only balances equal `balances` (given in minor units). */
function expensesFor(balances: Record<string, number>, currency = "VND"): AccountingExpense[] {
  const ids = Object.keys(balances).sort();
  const hub = ids[0];
  const text = (minor: number) => minorUnitsToDecimalString(BigInt(minor), currency);
  const expenses: AccountingExpense[] = [];
  for (const id of ids.slice(1)) {
    const value = balances[id];
    if (value > 0)
      expenses.push({
        paidBy: id,
        amount: text(value),
        splits: [{ userId: hub, amount: text(value) }],
      });
    if (value < 0)
      expenses.push({
        paidBy: hub,
        amount: text(-value),
        splits: [{ userId: id, amount: text(-value) }],
      });
  }
  return expenses;
}

let paymentSequence = 0;
/** Each call is one later commit: strictly increasing createdAt and id. */
function paymentFor(transfer: Transfer): AccountingPayment {
  paymentSequence += 1;
  return {
    ...transfer,
    id: `p${String(paymentSequence).padStart(8, "0")}`,
    createdAt: new Date(Date.UTC(2026, 9, 19) + paymentSequence).toISOString(),
  };
}

function signedMinor(value: string, currency: string): bigint {
  return value.startsWith("-")
    ? -decimalToMinorUnits(value.slice(1), currency, { allowZero: true })
    : decimalToMinorUnits(value, currency, { allowZero: true });
}

/** Applying the transfers to the returned balances must bring every balance to zero. */
function settles(result: Settlement, currency = "VND") {
  const remaining = new Map(
    result.balances.map(({ userId, balance }) => [userId, signedMinor(balance, currency)]),
  );
  for (const transfer of result.transfers) {
    const amount = decimalToMinorUnits(transfer.amount, currency);
    if (transfer.fromUserId === transfer.toUserId) return false;
    remaining.set(transfer.fromUserId, (remaining.get(transfer.fromUserId) ?? 0n) + amount);
    remaining.set(transfer.toUserId, (remaining.get(transfer.toUserId) ?? 0n) - amount);
  }
  return [...remaining.values()].every((value) => value === 0n);
}

/** Small seeded PRNG (mulberry32) so property runs are reproducible without a package. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** 3–8 people; half the sets draw from a tiny range so equal balances (ties) are frequent. */
function randomBalances(random: () => number): Record<string, number> {
  const people = 3 + Math.floor(random() * 6);
  return randomBalancesFor(
    Array.from({ length: people }, (_, index) => `user-${"abcdefgh"[index]}`),
    random,
    random() < 0.5 ? 4 : 1_000,
  );
}

function randomBalancesFor(
  members: string[],
  random: () => number,
  range: number,
): Record<string, number> {
  const values = members
    .slice(1)
    .map(() => (random() < 0.15 ? 0 : Math.floor(random() * (2 * range + 1)) - range));
  values.unshift(-values.reduce((sum, value) => sum + value, 0));
  return Object.fromEntries(members.map((id, index) => [id, values[index]]));
}

const SIX = { A: 8, B: -8, C: -9, D: -2, E: -7, F: 18 };
const SIX_MEMBERS = Object.keys(SIX);

describe("FEAT-01-B2 settlement payments and stable transfer list", () => {
  it("extracts the greedy loop unchanged into simplifyBalances", () => {
    expect(
      simplifyBalances(
        new Map([
          ["a", 10n],
          ["z", 10n],
          ["b", -10n],
          ["d", -10n],
        ]),
      ),
    ).toEqual([
      { fromUserId: "b", toUserId: "a", amount: 10n },
      { fromUserId: "d", toUserId: "z", amount: 10n },
    ]);
    expect(() => simplifyBalances(new Map([["a", 1n]]))).toThrowError(
      expect.objectContaining({ code: "INVALID_ACCOUNTING_STATE" }),
    );
  });

  it("adds payments to balances, keeps the zero sum and removes only the matching transfer", () => {
    const expenses = expensesFor({ a: 30, b: -10, c: -20 });
    const before = calculateSettlement("VND", ["a", "b", "c"], expenses);
    expect(before.transfers).toEqual([
      { fromUserId: "c", toUserId: "a", amount: "20" },
      { fromUserId: "b", toUserId: "a", amount: "10" },
    ]);
    const after = calculateSettlement("VND", ["a", "b", "c"], expenses, [
      paymentFor(before.transfers[0]),
    ]);
    expect(after.balances).toEqual([
      { userId: "a", balance: "10" },
      { userId: "b", balance: "-10" },
      { userId: "c", balance: "0" },
    ]);
    expect(after.transfers).toEqual([before.transfers[1]]);
    expect(settles(after)).toBe(true);
  });

  it("yields a reversed transfer when a payment exceeds the debt after Expenses change", () => {
    const paid = paymentFor({ fromUserId: "b", toUserId: "a", amount: "100" });
    const result = calculateSettlement("VND", ["a", "b"], expensesFor({ a: 40, b: -40 }), [paid]);
    expect(result.balances).toEqual([
      { userId: "a", balance: "-60" },
      { userId: "b", balance: "60" },
    ]);
    expect(result.transfers).toEqual([{ fromUserId: "a", toUserId: "b", amount: "60" }]);
  });

  it("recomputes correctly for an Expense added after a payment", () => {
    const base = expensesFor({ a: 50, b: -50 });
    const paid = paymentFor({ fromUserId: "b", toUserId: "a", amount: "50" });
    expect(calculateSettlement("VND", ["a", "b", "c"], base, [paid]).transfers).toEqual([]);
    const later = [
      ...base,
      {
        paidBy: "c",
        amount: "90",
        splits: [
          { userId: "a", amount: "30" },
          { userId: "b", amount: "30" },
          { userId: "c", amount: "30" },
        ],
      },
    ];
    const result = calculateSettlement("VND", ["a", "b", "c"], later, [paid]);
    expect(result.transfers).toEqual([
      { fromUserId: "a", toUserId: "c", amount: "30" },
      { fromUserId: "b", toUserId: "c", amount: "30" },
    ]);
    expect(settles(result)).toBe(true);
  });

  it("handles payments exactly in JPY and USD precision", () => {
    const yen = expensesFor({ a: 1001, b: -1001 }, "JPY");
    expect(
      calculateSettlement("JPY", ["a", "b"], yen, [
        paymentFor({ fromUserId: "b", toUserId: "a", amount: "1001" }),
      ]).transfers,
    ).toEqual([]);
    const usd = expensesFor({ a: 1234, b: -1000, c: -234 }, "USD");
    const before = calculateSettlement("USD", ["a", "b", "c"], usd);
    expect(before.transfers).toEqual([
      { fromUserId: "b", toUserId: "a", amount: "10.00" },
      { fromUserId: "c", toUserId: "a", amount: "2.34" },
    ]);
    const after = calculateSettlement("USD", ["a", "b", "c"], usd, [
      paymentFor({ fromUserId: "c", toUserId: "a", amount: "2.34" }),
    ]);
    expect(after.transfers).toEqual([before.transfers[0]]);
    expect(after.balances).toContainEqual({ userId: "c", balance: "0.00" });
    expect(settles(after, "USD")).toBe(true);
  });

  it("keeps reduction inputs independent of payments and tie behavior unchanged", () => {
    const expenses = [
      { paidBy: "z", amount: "10", splits: [{ userId: "d", amount: "10" }] },
      { paidBy: "a", amount: "10", splits: [{ userId: "b", amount: "10" }] },
    ];
    const plain = calculateSettlement("VND", [], expenses);
    expect(plain.transfers).toEqual([
      { fromUserId: "b", toUserId: "a", amount: "10" },
      { fromUserId: "d", toUserId: "z", amount: "10" },
    ]);
    const ticked = calculateSettlement("VND", [], expenses, [paymentFor(plain.transfers[1])]);
    expect(ticked.transfers).toEqual([plain.transfers[0]]);
    // R1: directCount and simplifiedCount are computed from Expenses only, never from payments.
    expect(countBaselineObligations(expenses)).toBe(2);
    expect(calculateSettlement("VND", [], expenses).transfers).toHaveLength(2);
  });

  it("regression: ticking D→F 1 removes only that line (A 8, B −8, C −9, D −2, E −7, F 18)", () => {
    const expenses = expensesFor(SIX);
    expect(calculateSettlement("VND", SIX_MEMBERS, expenses).transfers).toEqual([
      { fromUserId: "C", toUserId: "F", amount: "9" },
      { fromUserId: "B", toUserId: "F", amount: "8" },
      { fromUserId: "E", toUserId: "A", amount: "7" },
      { fromUserId: "D", toUserId: "A", amount: "1" },
      { fromUserId: "D", toUserId: "F", amount: "1" },
    ]);
    const tick = paymentFor({ fromUserId: "D", toUserId: "F", amount: "1" });
    expect(calculateSettlement("VND", SIX_MEMBERS, expenses, [tick]).transfers).toEqual([
      { fromUserId: "C", toUserId: "F", amount: "9" },
      { fromUserId: "B", toUserId: "F", amount: "8" },
      { fromUserId: "E", toUserId: "A", amount: "7" },
      { fromUserId: "D", toUserId: "A", amount: "1" },
    ]);
  });

  it("undo of a non-latest payment leaves the original list minus the other ticked line", () => {
    const expenses = expensesFor(SIX);
    const original = calculateSettlement("VND", SIX_MEMBERS, expenses).transfers;
    const a = paymentFor(original[1]);
    const b = paymentFor(original[3]);
    expect(calculateSettlement("VND", SIX_MEMBERS, expenses, [a, b]).transfers).toEqual([
      original[0],
      original[2],
      original[4],
    ]);
    // Undo `a`, the older payment: only `b` remains, order kept.
    expect(calculateSettlement("VND", SIX_MEMBERS, expenses, [b]).transfers).toEqual(
      original.filter((_, index) => index !== 3),
    );
  });

  it("replays payments by (createdAt ASC, id ASC) regardless of input order", () => {
    const expenses = expensesFor({ a: 30, b: -10, c: -20 });
    const original = calculateSettlement("VND", ["a", "b", "c"], expenses).transfers;
    const sameInstant = new Date(Date.UTC(2026, 9, 19)).toISOString();
    // A stale line paid first then the remaining line: id order decides the replay order.
    const stale = {
      fromUserId: "b",
      toUserId: "a",
      amount: "5",
      id: "p-a",
      createdAt: sameInstant,
    };
    const later = { ...original[0], id: "p-b", createdAt: sameInstant };
    expect(calculateSettlement("VND", ["a", "b", "c"], expenses, [later, stale]).transfers).toEqual(
      calculateSettlement("VND", ["a", "b", "c"], expenses, [stale, later]).transfers,
    );
  });

  // Explicit timeout: under the full parallel suite this can exceed Vitest's 5 s default; sets and seed stay as is.
  it("property: with Expenses unchanged each tick removes exactly that line (≥ 5,000 sets)", () => {
    const random = seededRandom(0xfea701);
    let ticks = 0;
    let tieSets = 0;
    const SETS = 5_000;
    for (let set = 0; set < SETS; set += 1) {
      const balances = randomBalances(random);
      const nonZero = Object.values(balances).filter((value) => value !== 0);
      if (new Set(nonZero.map(Math.abs)).size < nonZero.length) tieSets += 1;
      const members = Object.keys(balances);
      const expenses = expensesFor(balances);
      const payments: AccountingPayment[] = [];
      let current = calculateSettlement("VND", members, expenses);
      if (!settles(current)) throw new Error(`set ${set}: initial list does not settle`);
      while (current.transfers.length > 0) {
        const index = Math.floor(random() * current.transfers.length);
        payments.push(paymentFor(current.transfers[index]));
        const next = calculateSettlement("VND", members, expenses, payments);
        const expected = current.transfers.filter((_, position) => position !== index);
        if (JSON.stringify(next.transfers) !== JSON.stringify(expected) || !settles(next)) {
          throw new Error(
            `set ${set}: ${JSON.stringify({ balances, ticked: index, next: next.transfers, expected })}`,
          );
        }
        current = next;
        ticks += 1;
      }
      expect(current.balances.every(({ balance }) => balance === "0")).toBe(true);
    }
    expect(ticks).toBeGreaterThan(SETS);
    expect(tieSets).toBeGreaterThan(SETS / 10);
  }, 30_000);

  // Explicit timeout: under the full parallel suite this can exceed Vitest's 5 s default; sets and seed stay as is.
  it("property: after some ticks, changed Expenses still yield a list that settles balances", () => {
    const random = seededRandom(0xfea702);
    for (let set = 0; set < 2_000; set += 1) {
      const balances = randomBalances(random);
      const members = Object.keys(balances);
      const expenses = expensesFor(balances);
      const payments: AccountingPayment[] = [];
      let current = calculateSettlement("VND", members, expenses);
      const tickCount = Math.floor(random() * (current.transfers.length + 1));
      for (let tick = 0; tick < tickCount && current.transfers.length > 0; tick += 1) {
        payments.push(
          paymentFor(current.transfers[Math.floor(random() * current.transfers.length)]),
        );
        current = calculateSettlement("VND", members, expenses, payments);
      }
      const extra = expensesFor(randomBalancesFor(members, random, random() < 0.5 ? 4 : 1_000));
      const changed = random() < 0.5 ? extra : [...expenses, ...extra];
      const result = calculateSettlement("VND", members, changed, payments);
      if (!settles(result)) throw new Error(`set ${set}: changed list does not settle`);
      // Balances = Expense balances of `changed` plus every payment, summing to zero.
      const expected = new Map(
        calculateSettlement("VND", members, changed).balances.map(({ userId, balance }) => [
          userId,
          signedMinor(balance, "VND"),
        ]),
      );
      for (const payment of payments) {
        const amount = decimalToMinorUnits(payment.amount, "VND");
        expected.set(payment.fromUserId, (expected.get(payment.fromUserId) ?? 0n) + amount);
        expected.set(payment.toUserId, (expected.get(payment.toUserId) ?? 0n) - amount);
      }
      expect(
        new Map(
          result.balances.map(({ userId, balance }) => [userId, signedMinor(balance, "VND")]),
        ),
      ).toEqual(expected);
      expect([...expected.values()].reduce((sum, value) => sum + value, 0n)).toBe(0n);
    }
  }, 30_000);

  it("validates the payment request body", () => {
    expect(
      createSettlementPaymentSchema.parse({ fromUserId: "a", toUserId: "b", amount: "10.50" }),
    ).toEqual({ fromUserId: "a", toUserId: "b", amount: "10.50" });
    for (const body of [
      { fromUserId: "a", toUserId: "a", amount: "1" },
      { fromUserId: "a", toUserId: "b", amount: "-1" },
      { fromUserId: "a", toUserId: "b", amount: "1e3" },
      { fromUserId: "", toUserId: "b", amount: "1" },
      { fromUserId: "a", toUserId: "b", amount: "1", extra: true },
    ]) {
      expect(createSettlementPaymentSchema.safeParse(body).success).toBe(false);
    }
  });
});
