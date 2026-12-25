import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in account deletion integration test.");
  }),
}));

import { DELETE as deleteAccountRoute } from "@/app/api/v1/profile/route";
import { PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { createExpenseSchema } from "@/modules/expenses/domain/validation";
import { createExpense, getExpenseDisplayNames } from "@/modules/expenses/server";
import { deleteOwnAccount, getAccountDeletionPreview } from "@/modules/identity/server";
import { getRoomOrNull } from "@/modules/collaboration/server/liveblocks";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo một người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: {
      name,
      email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
      image: "https://example.com/avatar.png",
      passwordHash: "hash",
      bankBin: "970436",
      bankAccountNumber: "0011001234567",
      bankAccountName: name.toUpperCase(),
    },
  });
}

/** Tạo chuyến đi với chủ và các thành viên theo thứ tự vào nhóm. */
async function trip(name: string, owner: { id: string }, members: Array<{ id: string }> = []) {
  return prisma.trip.create({
    data: {
      name,
      destination: "Da Nang",
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      endDate: new Date("2026-12-21T00:00:00.000Z"),
      currency: "VND",
      createdBy: owner.id,
      members: {
        create: [
          { userId: owner.id, role: TripRole.OWNER, joinedAt: new Date("2026-12-01T00:00:00Z") },
          ...members.map((member, index) => ({
            userId: member.id,
            role: TripRole.MEMBER,
            joinedAt: new Date(Date.UTC(2026, 11, 2 + index)),
          })),
        ],
      },
      yjsDocument: {
        create: { docState: Buffer.from(encodePlanDocument({ schemaVersion: 1, days: [] })) },
      },
    },
  });
}

/** Tạo plan công khai của một tác giả. */
async function publicPlan(author: { id: string }, likeCount = 0) {
  const source = await trip("Source", author);
  return prisma.publicPlan.create({
    data: {
      sourceTripId: source.id,
      authorId: author.id,
      authorNameSnapshot: "Author",
      title: "A plan",
      destination: "Da Nang",
      durationDays: 1,
      status: PublicPlanStatus.PUBLISHED,
      snapshot: { schemaVersion: 1, places: [], days: [{ dayIndex: 1, notes: null, items: [] }] },
      likeCount,
      publishedAt: new Date("2026-12-01T00:00:00.000Z"),
    },
  });
}

/** Gọi DELETE /api/v1/profile với tư cách một người dùng. */
async function callDelete(userId: string, confirmEmail: string, requestOrigin = origin) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return deleteAccountRoute(
    new Request("http://localhost/api/v1/profile", {
      method: "DELETE",
      headers: { origin: requestOrigin, "content-type": "application/json" },
      body: JSON.stringify({ confirmEmail }),
    }),
  );
}

beforeEach(async () => {
  authMock.mockReset();
  await clean();
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("Account deletion", () => {
  it("previews, then deletes solo trips, hands over owned trips, leaves the rest", async () => {
    const [linh, mai, an, banned] = await Promise.all([
      person("Linh"),
      person("Mai"),
      person("An"),
      person("Banned"),
    ]);
    await prisma.user.update({ where: { id: banned.id }, data: { status: UserStatus.BANNED } });
    const solo = await trip("Solo", linh);
    const onlyBanned = await trip("Only banned", linh, [banned]);
    const shared = await trip("Shared", linh, [mai, an]);
    const joined = await trip("Joined", mai, [linh]);
    await createExpense(
      linh.id,
      shared.id,
      createExpenseSchema.parse({
        paidBy: linh.id,
        amount: "300000",
        description: "Homestay",
        splitType: "EQUAL",
        expenseDate: "2026-12-20T12:00:00.000Z",
        splits: [linh, mai, an].map((user) => ({ userId: user.id })),
      }),
    );
    await prisma.account.create({
      data: {
        userId: linh.id,
        type: "oidc",
        provider: "google",
        providerAccountId: `google-${linh.id}`,
      },
    });

    expect(await getAccountDeletionPreview(linh.id)).toEqual({
      deletedTrips: expect.arrayContaining(["Solo", "Only banned"]),
      transferredTrips: [{ name: "Shared", newOwnerName: "Mai" }],
      leftTripCount: 1,
      publishedPlanCount: 0,
    });

    const response = await callDelete(linh.id, `  ${linh.email.toUpperCase()} `);
    expect(response.status).toBe(204);

    expect(await prisma.trip.findUnique({ where: { id: solo.id } })).toBeNull();
    expect(await prisma.trip.findUnique({ where: { id: onlyBanned.id } })).toBeNull();
    expect(
      await prisma.tripMember.findMany({
        where: { tripId: shared.id },
        orderBy: { joinedAt: "asc" },
        select: { userId: true, role: true },
      }),
    ).toEqual([
      { userId: mai.id, role: TripRole.OWNER },
      { userId: an.id, role: TripRole.MEMBER },
    ]);
    expect(
      await prisma.tripMember.findMany({ where: { tripId: joined.id }, select: { userId: true } }),
    ).toEqual([{ userId: mai.id }]);
    // The shared expense stays; its payer reads as "Former member".
    expect(await prisma.expense.count({ where: { tripId: shared.id } })).toBe(1);
    expect((await getExpenseDisplayNames(mai.id, shared.id, [linh.id]))[linh.id]).toBe(
      "Former member",
    );

    const deleted = await prisma.user.findUniqueOrThrow({ where: { id: linh.id } });
    expect(deleted).toMatchObject({
      status: UserStatus.DELETED,
      name: null,
      image: null,
      passwordHash: null,
      emailVerified: null,
      bankBin: null,
      bankAccountNumber: null,
      bankAccountName: null,
    });
    expect(deleted.email).toMatch(/@deleted\.invalid$/);
    expect(await prisma.account.count({ where: { userId: linh.id } })).toBe(0);
    // The address is free again.
    await expect(
      prisma.user.create({ data: { email: linh.email, name: "Linh again" } }),
    ).resolves.toBeTruthy();
  });

  it("takes plans off Explore, erases comments and withdraws likes", async () => {
    const [linh, mai] = await Promise.all([person("Linh"), person("Mai")]);
    const own = await publicPlan(linh);
    const other = await publicPlan(mai, 3);
    await prisma.publicPlanLike.create({ data: { publicPlanId: other.id, userId: linh.id } });
    await prisma.publicPlanComment.create({
      data: { publicPlanId: other.id, authorId: linh.id, content: "Great trip, call me 0901" },
    });
    await prisma.assistantConversation.create({
      data: { userId: linh.id, title: "Private question", messages: [] },
    });
    expect((await getAccountDeletionPreview(linh.id)).publishedPlanCount).toBe(1);

    await deleteOwnAccount(linh.id, linh.email);

    expect(await prisma.assistantConversation.count({ where: { userId: linh.id } })).toBe(0);
    expect((await prisma.publicPlan.findUniqueOrThrow({ where: { id: own.id } })).status).toBe(
      PublicPlanStatus.UNPUBLISHED,
    );
    expect(await prisma.publicPlan.findUniqueOrThrow({ where: { id: other.id } })).toMatchObject({
      status: PublicPlanStatus.PUBLISHED,
      likeCount: 2,
    });
    expect(await prisma.publicPlanLike.count({ where: { userId: linh.id } })).toBe(0);
    const comment = await prisma.publicPlanComment.findFirstOrThrow({
      where: { authorId: linh.id },
    });
    expect(comment.content).toBe("[deleted]");
    expect(comment.deletedAt).toBeInstanceOf(Date);
  });

  it("erases the name from copies of the person's plans and from their own plans", async () => {
    const [linh, mai] = await Promise.all([person("Linh"), person("Mai")]);
    const own = await publicPlan(linh);
    const copy = await trip("Copy of Linh's plan", mai);
    await prisma.trip.update({
      where: { id: copy.id },
      data: {
        sourcePublicPlanId: own.id,
        sourceAuthorId: linh.id,
        sourceAuthorNameSnapshot: "Linh",
      },
    });

    await deleteOwnAccount(linh.id, linh.email);

    expect(await prisma.trip.findUniqueOrThrow({ where: { id: copy.id } })).toMatchObject({
      name: "Copy of Linh's plan",
      sourcePublicPlanId: null,
      sourceAuthorId: null,
      sourceAuthorNameSnapshot: null,
    });
    expect(
      (await prisma.publicPlan.findUniqueOrThrow({ where: { id: own.id } })).authorNameSnapshot,
    ).toBe("[deleted]");
  });

  it("withdraws the person's likes on saved places", async () => {
    const [linh, mai] = await Promise.all([person("Linh"), person("Mai")]);
    const shared = await trip("Shared", mai, [linh]);
    const place = await prisma.place.create({
      data: {
        tripId: shared.id,
        name: "Chùa Cầu",
        latitude: 15.88,
        longitude: 108.33,
        addedBy: mai.id,
      },
    });
    await prisma.placeVote.createMany({
      data: [
        { placeId: place.id, userId: linh.id },
        { placeId: place.id, userId: mai.id },
      ],
    });

    await deleteOwnAccount(linh.id, linh.email);

    expect(await prisma.placeVote.findMany({ select: { userId: true } })).toEqual([
      { userId: mai.id },
    ]);
  });

  it("tells the new owner and removes the deleted person's own notifications (K3)", async () => {
    const [linh, mai] = await Promise.all([person("Linh"), person("Mai")]);
    const shared = await trip("Shared", linh, [mai]);
    await prisma.notification.create({
      data: {
        userId: linh.id,
        type: "MEMBER_JOINED",
        tripId: shared.id,
        actorId: mai.id,
        data: {},
      },
    });

    await deleteOwnAccount(linh.id, linh.email);

    expect(
      await prisma.notification.findMany({
        select: { userId: true, type: true, tripId: true, actorId: true },
      }),
    ).toEqual([
      { userId: mai.id, type: "OWNERSHIP_TRANSFERRED", tripId: shared.id, actorId: linh.id },
    ]);
  });

  it("refuses a wrong email, a cross-site request and a second deletion", async () => {
    const [linh, mai] = await Promise.all([person("Linh"), person("Mai")]);
    await trip("Shared", linh, [mai]);
    vi.mocked(getRoomOrNull).mockClear();

    const mismatch = await callDelete(linh.id, "someone@example.com");
    expect(mismatch.status).toBe(422);
    expect((await mismatch.json()).error.code).toBe("CONFIRMATION_MISMATCH");
    // Refused before the cutover looked at any room, so co-members stay connected.
    expect(getRoomOrNull).not.toHaveBeenCalled();
    expect((await callDelete(linh.id, linh.email, "https://evil.example")).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: linh.id } })).status).toBe(
      UserStatus.ACTIVE,
    );

    expect((await callDelete(linh.id, linh.email)).status).toBe(204);
    // The old session cookie no longer works.
    const again = await callDelete(linh.id, linh.email);
    expect(again.status).toBe(403);
    expect((await again.json()).error.code).toBe("ACCOUNT_DISABLED");
  });
});
