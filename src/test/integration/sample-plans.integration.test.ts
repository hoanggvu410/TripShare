import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { decodePlanSnapshot } from "@/modules/collaboration/domain/yjs-document";
import { projectPublicPlanSnapshot } from "@/modules/community/domain/projector";
import {
  publicPlanListQuerySchema,
  publicPlanSnapshotV1Schema,
} from "@/modules/community/domain/validation";
import { getPublicPlan, listPublicPlans } from "@/modules/community/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";
import { isCoverKey } from "@/shared/covers/catalog";

import { spendTierFor } from "@/modules/community/domain/spend";
import { SAMPLE_PLANS } from "../../../scripts/sample-plans-data.mjs";
import {
  SAMPLE_AUTHOR,
  samplePublicPlanId,
  sampleTripId,
  seedSamplePlans,
  seedSampleSpend,
  sampleSpend,
} from "../../../scripts/seed-sample-plans.mjs";

const client = new pg.Client({ connectionString: getAuthEnvironment().DATABASE_URL });

async function clearTables() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

beforeAll(async () => {
  await client.connect();
});

beforeEach(clearTables);

afterAll(async () => {
  await clearTables();
  await client.end();
  await prisma.$disconnect();
});

describe("sample plan seed (M9-B7)", () => {
  it("publishes every sample with a snapshot the app itself would project", async () => {
    await seedSamplePlans(client);

    expect(SAMPLE_PLANS).toHaveLength(10);
    for (const sample of SAMPLE_PLANS) {
      const tripId = sampleTripId(sample.slug);
      const publication = await prisma.publicPlan.findUniqueOrThrow({
        where: { id: samplePublicPlanId(sample.slug) },
      });
      const document = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId } });
      const places = await prisma.place.findMany({ where: { tripId } });
      const plan = decodePlanSnapshot(new Uint8Array(document.docState));

      expect(publicPlanSnapshotV1Schema.parse(publication.snapshot)).toEqual(publication.snapshot);
      expect(projectPublicPlanSnapshot(tripId, plan, places)).toEqual(publication.snapshot);
      expect(publication).toMatchObject({
        sourceTripId: tripId,
        authorId: SAMPLE_AUTHOR.id,
        authorNameSnapshot: "TripShare",
        status: "PUBLISHED",
        durationDays: sample.days.length,
        coverKey: sample.coverKey,
      });
      if (sample.coverKey !== null) expect(isCoverKey(sample.coverKey)).toBe(true);
      expect(await prisma.itinerary.count({ where: { tripId } })).toBe(sample.days.length);
      expect(await prisma.tripMember.findMany({ where: { tripId } })).toEqual([
        expect.objectContaining({ userId: SAMPLE_AUTHOR.id, role: "OWNER" }),
      ]);
    }

    const author = await prisma.user.findUniqueOrThrow({ where: { id: SAMPLE_AUTHOR.id } });
    expect(author).toMatchObject({ passwordHash: null, emailVerified: null, status: "ACTIVE" });
    expect(await prisma.account.count({ where: { userId: author.id } })).toBe(0);

    const list = await listPublicPlans(publicPlanListQuerySchema.parse({}));
    expect(list.items.map((item) => item.title).slice(0, 10)).toEqual(
      SAMPLE_PLANS.map((sample) => sample.title),
    );
    const detail = await getPublicPlan(samplePublicPlanId(SAMPLE_PLANS[0].slug));
    expect(detail.title).toBe(SAMPLE_PLANS[0].title);
  });

  it("gives every sample an estimated cost whose tier matches the app's thresholds", async () => {
    await seedSamplePlans(client);
    await prisma.publicPlan.updateMany({ data: { showSpend: false, spendTier: null } });

    expect(await seedSampleSpend(client)).toEqual({ updated: 10 });

    for (const row of await prisma.publicPlan.findMany()) {
      const slug = row.id.replace(/^sample-/, "").replace(/-public$/, "");
      const { perDay, tier } = sampleSpend(slug, row.durationDays);
      expect(row).toMatchObject({ groupSize: 1, showSpend: true, spendCurrency: "VND" });
      expect(Number(row.spendPerPersonDayMinor)).toBe(perDay);
      expect(row.spendTier).toBe(tier);
      expect(spendTierFor("VND", BigInt(perDay))).toBe(tier);
    }
  });

  it("updates in place on a rerun and keeps clones linked", async () => {
    await seedSamplePlans(client, { now: new Date("2026-10-23T00:00:00.000Z") });
    const publicationId = samplePublicPlanId(SAMPLE_PLANS[0].slug);
    const before = await prisma.publicPlan.findUniqueOrThrow({ where: { id: publicationId } });

    const reader = await prisma.user.create({
      data: { name: "Reader", email: `reader-${crypto.randomUUID()}@example.com` },
    });
    const clone = await prisma.trip.create({
      data: {
        name: "My copy",
        destination: "Hà Nội",
        startDate: new Date("2027-02-01T00:00:00.000Z"),
        endDate: new Date("2027-02-03T00:00:00.000Z"),
        createdBy: reader.id,
        sourcePublicPlanId: publicationId,
        sourceAuthorId: SAMPLE_AUTHOR.id,
        sourceAuthorNameSnapshot: "TripShare",
      },
    });

    const result = await seedSamplePlans(client, { now: new Date("2026-12-01T00:00:00.000Z") });

    expect(result).toEqual({ plans: 10, updatedTrips: 10 });
    expect(await prisma.publicPlan.count()).toBe(10);
    expect(await prisma.place.count()).toBe(
      SAMPLE_PLANS.reduce((total, sample) => total + Object.keys(sample.places).length, 0),
    );
    const after = await prisma.publicPlan.findUniqueOrThrow({ where: { id: publicationId } });
    expect(after.publishedAt).toEqual(before.publishedAt);
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: clone.id } })).sourcePublicPlanId,
    ).toBe(publicationId);
  });

  it("refuses to touch a row it does not own and writes nothing", async () => {
    const stranger = await prisma.user.create({
      data: { name: "Stranger", email: `stranger-${crypto.randomUUID()}@example.com` },
    });
    await prisma.trip.create({
      data: {
        id: sampleTripId(SAMPLE_PLANS[3].slug),
        name: "Not a sample",
        destination: "Phú Quốc",
        startDate: new Date("2027-01-04T00:00:00.000Z"),
        endDate: new Date("2027-01-05T00:00:00.000Z"),
        createdBy: stranger.id,
      },
    });

    await expect(seedSamplePlans(client)).rejects.toThrow(/is not a sample trip/);
    expect(await prisma.user.count({ where: { id: SAMPLE_AUTHOR.id } })).toBe(0);
    expect(await prisma.publicPlan.count()).toBe(0);
  });
});
