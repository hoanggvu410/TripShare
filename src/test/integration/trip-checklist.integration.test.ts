import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/trips/[tripId]/checklist/route";
import {
  DELETE as deleteRoute,
  PATCH as updateRoute,
} from "@/app/api/v1/trips/[tripId]/checklist/[itemId]/route";
import { POST as bulkRoute } from "@/app/api/v1/trips/[tripId]/checklist/bulk/route";
import { TripRole } from "@/generated/prisma/client";
import { CHECKLIST_MAX_ITEMS } from "@/modules/trips/domain/checklist";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

/** Xóa dữ liệu giữa các test. */
async function clean() {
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
async function fixture() {
  const [owner, member, outsider] = await Promise.all([
    person("Owner"),
    person("Member"),
    person("Outsider"),
  ]);
  const trip = await prisma.trip.create({
    data: {
      name: "Sa Pa",
      destination: "Sa Pa",
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      endDate: new Date("2026-12-21T00:00:00.000Z"),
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

/** Thêm một việc vào danh sách. */
async function add(userId: string, tripId: string, body: unknown) {
  as(userId);
  return createRoute(json("POST", `/api/v1/trips/${tripId}/checklist`, body), {
    params: Promise.resolve({ tripId }),
  });
}

/** Sửa một việc. */
async function patch(userId: string, tripId: string, itemId: string, body: unknown) {
  as(userId);
  return updateRoute(json("PATCH", `/api/v1/trips/${tripId}/checklist/${itemId}`, body), {
    params: Promise.resolve({ tripId, itemId }),
  });
}

/** Xoá một việc. */
async function remove(userId: string, tripId: string, itemId: string) {
  as(userId);
  return deleteRoute(json("DELETE", `/api/v1/trips/${tripId}/checklist/${itemId}`), {
    params: Promise.resolve({ tripId, itemId }),
  });
}

/** Lấy danh sách. */
async function list(userId: string, tripId: string) {
  as(userId);
  return listRoute(new Request(`${origin}/api/v1/trips/${tripId}/checklist`), {
    params: Promise.resolve({ tripId }),
  });
}

beforeEach(async () => {
  authMock.mockReset();
  await clean();
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("Trip checklist", () => {
  it("lets members add, assign, tick and list items, oldest first", async () => {
    const { owner, member, trip } = await fixture();
    const first = await add(owner.id, trip.id, { text: "  Áo mưa  ", assigneeId: member.id });
    expect(first.status).toBe(201);
    const raincoat = await first.json();
    expect(raincoat).toMatchObject({
      text: "Áo mưa",
      assigneeId: member.id,
      done: false,
      createdBy: owner.id,
    });
    expect(Object.keys(raincoat).sort()).toEqual(
      ["assigneeId", "createdAt", "createdBy", "done", "id", "text"].sort(),
    );
    const second = await (await add(member.id, trip.id, { text: "Sạc dự phòng" })).json();

    const ticked = await patch(member.id, trip.id, raincoat.id, { done: true });
    expect(await ticked.json()).toMatchObject({ done: true });
    const reassigned = await patch(member.id, trip.id, second.id, { assigneeId: owner.id });
    expect(await reassigned.json()).toMatchObject({ assigneeId: owner.id });

    const listed = await list(member.id, trip.id);
    expect(listed.headers.get("cache-control")).toBe("private, no-store");
    expect((await listed.json()).map((item: { text: string }) => item.text)).toEqual([
      "Áo mưa",
      "Sạc dự phòng",
    ]);
  });

  it("keeps text edits and deletion to the author or the owner", async () => {
    const { owner, member, trip } = await fixture();
    const item = await (await add(owner.id, trip.id, { text: "Thuốc say xe" })).json();

    const edit = await patch(member.id, trip.id, item.id, { text: "Thuốc" });
    expect(edit.status).toBe(403);
    expect((await edit.json()).error.code).toBe("NOT_RESOURCE_OWNER");
    expect((await remove(member.id, trip.id, item.id)).status).toBe(403);

    const own = await (await add(member.id, trip.id, { text: "Bánh mì" })).json();
    expect((await patch(member.id, trip.id, own.id, { text: "Bánh mì pate" })).status).toBe(200);
    // The owner may tidy anything.
    expect((await remove(owner.id, trip.id, own.id)).status).toBe(204);
    expect((await remove(owner.id, trip.id, own.id)).status).toBe(404);
  });

  it("refuses outsiders, non-member assignees and items of another trip", async () => {
    const { owner, outsider, trip } = await fixture();
    expect((await list(outsider.id, trip.id)).status).toBe(403);
    expect((await add(outsider.id, trip.id, { text: "x" })).status).toBe(403);

    const bad = await add(owner.id, trip.id, { text: "x", assigneeId: outsider.id });
    expect(bad.status).toBe(422);
    expect((await bad.json()).error.code).toBe("INVALID_ASSIGNEE");
    expect((await add(owner.id, trip.id, { text: "   " })).status).toBe(400);

    const other = await fixture();
    const foreign = await (await add(other.owner.id, other.trip.id, { text: "y" })).json();
    expect((await patch(owner.id, trip.id, foreign.id, { done: true })).status).toBe(404);
  });

  it("shows an item as unassigned once its assignee leaves, and caps the list", async () => {
    const { owner, member, trip } = await fixture();
    await add(owner.id, trip.id, { text: "Lều", assigneeId: member.id });
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: member.id } },
    });
    expect((await (await list(owner.id, trip.id)).json())[0].assigneeId).toBeNull();

    await prisma.tripChecklistItem.createMany({
      data: Array.from({ length: CHECKLIST_MAX_ITEMS - 1 }, (_, index) => ({
        tripId: trip.id,
        text: `Item ${index}`,
        createdBy: owner.id,
      })),
    });
    const full = await add(owner.id, trip.id, { text: "One more" });
    expect(full.status).toBe(422);
    expect((await full.json()).error.code).toBe("CHECKLIST_FULL");
  });

  it("adds a template list once, skipping items already there (plan 41 L9)", async () => {
    const { owner, member, outsider, trip } = await fixture();
    await add(owner.id, trip.id, { text: "Áo mưa" });
    /** Gọi route thêm nhiều việc. */
    const bulk = (userId: string, texts: string[]) => {
      as(userId);
      return bulkRoute(json("POST", `/api/v1/trips/${trip.id}/checklist/bulk`, { texts }), {
        params: Promise.resolve({ tripId: trip.id }),
      });
    };
    const first = await bulk(member.id, ["Áo ấm", "áo mưa", "Đèn pin", "Áo ấm"]);
    expect(first.status).toBe(201);
    expect(((await first.json()) as Array<{ text: string }>).map((row) => row.text)).toEqual([
      "Áo ấm",
      "Đèn pin",
    ]);
    const again = await bulk(member.id, ["Áo ấm", "Đèn pin"]);
    expect(await again.json()).toEqual([]);
    const listed = (await (await list(owner.id, trip.id)).json()) as Array<{ text: string }>;
    expect(listed.map((row) => row.text)).toEqual(["Áo mưa", "Áo ấm", "Đèn pin"]);
    expect((await bulk(outsider.id, ["x"])).status).toBe(403);
  });
});
