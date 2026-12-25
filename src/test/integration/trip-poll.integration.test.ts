import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/trips/[tripId]/polls/route";
import {
  DELETE as deleteRoute,
  PATCH as patchRoute,
} from "@/app/api/v1/trips/[tripId]/polls/[pollId]/route";
import { PUT as voteRoute } from "@/app/api/v1/trips/[tripId]/polls/[pollId]/vote/route";
import { TripRole } from "@/generated/prisma/client";
import type { PollDto } from "@/modules/trips/domain/poll";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

/** Xóa dữ liệu giữa các test. */
async function clean() {
  // Itinerary items hold places with a restrictive key: remove them before the trips.
  await prisma.itinerary.deleteMany();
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

/** Chuyến đi có chủ, hai thành viên và một người ngoài. */
async function fixture() {
  const [owner, member, second, outsider] = await Promise.all([
    person("Owner"),
    person("Member"),
    person("Second"),
    person("Outsider"),
  ]);
  const trip = await prisma.trip.create({
    data: {
      name: "Phú Quốc",
      destination: "Phú Quốc",
      startDate: new Date("2027-05-01T00:00:00.000Z"),
      endDate: new Date("2027-05-03T00:00:00.000Z"),
      createdBy: owner.id,
      members: {
        create: [
          { userId: owner.id, role: TripRole.OWNER },
          { userId: member.id, role: TripRole.MEMBER },
          { userId: second.id, role: TripRole.MEMBER },
        ],
      },
    },
  });
  return { owner, member, second, outsider, trip };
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

beforeEach(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("trip polls (plan 41 L4)", () => {
  it("lets members start a poll, notifies the others and counts one vote each", async () => {
    const { owner, member, second, outsider, trip } = await fixture();
    const tripParams = { params: Promise.resolve({ tripId: trip.id }) };
    const base = `/api/v1/trips/${trip.id}/polls`;

    as(member.id);
    const created = await createRoute(
      json("POST", base, { question: "Which beach?", options: ["Sao", "Dài"] }),
      tripParams,
    );
    expect(created.status).toBe(201);
    const poll = (await created.json()) as PollDto;
    expect(poll.options.map((option) => option.label)).toEqual(["Sao", "Dài"]);

    const notified = await prisma.notification.findMany({
      where: { type: "POLL_CREATED" },
      select: { userId: true, data: true },
    });
    expect(notified.map((row) => row.userId).sort()).toEqual([owner.id, second.id].sort());
    expect(notified[0].data).toEqual({ pollId: poll.id, question: "Which beach?" });

    const pollParams = { params: Promise.resolve({ tripId: trip.id, pollId: poll.id }) };
    const [sao, dai] = poll.options;
    as(second.id);
    await voteRoute(json("PUT", `${base}/${poll.id}/vote`, { optionIds: [sao.id] }), pollParams);
    // Changing the choice replaces the vote.
    const changed = await voteRoute(
      json("PUT", `${base}/${poll.id}/vote`, { optionIds: [dai.id] }),
      pollParams,
    );
    expect(((await changed.json()) as PollDto).myOptionIds).toEqual([dai.id]);
    const twoAtOnce = await voteRoute(
      json("PUT", `${base}/${poll.id}/vote`, { optionIds: [sao.id, dai.id] }),
      pollParams,
    );
    expect(twoAtOnce.status).toBe(422);

    as(owner.id);
    const list = (await (await listRoute(json("GET", base), tripParams)).json()) as PollDto[];
    expect(list[0].options.map((option) => option.voterIds)).toEqual([[], [second.id]]);

    as(outsider.id);
    expect((await listRoute(json("GET", base), tripParams)).status).toBe(403);
    expect(
      (await voteRoute(json("PUT", `${base}/${poll.id}/vote`, { optionIds: [sao.id] }), pollParams))
        .status,
    ).toBe(403);
  });

  it("lets only the author or the owner close and delete; closed polls refuse votes", async () => {
    const { owner, member, second, trip } = await fixture();
    const tripParams = { params: Promise.resolve({ tripId: trip.id }) };
    const base = `/api/v1/trips/${trip.id}/polls`;
    as(member.id);
    const poll = (await (
      await createRoute(
        json("POST", base, { question: "Dinner?", options: ["Seafood", "BBQ"], multiple: true }),
        tripParams,
      )
    ).json()) as PollDto;
    const pollParams = { params: Promise.resolve({ tripId: trip.id, pollId: poll.id }) };

    as(second.id);
    expect(
      (await patchRoute(json("PATCH", `${base}/${poll.id}`, { closed: true }), pollParams)).status,
    ).toBe(403);
    const both = await voteRoute(
      json("PUT", `${base}/${poll.id}/vote`, {
        optionIds: poll.options.map((option) => option.id),
      }),
      pollParams,
    );
    expect(((await both.json()) as PollDto).myOptionIds).toHaveLength(2);

    as(owner.id);
    const closed = await patchRoute(
      json("PATCH", `${base}/${poll.id}`, { closed: true }),
      pollParams,
    );
    expect(((await closed.json()) as PollDto).closed).toBe(true);
    as(second.id);
    const late = await voteRoute(
      json("PUT", `${base}/${poll.id}/vote`, { optionIds: [] }),
      pollParams,
    );
    expect(late.status).toBe(409);

    // A member who leaves no longer counts.
    await prisma.tripMember.delete({
      where: { tripId_userId: { tripId: trip.id, userId: second.id } },
    });
    as(owner.id);
    const list = (await (await listRoute(json("GET", base), tripParams)).json()) as PollDto[];
    expect(list[0].options.every((option) => option.voterIds.length === 0)).toBe(true);

    as(member.id);
    expect((await deleteRoute(json("DELETE", `${base}/${poll.id}`), pollParams)).status).toBe(204);
    expect(await prisma.tripPollVote.count()).toBe(0);
  });
});
