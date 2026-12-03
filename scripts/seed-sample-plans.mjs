// Seeds the ten public sample plans shown on Explore at launch (M9-B7).
//
//   node scripts/seed-sample-plans.mjs --dry-run
//   node scripts/seed-sample-plans.mjs --confirm=<database name>
//   node scripts/seed-sample-plans.mjs --spend-only --confirm=<database name>
//
// DATABASE_URL comes from the environment (falls back to .env.local). Writes require
// --confirm with the exact database name from DATABASE_URL. Re-running updates the same
// rows in place: publications keep their ids, so trips cloned from a sample stay linked.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import dotenv from "dotenv";
import pg from "pg";
import * as Y from "yjs";

import { SAMPLE_PLANS } from "./sample-plans-data.mjs";

export const SAMPLE_AUTHOR = {
  id: "sample-author-tripshare",
  name: "TripShare",
  // .invalid is reserved (RFC 2606): this address can never receive mail or sign in.
  email: "samples@tripshare.invalid",
};

// Made-up estimates in VND per person per day (international flights excluded), shown only so the
// cost feature can be seen on sample plans. The plan page says they are estimates.
export const SAMPLE_SPEND_VND = {
  "ha-noi": 900_000,
  "da-nang-hoi-an": 1_400_000,
  "da-lat": 700_000,
  "phu-quoc": 2_800_000,
  "nha-trang": 1_500_000,
  "sa-pa": 750_000,
  "tokyo-phu-si": 3_500_000,
  paris: 4_500_000,
  sydney: 4_000_000,
  "bac-kinh": 2_000_000,
};

// Mirrors SPEND_TIER_THRESHOLDS_VND in src/modules/community/domain/spend.ts.
/** Tính chi phí ước tính và mức chi (thấp, vừa, cao) cho plan mẫu. */
export function sampleSpend(slug, days) {
  const perDay = SAMPLE_SPEND_VND[slug];
  if (!perDay) throw new Error(`${slug}: no sample spend.`);
  const tier = perDay < 800_000 ? "LOW" : perDay > 2_500_000 ? "HIGH" : "MEDIUM";
  return { perDay, total: perDay * days, tier };
}

// Sample trips have one member, so the group total is one person's cost.
/** Ghi chi phí ước tính vào một plan mẫu đã đăng. */
async function writeSampleSpend(client, slug, built) {
  const spend = sampleSpend(slug, built.days.length);
  const result = await client.query(
    `UPDATE "PublicPlan" SET "groupSize" = 1, "showSpend" = true, "spendCurrency" = 'VND',
       "spendTotalMinor" = $3, "spendPerPersonDayMinor" = $4, "spendTier" = $5
     WHERE id = $1 AND "authorId" = $2`,
    [built.publicPlanId, SAMPLE_AUTHOR.id, spend.total, spend.perDay, spend.tier],
  );
  return result.rowCount;
}

/** Sets only the cost columns of sample publications that already exist; touches nothing else. */
/** Chỉ cập nhật cột chi phí cho tất cả plan mẫu. */
export async function seedSampleSpend(client) {
  let updated = 0;
  await client.query("BEGIN");
  try {
    for (const sample of SAMPLE_PLANS) {
      updated += await writeSampleSpend(client, sample.slug, buildSamplePlan(sample));
    }
    await client.query("COMMIT");
    return { updated };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

const TRIP_START_DATE = "2027-01-04";
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Tạo id chuyến đi mẫu từ slug. */
export function sampleTripId(slug) {
  return `sample-${slug}`;
}

/** Tạo id plan công khai mẫu từ slug. */
export function samplePublicPlanId(slug) {
  return `sample-${slug}-public`;
}

/** Cộng thêm số ngày vào một ngày dạng YYYY-MM-DD. */
function addCalendarDays(calendarDate, offset) {
  const [year, month, day] = calendarDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

/** Builds the rows, Yjs plan and public snapshot for one sample, matching the app's encoders. */
/** Dựng dữ liệu chuyến đi, lịch trình và bản công khai cho một plan mẫu. */
export function buildSamplePlan(sample) {
  const tripId = sampleTripId(sample.slug);
  const placeIdByKey = new Map(
    Object.keys(sample.places).map((key) => [key, `${tripId}-place-${key}`]),
  );
  const places = Object.entries(sample.places).map(([key, place]) => ({
    id: placeIdByKey.get(key),
    ...place,
  }));

  const days = sample.days.map((day, dayPosition) => ({
    id: `${tripId}-day-${dayPosition + 1}`,
    dayIndex: dayPosition + 1,
    date: addCalendarDays(TRIP_START_DATE, dayPosition),
    notes: day.notes,
    items: day.items.map(([placeKey, startTime, notes], itemPosition) => {
      const placeId = placeIdByKey.get(placeKey);
      if (!placeId) throw new Error(`${sample.slug}: unknown place "${placeKey}".`);
      if (!TIME_PATTERN.test(startTime)) throw new Error(`${sample.slug}: bad time ${startTime}.`);
      return {
        id: `${tripId}-item-${dayPosition + 1}-${itemPosition + 1}`,
        placeId,
        order: itemPosition,
        startTime,
        notes,
      };
    }),
  }));

  // Same order as projectPublicPlanSnapshot: keys follow the first reference in the plan.
  const referenced = [];
  for (const day of days) {
    for (const item of day.items) {
      if (!referenced.includes(item.placeId)) referenced.push(item.placeId);
    }
  }
  if (referenced.length !== places.length) {
    throw new Error(`${sample.slug}: every place must appear in the itinerary.`);
  }
  const keyByPlaceId = new Map(referenced.map((id, index) => [id, `place_${index + 1}`]));
  const placeById = new Map(places.map((place) => [place.id, place]));
  const notes = sample.notes.trim();

  const snapshot = {
    schemaVersion: 1,
    ...(notes ? { notes } : {}),
    places: referenced.map((id) => {
      const place = placeById.get(id);
      return {
        key: keyByPlaceId.get(id),
        name: place.name,
        address: place.address,
        latitude: place.latitude,
        longitude: place.longitude,
        category: place.category,
      };
    }),
    days: days.map((day) => ({
      dayIndex: day.dayIndex,
      notes: day.notes,
      items: day.items.map((item) => ({
        placeKey: keyByPlaceId.get(item.placeId),
        order: item.order,
        startTime: item.startTime,
        notes: item.notes,
      })),
    })),
  };

  return {
    tripId,
    publicPlanId: samplePublicPlanId(sample.slug),
    startDate: TRIP_START_DATE,
    endDate: addCalendarDays(TRIP_START_DATE, days.length - 1),
    places,
    days,
    planNotes: notes,
    docState: encodePlan(notes, days),
    snapshot,
  };
}

// Mirrors snapshotToDocument in src/modules/collaboration/domain/yjs-document.ts.
/** Mã hóa ghi chú và các ngày thành tài liệu Yjs. */
function encodePlan(notes, days) {
  const document = new Y.Doc();
  const root = document.getMap("root");
  const dayArray = new Y.Array();
  root.set("schemaVersion", 1);
  if (notes) root.set("notes", notes);
  root.set("days", dayArray);
  dayArray.push(
    days.map((day) => {
      const dayMap = new Y.Map();
      dayMap.set("id", day.id);
      dayMap.set("dayIndex", day.dayIndex);
      dayMap.set("date", day.date);
      if (day.notes != null) dayMap.set("notes", day.notes);
      const items = new Y.Array();
      dayMap.set("items", items);
      items.push(
        day.items.map((item) => {
          const itemMap = new Y.Map();
          itemMap.set("id", item.id);
          itemMap.set("placeId", item.placeId);
          itemMap.set("order", item.order);
          if (item.startTime != null) itemMap.set("startTime", item.startTime);
          if (item.notes != null) itemMap.set("notes", item.notes);
          return itemMap;
        }),
      );
      return dayMap;
    }),
  );
  return Buffer.from(Y.encodeStateAsUpdate(document));
}

/** Dừng lại nếu id mẫu đang thuộc dữ liệu của người khác. */
async function assertNoForeignRows(client, built) {
  const author = await client.query(`SELECT email FROM "User" WHERE id = $1`, [SAMPLE_AUTHOR.id]);
  if (author.rows.length > 0 && author.rows[0].email !== SAMPLE_AUTHOR.email) {
    throw new Error(`User id ${SAMPLE_AUTHOR.id} exists and is not the sample author.`);
  }
  const emailOwner = await client.query(`SELECT id FROM "User" WHERE email = $1`, [
    SAMPLE_AUTHOR.email,
  ]);
  if (emailOwner.rows.length > 0 && emailOwner.rows[0].id !== SAMPLE_AUTHOR.id) {
    throw new Error(`${SAMPLE_AUTHOR.email} belongs to another user.`);
  }

  const trips = await client.query(
    `SELECT id, "createdBy" FROM "Trip" WHERE id = ANY($1::text[])`,
    [built.map((plan) => plan.tripId)],
  );
  for (const row of trips.rows) {
    if (row.createdBy !== SAMPLE_AUTHOR.id) throw new Error(`Trip ${row.id} is not a sample trip.`);
  }

  const publications = await client.query(
    `SELECT id, "authorId", "sourceTripId" FROM "PublicPlan"
     WHERE id = ANY($1::text[]) OR "sourceTripId" = ANY($2::text[])`,
    [built.map((plan) => plan.publicPlanId), built.map((plan) => plan.tripId)],
  );
  for (const row of publications.rows) {
    const plan = built.find((candidate) => candidate.publicPlanId === row.id);
    if (row.authorId !== SAMPLE_AUTHOR.id || !plan || row.sourceTripId !== plan.tripId) {
      throw new Error(`PublicPlan ${row.id} is not a sample publication.`);
    }
  }

  return { trips: trips.rows.length, publications: publications.rows.length };
}

/** Ghi một plan mẫu vào database. */
async function writeSample(client, sample, built, publishedAt) {
  const { tripId } = built;

  await client.query(
    `INSERT INTO "Trip" (id, name, description, destination, "startDate", "endDate", "planMode", "createdBy", "coverKey", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5::date, $6::date, 'EDIT', $7, $8, now(), now())
     ON CONFLICT (id) DO UPDATE SET
       name = EXCLUDED.name, description = EXCLUDED.description, destination = EXCLUDED.destination,
       "startDate" = EXCLUDED."startDate", "endDate" = EXCLUDED."endDate",
       "coverKey" = EXCLUDED."coverKey", "updatedAt" = now()`,
    [
      tripId,
      sample.title,
      sample.description,
      sample.destination,
      built.startDate,
      built.endDate,
      SAMPLE_AUTHOR.id,
      sample.coverKey,
    ],
  );
  await client.query(
    `INSERT INTO "TripMember" (id, "tripId", "userId", role, nickname)
     VALUES ($1, $2, $3, 'OWNER', $4)
     ON CONFLICT (id) DO NOTHING`,
    [`${tripId}-owner`, tripId, SAMPLE_AUTHOR.id, SAMPLE_AUTHOR.name],
  );

  // Replace the private plan rows; nobody but the sample author can reach this trip.
  await client.query(`DELETE FROM "Itinerary" WHERE "tripId" = $1`, [tripId]);
  await client.query(`DELETE FROM "Place" WHERE "tripId" = $1`, [tripId]);
  for (const place of built.places) {
    await client.query(
      `INSERT INTO "Place" (id, "tripId", name, address, latitude, longitude, category, "addedBy")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        place.id,
        tripId,
        place.name,
        place.address,
        place.latitude,
        place.longitude,
        place.category,
        SAMPLE_AUTHOR.id,
      ],
    );
  }
  for (const day of built.days) {
    await client.query(
      `INSERT INTO "Itinerary" (id, "tripId", date, "dayIndex", notes) VALUES ($1, $2, $3::date, $4, $5)`,
      [day.id, tripId, day.date, day.dayIndex, day.notes],
    );
    for (const item of day.items) {
      await client.query(
        `INSERT INTO "ItineraryItem" (id, "itineraryId", "placeId", "order", "startTime", notes)
         VALUES ($1, $2, $3, $4, $5::time, $6)`,
        [item.id, day.id, item.placeId, item.order, item.startTime, item.notes],
      );
    }
  }
  await client.query(
    `INSERT INTO "YjsDocument" (id, "tripId", "docState", "updatedAt")
     VALUES ($1, $2, $3, now())
     ON CONFLICT ("tripId") DO UPDATE SET "docState" = EXCLUDED."docState", "updatedAt" = now()`,
    [`${tripId}-document`, tripId, built.docState],
  );

  // publishedAt is set once, so re-running never reorders Explore.
  await client.query(
    `INSERT INTO "PublicPlan" (id, "sourceTripId", "authorId", "authorNameSnapshot", title, description, destination, "durationDays", status, snapshot, "coverKey", "publishedAt", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PUBLISHED', $9::jsonb, $10, $11, now(), now())
     ON CONFLICT (id) DO UPDATE SET
       "authorNameSnapshot" = EXCLUDED."authorNameSnapshot", title = EXCLUDED.title,
       description = EXCLUDED.description, destination = EXCLUDED.destination,
       "durationDays" = EXCLUDED."durationDays", status = 'PUBLISHED', snapshot = EXCLUDED.snapshot,
       "coverKey" = EXCLUDED."coverKey", "updatedAt" = now()`,
    [
      built.publicPlanId,
      tripId,
      SAMPLE_AUTHOR.id,
      SAMPLE_AUTHOR.name,
      sample.title,
      sample.description,
      sample.destination,
      built.days.length,
      JSON.stringify(built.snapshot),
      sample.coverKey,
      publishedAt,
    ],
  );
  await writeSampleSpend(client, sample.slug, built);
}

/** Writes all samples in one transaction. `client` is a connected pg client. */
/** Ghi toàn bộ plan mẫu trong một transaction. */
export async function seedSamplePlans(client, { now = new Date() } = {}) {
  const built = SAMPLE_PLANS.map(buildSamplePlan);
  await client.query("BEGIN");
  try {
    const existing = await assertNoForeignRows(client, built);
    await client.query(
      `INSERT INTO "User" (id, name, email, status, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, 'ACTIVE', now(), now())
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, "updatedAt" = now()`,
      [SAMPLE_AUTHOR.id, SAMPLE_AUTHOR.name, SAMPLE_AUTHOR.email],
    );
    for (const [index, sample] of SAMPLE_PLANS.entries()) {
      // The first sample is the newest, so Explore lists them in data order.
      const publishedAt = new Date(now.getTime() - index * 60_000);
      await writeSample(client, sample, built[index], publishedAt);
    }
    await client.query("COMMIT");
    return { plans: built.length, updatedTrips: existing.trips };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

/** Lấy chuỗi kết nối database từ biến môi trường hoặc file cấu hình cục bộ. */
function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const localFile = new URL("../.env.local", import.meta.url);
  if (existsSync(localFile)) return dotenv.parse(readFileSync(localFile)).DATABASE_URL;
  return undefined;
}

/** Chạy script tạo plan mẫu. */
async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const confirm = process.argv.find((argument) => argument.startsWith("--confirm="));
  const value = databaseUrl();
  if (!value) throw new Error("DATABASE_URL is not set.");

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("DATABASE_URL must be a PostgreSQL URL.");
  }
  const database = decodeURIComponent(url.pathname.slice(1));
  // Never print credentials: host and database name only.
  console.log(`Target: ${url.hostname}/${database}`);

  const built = SAMPLE_PLANS.map(buildSamplePlan);
  for (const plan of built) {
    console.log(`  ${plan.publicPlanId}: ${plan.days.length} days, ${plan.places.length} places`);
  }
  if (dryRun) {
    console.log("Dry run: data is valid; no connection opened, nothing written.");
    return;
  }
  if (!confirm || confirm.slice("--confirm=".length) !== database) {
    throw new Error(`Refusing to write: pass --confirm=${database} to seed this database.`);
  }

  const client = new pg.Client({ connectionString: value });
  await client.connect();
  try {
    if (process.argv.includes("--spend-only")) {
      const { updated } = await seedSampleSpend(client);
      console.log(`Set the estimated cost on ${updated} sample plans.`);
      return;
    }
    const result = await seedSamplePlans(client);
    console.log(`Seeded ${result.plans} sample plans (${result.updatedTrips} already existed).`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Unknown seed failure.");
    process.exitCode = 1;
  });
}
