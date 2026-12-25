import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as rateRoute } from "@/app/api/v1/trips/[tripId]/exchange-rate/route";
import { PATCH as patchRoute } from "@/app/api/v1/trips/[tripId]/expenses/[expenseId]/route";
import { GET as listRoute, POST as postRoute } from "@/app/api/v1/trips/[tripId]/expenses/route";
import { PATCH as patchTripRoute } from "@/app/api/v1/trips/[tripId]/route";
import { TripRole } from "@/generated/prisma/client";
import type { ExpenseDto } from "@/modules/expenses/domain/dto";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;
const realFetch = globalThis.fetch;

/** Xóa dữ liệu giữa các test. */
async function clean() {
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

/** Chuyến đi tính bằng VND có chủ, một thành viên và một người ngoài. */
async function fixture() {
  const [owner, member, outsider] = await Promise.all([
    person("Owner"),
    person("Member"),
    person("Outsider"),
  ]);
  const trip = await prisma.trip.create({
    data: {
      name: "Tokyo",
      destination: "Tokyo",
      currency: "VND",
      startDate: new Date("2027-04-01T00:00:00.000Z"),
      endDate: new Date("2027-04-05T00:00:00.000Z"),
      createdBy: owner.id,
      members: {
        create: [
          { userId: owner.id, role: TripRole.OWNER },
          { userId: member.id, role: TripRole.MEMBER },
        ],
      },
    },
  });
  return { owner, member, outsider, trip };
}

/** Gọi một route với tư cách người dùng. */
function as(userId: string) {
  authMock.mockResolvedValue({ user: { id: userId } });
}

/** Tạo yêu cầu JSON cùng nguồn. */
function json(method: string, url: string, body?: unknown) {
  return new Request(`${origin}${url}`, {
    method,
    headers: { origin, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Nội dung khoản chi chia đều cho hai người. */
function expenseBody(ownerId: string, memberId: string, amount: string, original: unknown) {
  return {
    paidBy: ownerId,
    amount,
    description: "Ramen",
    splitType: "EQUAL",
    expenseDate: "2027-04-02T03:00:00.000Z",
    splits: [{ userId: ownerId }, { userId: memberId }],
    original,
  };
}

beforeEach(clean);
afterEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("expenses paid in another currency (plan 41 L17)", () => {
  it("stores the original amount, currency and rate beside the converted amount", async () => {
    const { owner, member, trip } = await fixture();
    as(owner.id);
    const base = `/api/v1/trips/${trip.id}/expenses`;
    const params = { params: Promise.resolve({ tripId: trip.id }) };
    const original = { amount: "12.50", currency: "USD", rate: "26082.43318" };

    const created = await postRoute(
      json("POST", base, expenseBody(owner.id, member.id, "326030", original)),
      params,
    );
    expect(created.status).toBe(201);
    const expense = (await created.json()) as ExpenseDto;
    expect(expense.amount).toBe("326030");
    expect(expense.original).toEqual(original);
    expect(expense.splits.map((split) => split.amount).sort()).toEqual(["163015", "163015"]);

    const listed = (await (await listRoute(json("GET", base), params)).json()) as ExpenseDto[];
    expect(listed[0].original).toEqual(original);

    const row = await prisma.expense.findUniqueOrThrow({ where: { id: expense.id } });
    expect(row.originalCurrency).toBe("USD");
    expect(row.exchangeRate?.toString()).toBe("26082.43318");

    // A plain expense has original null.
    const plain = await postRoute(
      json("POST", base, expenseBody(owner.id, member.id, "100000", undefined)),
      params,
    );
    expect(((await plain.json()) as ExpenseDto).original).toBeNull();
  });

  it("refuses a converted amount that does not match, or the trip's own currency", async () => {
    const { owner, member, trip } = await fixture();
    as(owner.id);
    const base = `/api/v1/trips/${trip.id}/expenses`;
    const params = { params: Promise.resolve({ tripId: trip.id }) };

    const mismatch = await postRoute(
      json(
        "POST",
        base,
        expenseBody(owner.id, member.id, "300000", {
          amount: "12.50",
          currency: "USD",
          rate: "25000",
        }),
      ),
      params,
    );
    expect(mismatch.status).toBe(422);
    expect((await mismatch.json()).error.code).toBe("CONVERSION_MISMATCH");

    const same = await postRoute(
      json(
        "POST",
        base,
        expenseBody(owner.id, member.id, "100", { amount: "100", currency: "VND", rate: "1" }),
      ),
      params,
    );
    expect(same.status).toBe(422);
    expect((await same.json()).error.code).toBe("INVALID_ORIGINAL_CURRENCY");

    const tooPrecise = await postRoute(
      json(
        "POST",
        base,
        expenseBody(owner.id, member.id, "1203", {
          amount: "12.033",
          currency: "USD",
          rate: "100",
        }),
      ),
      params,
    );
    expect(tooPrecise.status).toBe(422);
    expect(await prisma.expense.count()).toBe(0);
  });

  it("changes or clears the original on edit", async () => {
    const { owner, member, trip } = await fixture();
    as(owner.id);
    const base = `/api/v1/trips/${trip.id}/expenses`;
    const params = { params: Promise.resolve({ tripId: trip.id }) };
    const created = (await (
      await postRoute(
        json(
          "POST",
          base,
          expenseBody(owner.id, member.id, "300000", {
            amount: "12",
            currency: "USD",
            rate: "25000",
          }),
        ),
        params,
      )
    ).json()) as ExpenseDto;
    const itemParams = { params: Promise.resolve({ tripId: trip.id, expenseId: created.id }) };
    const splits = [{ userId: owner.id }, { userId: member.id }];

    const changed = await patchRoute(
      json("PATCH", `${base}/${created.id}`, {
        amount: "34000",
        splits,
        original: { amount: "1000", currency: "JPY", rate: "34" },
      }),
      itemParams,
    );
    expect(changed.status).toBe(200);
    expect(((await changed.json()) as ExpenseDto).original).toEqual({
      amount: "1000",
      currency: "JPY",
      rate: "34",
    });

    // Only the description changes: the original stays.
    const renamed = await patchRoute(
      json("PATCH", `${base}/${created.id}`, { description: "Sushi" }),
      itemParams,
    );
    expect(((await renamed.json()) as ExpenseDto).original?.currency).toBe("JPY");

    // A new amount typed in the trip currency drops the original.
    const typed = await patchRoute(
      json("PATCH", `${base}/${created.id}`, { amount: "50000", splits, original: null }),
      itemParams,
    );
    expect(((await typed.json()) as ExpenseDto).original).toBeNull();
    const row = await prisma.expense.findUniqueOrThrow({ where: { id: created.id } });
    expect([row.originalAmount, row.originalCurrency, row.exchangeRate]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("keeps the trip currency locked once a converted expense exists", async () => {
    const { owner, member, trip } = await fixture();
    as(owner.id);
    await postRoute(
      json(
        "POST",
        `/api/v1/trips/${trip.id}/expenses`,
        expenseBody(owner.id, member.id, "25000", { amount: "1", currency: "USD", rate: "25000" }),
      ),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    const response = await patchTripRoute(
      json("PATCH", `/api/v1/trips/${trip.id}`, { currency: "USD" }),
      { params: Promise.resolve({ tripId: trip.id }) },
    );
    expect(response.status).toBe(409);
  });

  it("gives members today's rate into the trip currency", async () => {
    const { owner, outsider, trip } = await fixture();
    const upstream = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({
        result: "success",
        time_last_update_unix: 1_798_243_351,
        rates: { VND: 26082.433176, USD: 1 },
      }),
    );
    globalThis.fetch = upstream as unknown as typeof fetch;
    const params = { params: Promise.resolve({ tripId: trip.id }) };
    const url = (from: string) => `/api/v1/trips/${trip.id}/exchange-rate?from=${from}`;

    as(owner.id);
    const ok = await rateRoute(json("GET", url("usd")), params);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      from: "USD",
      to: "VND",
      rate: "26082.43318",
      updatedAt: new Date(1_798_243_351_000).toISOString(),
    });
    expect(String(upstream.mock.calls[0]?.[0])).toBe("https://open.er-api.com/v6/latest/USD");

    expect((await rateRoute(json("GET", url("VND")), params)).status).toBe(400);
    expect((await rateRoute(json("GET", url("NOPE")), params)).status).toBe(400);

    globalThis.fetch = vi.fn(async () =>
      Response.json({ result: "error", "error-type": "unsupported-code" }),
    ) as unknown as typeof fetch;
    const down = await rateRoute(json("GET", url("EUR")), params);
    expect(down.status).toBe(503);
    expect((await down.json()).error.code).toBe("EXCHANGE_RATE_UNAVAILABLE");

    as(outsider.id);
    expect((await rateRoute(json("GET", url("USD")), params)).status).toBe(403);
  });
});
