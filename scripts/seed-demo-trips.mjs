import { readFileSync } from "node:fs";

import dotenv from "dotenv";
import pg from "pg";
import * as Y from "yjs";

const localEnvironment = dotenv.parse(readFileSync(new URL("../.env.local", import.meta.url)));
const connectionString = process.env.DATABASE_URL ?? localEnvironment.DATABASE_URL;
const dryRun = process.argv.includes("--dry-run");
const tripIds = [
  "ui-r6-demo-trip-upcoming",
  "ui-r6-demo-trip-ongoing",
  "ui-r6-demo-trip-completed",
];
const onlyArgument = process.argv.find((argument) => argument.startsWith("--only="));
const targetTripIds = onlyArgument ? onlyArgument.slice("--only=".length).split(",") : tripIds;
if (targetTripIds.some((id) => !tripIds.includes(id))) {
  throw new Error(`--only accepts: ${tripIds.join(", ")}`);
}
const legacySeedNames = new Map([
  [tripIds[1], new Set(["Da Nang Coastal Week"])],
  [tripIds[2], new Set(["Singapore City Highlights"])],
]);

/** Chặn script nếu database không phải database phát triển. */
function requireDevelopmentDatabase(value) {
  let url;

  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }

  const database = decodeURIComponent(url.pathname.slice(1));
  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

  if (
    url.protocol !== "postgresql:" ||
    !localHosts.has(url.hostname) ||
    database !== "tripshare_dev"
  ) {
    throw new Error("Refusing to seed: target must be local PostgreSQL database tripshare_dev.");
  }

  return { database, host: url.hostname, port: url.port || "5432" };
}

const target = requireDevelopmentDatabase(connectionString);

const trips = [
  {
    id: tripIds[0],
    name: "Autumn Escape in Kyoto",
    description:
      "A relaxed five-day autumn journey through Kyoto's temples, markets, gardens, and lantern-lit historic streets.",
    destination: "Kyoto, Japan",
    startDate: "2026-11-12",
    endDate: "2026-11-16",
    currency: "JPY",
    places: [
      [
        "Fushimi Inari Taisha",
        "68 Fukakusa Yabunouchicho, Fushimi Ward",
        34.96714,
        135.77267,
        "Temple",
      ],
      ["Kiyomizu-dera", "1-294 Kiyomizu, Higashiyama Ward", 34.99486, 135.78505, "Temple"],
      ["Nishiki Market", "Nakagyo Ward, Kyoto", 35.00501, 135.76491, "Food"],
      [
        "Arashiyama Bamboo Grove",
        "Sagaogurayama Tabuchiyamacho, Ukyo Ward",
        35.01702,
        135.6713,
        "Nature",
      ],
      ["Kinkaku-ji", "1 Kinkakujicho, Kita Ward", 35.03937, 135.72924, "Temple"],
      ["Gion District", "Gionmachi, Higashiyama Ward", 35.00368, 135.77857, "Neighborhood"],
    ],
    days: [
      [
        "Arrival, check-in, and a gentle evening walk through Gion.",
        [[5, "17:30", "Walk Hanamikoji Street and settle in with dinner nearby."]],
      ],
      [
        "Begin early before the shrine paths become busy, then explore eastern Kyoto.",
        [
          [0, "07:30", "Hike through the torii gates to the first viewpoint."],
          [1, "14:00", "Visit the main hall and walk the preserved lanes below."],
        ],
      ],
      [
        "A food-focused morning followed by Kyoto's iconic golden pavilion.",
        [
          [2, "10:00", "Taste seasonal snacks and shop for local tea."],
          [4, "15:00", "Allow time for the garden loop and reflections across the pond."],
        ],
      ],
      [
        "Spend the day in western Kyoto among bamboo, gardens, and riverside paths.",
        [[3, "08:00", "Arrive early, then continue toward the river and temple gardens."]],
      ],
      [
        "Slow final breakfast and one last neighborhood stroll before departure.",
        [[5, "09:00", "Pick up souvenirs and enjoy a quiet café morning."]],
      ],
    ],
    expenses: [
      ["Machiya guesthouse", "Accommodation", "72000.0000", "2026-11-12T08:00:00+09:00"],
      ["Airport train tickets", "Transport", "4400.0000", "2026-11-12T15:00:00+09:00"],
      ["Nishiki tasting lunch", "Food", "6800.0000", "2026-11-14T12:30:00+09:00"],
      ["Temple admission passes", "Activities", "3200.0000", "2026-11-13T09:00:00+09:00"],
      ["Arashiyama bicycle rental", "Transport", "4000.0000", "2026-11-15T09:00:00+09:00"],
    ],
  },
  {
    id: tripIds[1],
    name: "Đà Nẵng Coastal Week",
    description:
      "A six-day coastal break balancing beach mornings, local food, heritage walks, and a scenic mountain day.",
    destination: "Đà Nẵng & Hội An, Việt Nam",
    startDate: "2026-10-15",
    endDate: "2026-10-20",
    currency: "VND",
    places: [
      ["Biển Mỹ Khê", "Đường Võ Nguyên Giáp, Đà Nẵng", 16.05441, 108.24673, "Beach"],
      ["Ngũ Hành Sơn", "81 Huyền Trân Công Chúa, Đà Nẵng", 16.00359, 108.26307, "Nature"],
      ["Phố cổ Hội An", "Phường Minh An, Hội An", 15.88006, 108.33805, "Historic"],
      ["Bán đảo Sơn Trà", "Phường Thọ Quang, Đà Nẵng", 16.11527, 108.27772, "Nature"],
      ["Chợ Hàn", "119 Trần Phú, Hải Châu, Đà Nẵng", 16.06831, 108.22413, "Market"],
      ["Cầu Rồng", "Nguyễn Văn Linh, Đà Nẵng", 16.06111, 108.22749, "Landmark"],
    ],
    days: [
      [
        "Arrive, check in near the coast, and watch the city light up after sunset.",
        [
          [0, "16:30", "Unwind with a beach walk after check-in."],
          [5, "20:30", "See the riverside lights and evening cityscape."],
        ],
      ],
      [
        "Explore caves and pagodas before spending an easy afternoon by the sea.",
        [
          [1, "08:00", "Wear comfortable shoes for the stone steps."],
          [0, "15:30", "Free afternoon for swimming and cafés."],
        ],
      ],
      [
        "A full heritage day in Hội An, staying through the lantern-lit evening.",
        [[2, "10:00", "Walk the old town, visit assembly halls, and stay for sunset."]],
      ],
      [
        "Follow the coast north for viewpoints and forest scenery.",
        [[3, "08:30", "Stop at chùa Linh Ứng and the coastal viewpoints."]],
      ],
      [
        "Shop for local specialties and keep the afternoon flexible.",
        [
          [4, "09:30", "Browse coffee, dried fruit, and regional gifts."],
          [5, "18:00", "Return to the river for dinner and an evening walk."],
        ],
      ],
      [
        "Breakfast by the beach, pack, and transfer to the airport.",
        [[0, "07:00", "Final swim or sunrise walk before departure."]],
      ],
    ],
    expenses: [
      ["Beach hotel", "Accommodation", "6450000.0000", "2026-10-15T14:00:00+07:00"],
      ["Airport transfer", "Transport", "280000.0000", "2026-10-15T15:30:00+07:00"],
      ["Hội An day tour", "Activities", "1650000.0000", "2026-10-17T09:00:00+07:00"],
      ["Hải sản dinner at Mỹ Khê", "Food", "1280000.0000", "2026-10-16T19:00:00+07:00"],
      ["Sơn Trà scooter rental", "Transport", "360000.0000", "2026-10-18T08:00:00+07:00"],
      ["Cà phê muối and local gifts", "Shopping", "740000.0000", "2026-10-19T11:00:00+07:00"],
    ],
  },
  {
    id: tripIds[2],
    name: "Paris Art & Cafés",
    description:
      "A rich four-day Paris escape combining landmark walks, world-class art, neighborhood cafés, gardens, and an evening on the Seine.",
    destination: "Paris, France",
    startDate: "2026-08-10",
    endDate: "2026-08-13",
    currency: "EUR",
    places: [
      ["Louvre Museum", "Rue de Rivoli, 75001 Paris", 48.86061, 2.33764, "Museum"],
      ["Montmartre", "Place du Tertre, 75018 Paris", 48.8865, 2.3408, "Neighborhood"],
      ["Jardin du Luxembourg", "75006 Paris", 48.84622, 2.33716, "Garden"],
      ["Le Marais", "Rue des Rosiers, 75004 Paris", 48.85754, 2.36083, "Neighborhood"],
      ["Eiffel Tower", "5 Avenue Anatole France, 75007 Paris", 48.85837, 2.29448, "Landmark"],
      [
        "Musée d'Orsay",
        "Esplanade Valéry Giscard d'Estaing, 75007 Paris",
        48.85996,
        2.32656,
        "Museum",
      ],
    ],
    days: [
      [
        "Arrive, settle in, and take an easy sunset walk around the Eiffel Tower.",
        [[4, "18:00", "Walk from Trocadéro to the Champ de Mars as the city lights come on."]],
      ],
      [
        "Begin with the Louvre, then cross the Seine for impressionist masterpieces.",
        [
          [0, "09:00", "Use the reserved entrance and focus on two or three galleries."],
          [5, "15:00", "Visit the upper-floor galleries and terrace views."],
        ],
      ],
      [
        "Explore historic streets, independent shops, and classic Parisian cafés.",
        [
          [3, "09:30", "Start before the boutiques get busy and stop for a market lunch."],
          [2, "15:30", "Pause by the fountain and enjoy a slow garden walk."],
        ],
      ],
      [
        "Spend the final morning in Montmartre before departure.",
        [[1, "08:30", "Climb toward Sacré-Cœur early, then have breakfast near Abbesses."]],
      ],
    ],
    expenses: [
      ["Left Bank hotel", "Accommodation", "920.0000", "2026-08-10T15:00:00+02:00"],
      ["Airport train and metro passes", "Transport", "86.0000", "2026-08-10T16:30:00+02:00"],
      ["Louvre timed tickets", "Activities", "44.0000", "2026-08-11T09:00:00+02:00"],
      ["Seine dinner cruise", "Food", "210.0000", "2026-08-11T19:30:00+02:00"],
      ["Musée d'Orsay admission", "Activities", "32.0000", "2026-08-11T15:00:00+02:00"],
      ["Montmartre café breakfast", "Food", "38.0000", "2026-08-13T09:30:00+02:00"],
    ],
  },
];

/** Tạo id cố định cho dữ liệu demo để chạy lại không bị trùng. */
function deterministicId(kind, tripIndex, itemIndex, nestedIndex) {
  return ["ui-r6", kind, tripIndex + 1, itemIndex + 1, nestedIndex == null ? null : nestedIndex + 1]
    .filter(Boolean)
    .join("-");
}

/** Cộng thêm số ngày vào một ngày dạng YYYY-MM-DD. */
function addCalendarDays(calendarDate, offset) {
  const [year, month, day] = calendarDate.split("-").map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + offset));
  return result.toISOString().slice(0, 10);
}

/** Mã hóa lịch trình demo thành tài liệu Yjs. */
function encodeTripPlan(trip, tripIndex, placeIds) {
  const document = new Y.Doc();
  const root = document.getMap("root");
  const days = new Y.Array();
  root.set("schemaVersion", 1);
  root.set("days", days);

  days.push(
    trip.days.map(([notes, items], dayIndex) => {
      const day = new Y.Map();
      const planItems = new Y.Array();
      day.set("id", deterministicId("day", tripIndex, dayIndex));
      day.set("dayIndex", dayIndex + 1);
      day.set("date", addCalendarDays(trip.startDate, dayIndex));
      day.set("notes", notes);
      day.set("items", planItems);
      planItems.push(
        items.map(([placeIndex, startTime, itemNotes], itemIndex) => {
          const item = new Y.Map();
          item.set("id", deterministicId("item", tripIndex, dayIndex, itemIndex));
          item.set("placeId", placeIds[placeIndex]);
          item.set("order", itemIndex);
          item.set("startTime", startTime);
          item.set("notes", itemNotes);
          return item;
        }),
      );
      return day;
    }),
  );

  return Buffer.from(Y.encodeStateAsUpdate(document));
}

/** Chọn các người dùng thật đang hoạt động để làm thành viên demo. */
async function selectDemoUsers(client) {
  const result = await client.query(`
    SELECT id, name, email
    FROM "User"
    WHERE status = 'ACTIVE'
      AND "emailVerified" IS NOT NULL
      AND "passwordHash" IS NOT NULL
    ORDER BY
      CASE WHEN lower(COALESCE(name, '')) LIKE '%demo%' OR lower(email) LIKE '%demo%' THEN 0 ELSE 1 END,
      "createdAt",
      id
    LIMIT 3
  `);

  if (result.rows.length === 0) {
    throw new Error(
      "No ACTIVE verified password-based demo user exists; refusing to invent an account.",
    );
  }

  return result.rows;
}

/** Kiểm tra id demo không đè lên chuyến đi của người khác. */
async function verifyCollisions(client, ownerId) {
  const result = await client.query(
    `SELECT id, name, description, "createdBy" FROM "Trip" WHERE id = ANY($1::text[]) ORDER BY id`,
    [targetTripIds],
  );

  for (const row of result.rows) {
    const expectedTrip = trips.find((trip) => trip.id === row.id);
    const recognizedName =
      row.name === expectedTrip?.name || legacySeedNames.get(row.id)?.has(row.name) === true;
    if (row.createdBy !== ownerId || !recognizedName) {
      throw new Error(`Trip ID collision is not recognizably seed-owned: ${row.id}`);
    }
  }

  return result.rows.length;
}

/** Chèn một chuyến đi demo cùng dữ liệu liên quan vào database. */
async function insertTrip(client, trip, tripIndex, users) {
  await client.query(
    `INSERT INTO "Trip" (id, name, description, destination, "startDate", "endDate", currency, "planMode", "createdBy", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, 'EDIT', $8, now(), now())`,
    [
      trip.id,
      trip.name,
      trip.description,
      trip.destination,
      trip.startDate,
      trip.endDate,
      trip.currency,
      users[0].id,
    ],
  );

  for (const [memberIndex, user] of users.entries()) {
    await client.query(
      `INSERT INTO "TripMember" (id, "tripId", "userId", role, nickname, "joinedAt")
       VALUES ($1, $2, $3, $4::"TripRole", $5, now())`,
      [
        deterministicId("member", tripIndex, memberIndex),
        trip.id,
        user.id,
        memberIndex === 0 ? "OWNER" : "MEMBER",
        user.name,
      ],
    );
  }

  const placeIds = [];
  for (const [placeIndex, place] of trip.places.entries()) {
    const placeId = deterministicId("place", tripIndex, placeIndex);
    placeIds.push(placeId);
    await client.query(
      `INSERT INTO "Place" (id, "tripId", name, address, latitude, longitude, category, "addedBy", "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
      [placeId, trip.id, ...place, users[0].id],
    );
  }

  for (const [dayIndex, [notes, items]] of trip.days.entries()) {
    const itineraryId = deterministicId("day", tripIndex, dayIndex);
    const dayNumber = dayIndex + 1;
    await client.query(
      `INSERT INTO "Itinerary" (id, "tripId", date, "dayIndex", notes)
       VALUES ($1, $2, ($3::date + $4::integer), $5, $6)`,
      [itineraryId, trip.id, trip.startDate, dayIndex, dayNumber, notes],
    );

    for (const [itemIndex, [placeIndex, startTime, itemNotes]] of items.entries()) {
      await client.query(
        `INSERT INTO "ItineraryItem" (id, "itineraryId", "placeId", "order", "startTime", notes)
         VALUES ($1, $2, $3, $4, $5::time, $6)`,
        [
          deterministicId("item", tripIndex, dayIndex, itemIndex),
          itineraryId,
          placeIds[placeIndex],
          itemIndex,
          startTime,
          itemNotes,
        ],
      );
    }
  }

  await client.query(
    `INSERT INTO "YjsDocument" (id, "tripId", "docState", "updatedAt")
     VALUES ($1, $2, $3, now())`,
    [deterministicId("document", tripIndex, 0), trip.id, encodeTripPlan(trip, tripIndex, placeIds)],
  );

  for (const [
    expenseIndex,
    [description, category, amount, expenseDate],
  ] of trip.expenses.entries()) {
    const expenseId = deterministicId("expense", tripIndex, expenseIndex);
    const totalMinor = BigInt(amount.replace(".0000", ""));
    const memberCount = BigInt(users.length);
    const baseAmount = totalMinor / memberCount;
    let allocated = 0n;

    await client.query(
      `INSERT INTO "Expense" (id, "tripId", "paidBy", "createdBy", amount, description, category, "splitType", "expenseDate", "createdAt")
       VALUES ($1, $2, $3, $3, $4::numeric, $5, $6, 'EQUAL', $7::timestamptz, now())`,
      [expenseId, trip.id, users[0].id, amount, description, category, expenseDate],
    );

    for (const [memberIndex, user] of users.entries()) {
      const splitMinor = memberIndex === users.length - 1 ? totalMinor - allocated : baseAmount;
      allocated += splitMinor;
      await client.query(
        `INSERT INTO "ExpenseSplit" (id, "expenseId", "userId", amount, percentage)
         VALUES ($1, $2, $3, $4::numeric, NULL)`,
        [
          deterministicId("split", tripIndex, expenseIndex, memberIndex),
          expenseId,
          user.id,
          `${splitMinor}.0000`,
        ],
      );
    }
  }
}

/** In thống kê dữ liệu demo đã tạo. */
async function summarize(client) {
  const result = await client.query(
    `SELECT
       t.id,
       t.name,
       count(DISTINCT m.id)::integer AS members,
       count(DISTINCT p.id)::integer AS places,
       count(DISTINCT i.id)::integer AS days,
       count(DISTINCT ii.id)::integer AS items,
       count(DISTINCT e.id)::integer AS expenses,
       count(DISTINCT es.id)::integer AS splits,
       COALESCE(bool_and(split_totals.split_sum = e.amount), true) AS "splitsExact"
     FROM "Trip" t
     LEFT JOIN "TripMember" m ON m."tripId" = t.id
     LEFT JOIN "Place" p ON p."tripId" = t.id
     LEFT JOIN "Itinerary" i ON i."tripId" = t.id
     LEFT JOIN "ItineraryItem" ii ON ii."itineraryId" = i.id
     LEFT JOIN "Expense" e ON e."tripId" = t.id
     LEFT JOIN "ExpenseSplit" es ON es."expenseId" = e.id
     LEFT JOIN LATERAL (
       SELECT COALESCE(sum(s.amount), 0) AS split_sum
       FROM "ExpenseSplit" s
       WHERE s."expenseId" = e.id
     ) split_totals ON true
     WHERE t.id = ANY($1::text[])
     GROUP BY t.id, t.name
     ORDER BY t.id`,
    [tripIds],
  );
  return result.rows;
}

const client = new pg.Client({ connectionString });

try {
  await client.connect();
  const users = await selectDemoUsers(client);
  const collisionCount = await verifyCollisions(client, users[0].id);

  console.log(`Target guard passed: PostgreSQL ${target.host}:${target.port}/${target.database}`);
  console.log(`Demo owner: ${users[0].email}`);
  console.log(`Eligible members: ${users.length}`);

  if (dryRun) {
    console.log(
      `Dry run passed: ${collisionCount} recognizably seed-owned collision(s); no writes performed.`,
    );
  } else {
    await client.query("BEGIN");
    await client.query(
      `DELETE FROM "ItineraryItem"
       WHERE "itineraryId" IN (SELECT id FROM "Itinerary" WHERE "tripId" = ANY($1::text[]))`,
      [targetTripIds],
    );
    await client.query(`DELETE FROM "Trip" WHERE id = ANY($1::text[])`, [targetTripIds]);

    for (const [tripIndex, trip] of trips.entries()) {
      // Keep the original index so deterministic child IDs stay stable with --only.
      if (!targetTripIds.includes(trip.id)) continue;
      await insertTrip(client, trip, tripIndex, users);
    }

    await client.query("COMMIT");
    console.log("Seed completed.");
  }

  console.table(await summarize(client));
} catch (error) {
  try {
    await client.query("ROLLBACK");
  } catch {
    // The transaction may not have started.
  }
  console.error(error instanceof Error ? error.message : "Unknown seed failure.");
  process.exitCode = 1;
} finally {
  await client.end();
}
