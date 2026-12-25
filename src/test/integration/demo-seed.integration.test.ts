import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/identity/server/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/modules/collaboration/server/liveblocks", () => ({
  canonicalRoomId: (tripId: string) => `trip:${tripId}`,
  quarantineRoomId: (tripId: string) => `trip:${tripId}:quarantine`,
  getRoomOrNull: vi.fn(async () => null),
  liveblocksServer: vi.fn(() => {
    throw new Error("Unexpected provider call in demo seed integration test.");
  }),
}));

import { decodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { publicPlanListQuerySchema } from "@/modules/community/domain/validation";
import { getPublicPlan, listPublicPlans } from "@/modules/community/server";
import { getSettlement, listExpenses } from "@/modules/expenses/server";
import { getMaterializedItinerary, listPlaces } from "@/modules/planning/server";
import { getTripForUser, listTripMembers, listTripsForUser } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

import { seedDemoTrips } from "../../../scripts/seed-ui-demo.mjs";

// The reviewer demo (seed-ui-demo.mjs, remote mode) read back through the app's own services,
// so what a reviewer opens is exactly what the services return.

const client = new pg.Client({ connectionString: getAuthEnvironment().DATABASE_URL });
const TODAY = "2026-11-06";
const OWNER_EMAIL = "reviewer-owner@example.com";
const COMPANIONS = [
  { email: "demo-lan@tripshare.invalid", name: "Lan Phạm" },
  { email: "demo-huy@tripshare.invalid", name: "Huy Trần" },
];

async function clearTables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

async function owner() {
  return prisma.user.create({
    data: { name: "Reviewer", email: OWNER_EMAIL, emailVerified: new Date() },
  });
}

const seed = () =>
  seedDemoTrips(client, {
    ownerEmail: OWNER_EMAIL,
    memberList: COMPANIONS,
    createMembers: true,
    start: TODAY,
    local: false,
  });

const slugOf = (tripId: string) => tripId.replace(/^demo-[^-]+-/, "");

beforeAll(async () => {
  await client.connect();
});
beforeEach(clearTables);
afterAll(async () => {
  await clearTables();
  await client.end();
  await prisma.$disconnect();
});

describe("seed-ui-demo (remote mode)", () => {
  it("creates five trips for the owner: one now, two upcoming, two past", async () => {
    const reviewer = await owner();

    const result = await seed();

    const prefix = `demo-${reviewer.id.slice(-8)}-`;
    expect(result.built.map((trip) => trip.tripId)).toEqual(
      ["dalat-now", "phuquoc-soon", "tokyo-later", "hagiang-past", "halong-past"].map(
        (slug) => prefix + slug,
      ),
    );
    const trips = await listTripsForUser(reviewer.id);
    expect(trips).toHaveLength(5);
    expect(trips.every((trip) => trip.role === "OWNER")).toBe(true);
    const timing = Object.fromEntries(
      trips.map((trip) => [
        slugOf(trip.id),
        TODAY < trip.startDate ? "upcoming" : TODAY > trip.endDate ? "past" : "now",
      ]),
    );
    expect(timing).toEqual({
      "dalat-now": "now",
      "phuquoc-soon": "upcoming",
      "tokyo-later": "upcoming",
      "hagiang-past": "past",
      "halong-past": "past",
    });
    // Still happening a week later.
    const dalat = trips.find((trip) => slugOf(trip.id) === "dalat-now")!;
    expect(dalat.endDate >= "2026-11-13").toBe(true);
  });

  it("creates the two companions as accounts that can never sign in", async () => {
    await owner();

    const result = await seed();

    expect(result.missing.map((person) => person.email)).toEqual(COMPANIONS.map((c) => c.email));
    const companions = await prisma.user.findMany({
      where: { email: { in: COMPANIONS.map((c) => c.email) } },
      select: { name: true, passwordHash: true, status: true, accounts: true },
    });
    expect(companions).toHaveLength(2);
    for (const companion of companions) {
      expect(companion.passwordHash).toBeNull();
      expect(companion.accounts).toEqual([]);
      expect(companion.status).toBe("ACTIVE");
    }
    expect(companions.map((c) => c.name).sort()).toEqual(["Huy Trần", "Lan Phạm"]);
  });

  it("gives every trip members, places, a plan and a readable Yjs document", async () => {
    const reviewer = await owner();
    const { built } = await seed();

    for (const trip of built) {
      const dto = await getTripForUser(reviewer.id, trip.tripId);
      expect(dto.currentUserRole).toBe("OWNER");
      expect(await listTripMembers(reviewer.id, trip.tripId)).toHaveLength(3);
      expect(await listPlaces(reviewer.id, trip.tripId)).toHaveLength(trip.places.length);
      const itinerary = await getMaterializedItinerary(reviewer.id, trip.tripId);
      expect(itinerary.days).toHaveLength(trip.days.length);
      const document = await prisma.yjsDocument.findUniqueOrThrow({
        where: { tripId: trip.tripId },
      });
      const root = decodePlanDocument(new Uint8Array(document.docState)).getMap("root");
      expect((root.get("days") as { length: number }).length).toBe(trip.days.length);
    }
    const tokyo = await getTripForUser(reviewer.id, built[2]!.tripId);
    expect(tokyo).toMatchObject({ planMode: "VIEW", currency: "JPY" });
  });

  it("seeds expenses whose balances add up, a settled trip and one with a payment still open", async () => {
    const reviewer = await owner();
    const { built } = await seed();
    const [dalat, , tokyo, hagiang, halong] = built.map((trip) => trip.tripId);

    expect(await listExpenses(reviewer.id, dalat!)).toHaveLength(7);
    expect(await listExpenses(reviewer.id, tokyo!)).toHaveLength(0);
    for (const tripId of [dalat!, hagiang!, halong!]) {
      const settlement = await getSettlement(reviewer.id, tripId);
      const total = settlement.balances.reduce((sum, row) => sum + Number(row.balance), 0);
      expect(total).toBe(0);
    }
    const settled = await getSettlement(reviewer.id, hagiang!);
    expect(settled.payments.length).toBeGreaterThan(0);
    expect(settled.transfers).toEqual([]);
    const partial = await getSettlement(reviewer.id, halong!);
    expect(partial.payments).toHaveLength(1);
    expect(partial.transfers.length).toBeGreaterThan(0);
  });

  it("shares the Hà Giang trip on Explore under the owner's name", async () => {
    const reviewer = await owner();
    const { built } = await seed();

    const plan = await getPublicPlan(`${built[3]!.tripId}-public`);

    expect(plan).toMatchObject({ title: "Hà Giang loop", author: { name: "Reviewer" } });
    expect(plan.snapshot.days.length).toBe(3);
    const list = await listPublicPlans(publicPlanListQuerySchema.parse({}));
    expect(list.items.map((item) => item.id)).toContain(`${built[3]!.tripId}-public`);
    expect(reviewer.id).toBeTruthy();
  });

  it("can run again: same trips, no duplicate companions, comments not doubled", async () => {
    const reviewer = await owner();
    await seed();
    const before = await prisma.comment.count();

    const again = await seed();

    expect(again.missing).toEqual([]);
    expect(await listTripsForUser(reviewer.id)).toHaveLength(5);
    expect(
      await prisma.user.count({ where: { email: { in: COMPANIONS.map((c) => c.email) } } }),
    ).toBe(2);
    expect(await prisma.comment.count()).toBe(before);
  });

  it("leaves other people's published plans alone in remote mode", async () => {
    await owner();
    const other = await prisma.user.create({
      data: { name: "Other", email: "other@example.com", emailVerified: new Date() },
    });
    await prisma.publicPlan.create({
      data: {
        id: "someone-elses-plan",
        authorId: other.id,
        authorNameSnapshot: "Other",
        title: "No cover",
        // A PUBLISHED plan needs a source Trip (CHECK); the cover pass looks at every status.
        status: "UNPUBLISHED",
        destination: "Hội An",
        durationDays: 1,
        snapshot: { schemaVersion: 1, places: [], days: [{ dayIndex: 1, notes: null, items: [] }] },
        publishedAt: new Date(),
      },
    });

    const result = await seed();

    expect(result.coversAdded).toBe(0);
    expect(
      (await prisma.publicPlan.findUniqueOrThrow({ where: { id: "someone-elses-plan" } })).coverKey,
    ).toBeNull();
  });

  it("refuses to create a companion outside the reserved .invalid domain, and needs the owner", async () => {
    await expect(seed()).rejects.toThrow(/No ACTIVE account reviewer-owner@example.com/);
    await owner();
    await expect(
      seedDemoTrips(client, {
        ownerEmail: OWNER_EMAIL,
        memberList: [{ email: "real-person@gmail.com", name: "Real" }],
        createMembers: true,
        start: TODAY,
        local: false,
      }),
    ).rejects.toThrow(/only creates \.invalid companions/);
    expect(await prisma.trip.count()).toBe(0);
  });
});
