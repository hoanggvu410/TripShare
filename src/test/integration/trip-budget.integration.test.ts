import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as getRoute, PUT as putRoute } from "@/app/api/v1/trips/[tripId]/budget/route";
import { PATCH as patchTripRoute } from "@/app/api/v1/trips/[tripId]/route";
import { TripRole } from "@/generated/prisma/client";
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

/** Chuyến đi có chủ, một thành viên và một người ngoài. */
async function fixture(currency = "VND") {
  const [owner, member, outsider] = await Promise.all([
    person("Owner"),
    person("Member"),
    person("Outsider"),
  ]);
  const trip = await prisma.trip.create({
    data: {
      name: "Đà Lạt",
      destination: "Đà Lạt",
      currency,
      startDate: new Date("2027-05-01T00:00:00.000Z"),
      endDate: new Date("2027-05-03T00:00:00.000Z"),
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

/** Tham số route của chuyến đi. */
const params = (tripId: string) => ({ params: Promise.resolve({ tripId }) });

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("trip budget (plan 41 L1)", () => {
  it("lets the owner set and clear it, members read it, others are refused", async () => {
    const { owner, member, outsider, trip } = await fixture();
    const url = `/api/v1/trips/${trip.id}/budget`;

    as(member.id);
    expect(await (await getRoute(json("GET", url), params(trip.id))).json()).toEqual({
      amount: null,
    });
    expect((await putRoute(json("PUT", url, { amount: "100" }), params(trip.id))).status).toBe(403);

    as(owner.id);
    const saved = await putRoute(json("PUT", url, { amount: "5000000" }), params(trip.id));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ amount: "5000000" });

    as(member.id);
    expect(await (await getRoute(json("GET", url), params(trip.id))).json()).toEqual({
      amount: "5000000",
    });

    as(outsider.id);
    expect((await getRoute(json("GET", url), params(trip.id))).status).toBe(403);

    as(owner.id);
    const cleared = await putRoute(json("PUT", url, { amount: null }), params(trip.id));
    expect(await cleared.json()).toEqual({ amount: null });
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).budgetAmount,
    ).toBeNull();
  });

  it("refuses zero and amounts finer than the currency allows", async () => {
    const { owner, trip } = await fixture("VND");
    const url = `/api/v1/trips/${trip.id}/budget`;
    as(owner.id);
    expect((await putRoute(json("PUT", url, { amount: "0" }), params(trip.id))).status).toBe(422);
    expect((await putRoute(json("PUT", url, { amount: "10.5" }), params(trip.id))).status).toBe(
      422,
    );
  });

  it("keeps cents in USD and clears the budget when the currency changes", async () => {
    const { owner, trip } = await fixture("USD");
    const url = `/api/v1/trips/${trip.id}/budget`;
    as(owner.id);
    const saved = await putRoute(json("PUT", url, { amount: "1250.5" }), params(trip.id));
    expect(await saved.json()).toEqual({ amount: "1250.50" });

    const patched = await patchTripRoute(
      json("PATCH", `/api/v1/trips/${trip.id}`, { currency: "EUR" }),
      params(trip.id),
    );
    expect(patched.status).toBe(200);
    expect(await (await getRoute(json("GET", url), params(trip.id))).json()).toEqual({
      amount: null,
    });
  });
});
