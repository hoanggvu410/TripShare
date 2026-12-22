import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/auth", () => ({ auth: authMock }));

import {
  DELETE as unsaveRoute,
  GET as stateRoute,
  PUT as saveRoute,
} from "@/app/api/v1/public-plans/[publicPlanId]/save/route";
import { PublicPlanStatus, TripRole } from "@/generated/prisma/client";
import { listMorePlansByAuthor, listSavedPublicPlans } from "@/modules/community/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.rateLimitBucket.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Một plan công khai của tác giả, với trạng thái cho trước. */
async function publicPlan(authorId: string, title: string, status: PublicPlanStatus) {
  const trip = await prisma.trip.create({
    data: {
      name: title,
      destination: "Hội An",
      startDate: new Date("2026-05-01T00:00:00.000Z"),
      endDate: new Date("2026-05-01T00:00:00.000Z"),
      createdBy: authorId,
      members: { create: { userId: authorId, role: TripRole.OWNER } },
    },
  });
  return prisma.publicPlan.create({
    data: {
      sourceTripId: trip.id,
      authorId,
      authorNameSnapshot: "Lan",
      title,
      destination: "Hội An",
      durationDays: 1,
      status,
      snapshot: { schemaVersion: 1, places: [], days: [{ dayIndex: 1, notes: null, items: [] }] },
      publishedAt: new Date("2026-10-09T00:00:00.000Z"),
    },
  });
}

/** Gọi route lưu với tư cách một người. */
function call(
  handler: typeof saveRoute | typeof stateRoute,
  method: string,
  userId: string,
  publicPlanId: string,
) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return handler(
    new Request(`${origin}/api/v1/public-plans/${publicPlanId}/save`, {
      method,
      headers: { origin },
    }),
    { params: Promise.resolve({ publicPlanId }) },
  );
}

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("saved public plans (plan 41 L12)", () => {
  it("saves privately, lists newest first and drops plans that were hidden", async () => {
    const [author, reader, other] = await Promise.all([
      person("Author"),
      person("Reader"),
      person("Other"),
    ]);
    const first = await publicPlan(author.id, "Phố cổ", PublicPlanStatus.PUBLISHED);
    const second = await publicPlan(author.id, "Rừng dừa", PublicPlanStatus.PUBLISHED);
    const hidden = await publicPlan(author.id, "Ẩn", PublicPlanStatus.UNPUBLISHED);

    expect(await (await call(stateRoute, "GET", reader.id, first.id)).json()).toEqual({
      saved: false,
    });
    expect(await (await call(saveRoute, "PUT", reader.id, first.id)).json()).toEqual({
      saved: true,
    });
    // Saving twice is harmless.
    expect((await call(saveRoute, "PUT", reader.id, first.id)).status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await call(saveRoute, "PUT", reader.id, second.id);
    expect((await call(saveRoute, "PUT", reader.id, hidden.id)).status).toBe(404);

    expect((await listSavedPublicPlans(reader.id)).map((plan) => plan.title)).toEqual([
      "Rừng dừa",
      "Phố cổ",
    ]);
    expect(await listSavedPublicPlans(other.id)).toEqual([]);

    await prisma.publicPlan.update({
      where: { id: second.id },
      data: { status: PublicPlanStatus.UNPUBLISHED },
    });
    expect((await listSavedPublicPlans(reader.id)).map((plan) => plan.title)).toEqual(["Phố cổ"]);

    expect(await (await call(unsaveRoute, "DELETE", reader.id, first.id)).json()).toEqual({
      saved: false,
    });
    expect(await (await call(stateRoute, "GET", reader.id, first.id)).json()).toEqual({
      saved: false,
    });
  });
});

describe("more from the author (plan 41 L11)", () => {
  it("lists the other published plans of the same author only", async () => {
    const [author, other] = await Promise.all([person("Author"), person("Other")]);
    const current = await publicPlan(author.id, "Phố cổ", PublicPlanStatus.PUBLISHED);
    await publicPlan(author.id, "Rừng dừa", PublicPlanStatus.PUBLISHED);
    await publicPlan(author.id, "Ẩn", PublicPlanStatus.UNPUBLISHED);
    await publicPlan(other.id, "Của người khác", PublicPlanStatus.PUBLISHED);

    const more = await listMorePlansByAuthor(current.id);
    expect(more.map((plan) => plan.title)).toEqual(["Rừng dừa"]);
    expect(Object.keys(more[0]).sort()).toEqual(["destination", "durationDays", "id", "title"]);
    expect(await listMorePlansByAuthor("missing")).toEqual([]);
  });
});
