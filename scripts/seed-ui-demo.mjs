// Fills the local dev database with trips that show every screen of the app (UI-02 review):
// a trip happening now, upcoming trips (one view-only), a settled past trip that is shared on
// Explore, and an unsettled past trip. Dates are relative to today, so "Happening now" stays
// current. Also gives every published plan without a cover a catalog cover.
//
//   node scripts/seed-ui-demo.mjs --dry-run
//   node scripts/seed-ui-demo.mjs --confirm=tripshare_dev [--owner=email] [--members=a,b]
//
// Only writes to a local PostgreSQL database named tripshare_dev. The owner and members must be
// existing ACTIVE accounts; nothing here creates a login. Re-running replaces the ui-demo trips.

import { existsSync, readFileSync } from "node:fs";

import dotenv from "dotenv";
import pg from "pg";
import * as Y from "yjs";

import { buildSamplePlan } from "./seed-sample-plans.mjs";

const DEFAULT_OWNER = "ui-review@example.com";
const DEFAULT_MEMBERS = ["ui-review-lan@example.com", "ui-review-huy@example.com"];
const ID_PREFIX = "ui-demo-";

function argument(name) {
  const found = process.argv.find((value) => value.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : undefined;
}

/** Today's calendar date in Vietnam, where the demo group lives. */
function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

function addDays(calendarDate, offset) {
  const [year, month, day] = calendarDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
}

// Shares and amounts are in major units; VND and JPY have no minor unit, so all demo trips use them.
// split: "EQUAL" | { PERCENTAGE: [owner, m1, m2] } | { CUSTOM: [owner, m1, m2] }; people are
// indexes into [owner, ...members].
const TRIPS = [
  {
    slug: "dalat-now",
    title: "Đà Lạt chill weekend",
    description: "Cool air, pine hills, coffee with a view and a hotpot night for the three of us.",
    destination: "Đà Lạt",
    coverKey: "sunset-valley",
    currency: "VND",
    startOffset: -1,
    planMode: "EDIT",
    notes: "Mang áo khoác, tối xuống 14°C. Thuê xe máy ở homestay, đổ xăng trước 9h tối.",
    places: {
      homestay: {
        name: "The Wilder Nest Homestay",
        address: "Hẻm 23 Đống Đa, Phường 3",
        latitude: 11.9325,
        longitude: 108.4268,
        category: "Stay",
      },
      market: {
        name: "Chợ Đà Lạt",
        address: "Nguyễn Thị Minh Khai, Phường 1",
        latitude: 11.9428,
        longitude: 108.4371,
        category: "Food",
      },
      xuanhuong: {
        name: "Hồ Xuân Hương",
        address: "Trần Quốc Toản, Phường 1",
        latitude: 11.9404,
        longitude: 108.4446,
        category: "Nature",
      },
      datanla: {
        name: "Thác Datanla",
        address: "Đèo Prenn, Phường 3",
        latitude: 11.9019,
        longitude: 108.4497,
        category: "Activity",
      },
      tuimo: {
        name: "Túi Mơ To Coffee",
        address: "Hẻm 31 Sào Nam, Phường 11",
        latitude: 11.9578,
        longitude: 108.4688,
        category: "Coffee",
      },
      langbiang: {
        name: "Núi Langbiang",
        address: "Lạc Dương",
        latitude: 12.0465,
        longitude: 108.4406,
        category: "Nature",
      },
      laugalae: {
        name: "Lẩu gà lá é Tao Ngộ",
        address: "5 Ba Tháng Tư, Phường 3",
        latitude: 11.9345,
        longitude: 108.4442,
        category: "Food",
      },
    },
    days: [
      {
        notes: "Đến nơi, nhận phòng, đi chợ đêm.",
        items: [
          ["homestay", "14:00", "Check-in, gửi xe"],
          ["xuanhuong", "17:00", "Đi bộ quanh hồ lúc hoàng hôn"],
          ["market", "19:00", "Bánh tráng nướng, sữa đậu nành"],
        ],
      },
      {
        notes: "Ngày vận động.",
        items: [
          ["datanla", "08:30", "Máng trượt, đi sớm cho vắng"],
          ["laugalae", "18:30", "Lẩu gà lá é, đặt bàn trước"],
        ],
      },
      {
        notes: "Săn mây.",
        items: [
          ["langbiang", "05:30", "Lên đỉnh xem bình minh"],
          ["tuimo", "15:00", "Cà phê view đồi"],
        ],
      },
      { notes: "Mua quà rồi về.", items: [["market", "09:00", "Mứt, atiso, dâu tây"]] },
    ],
    expenses: [
      ["Homestay 3 đêm", "Stay", 2_700_000, 0, 0, "EQUAL"],
      ["Bánh tráng nướng & sữa đậu nành", "Food", 185_000, 1, 0, "EQUAL"],
      ["Thuê 2 xe máy", "Transport", 480_000, 2, 1, { PERCENTAGE: [50, 25, 25] }],
      [
        "Vé máng trượt Datanla",
        "Activities",
        750_000,
        0,
        1,
        { CUSTOM: [250_000, 250_000, 250_000] },
      ],
      ["Lẩu gà lá é", "Food", 640_000, 1, 1, "EQUAL"],
      ["Cà phê Túi Mơ To", "Coffee", 165_000, 2, 2, "EQUAL"],
      ["Mứt & atiso làm quà", "Shopping", 420_000, 1, 3, { CUSTOM: [210_000, 210_000, 0] }],
    ],
    comments: [
      ["datanla", 1, "Máng trượt vui hơn mình nghĩ, đi lúc 8h là vắng nhất.", 5],
      ["datanla", 2, "Nhớ mang dép, đường xuống thác hơi trơn.", 4],
      ["tuimo", 0, "View đẹp nhưng cuối tuần đông, nên đến trước 3h.", 4],
      ["laugalae", 2, "Gọi thêm phần gà, 3 người ăn không đủ đâu.", 5],
    ],
  },
  {
    slug: "phuquoc-soon",
    title: "Phú Quốc biển đảo",
    description: "Four lazy days of beaches, a snorkelling boat and seafood at the night market.",
    destination: "Phú Quốc",
    coverKey: "tropical-beach",
    currency: "VND",
    startOffset: 12,
    planMode: "EDIT",
    notes: "Đặt tour cano 4 đảo trước 2 ngày.",
    places: {
      resort: {
        name: "Sao Beach Resort",
        address: "Bãi Sao, An Thới",
        latitude: 10.0573,
        longitude: 104.0365,
        category: "Stay",
      },
      baisao: {
        name: "Bãi Sao",
        address: "An Thới",
        latitude: 10.0545,
        longitude: 104.0371,
        category: "Beach",
      },
      hontom: {
        name: "Cáp treo Hòn Thơm",
        address: "An Thới",
        latitude: 10.0255,
        longitude: 104.0128,
        category: "Activity",
      },
      nightmarket: {
        name: "Chợ đêm Phú Quốc",
        address: "Bạch Đằng, Dương Đông",
        latitude: 10.2177,
        longitude: 103.9601,
        category: "Food",
      },
    },
    days: [
      {
        notes: "Bay sáng, chiều tắm biển.",
        items: [
          ["resort", "13:00", null],
          ["baisao", "16:00", "Ngắm hoàng hôn"],
        ],
      },
      { notes: null, items: [["hontom", "09:00", "Cáp treo + công viên nước"]] },
      { notes: "Hải sản tối.", items: [["nightmarket", "19:00", "Ghẹ, nhum, gỏi cá trích"]] },
      { notes: "Về.", items: [] },
    ],
    expenses: [["Đặt cọc resort", "Stay", 3_000_000, 0, 0, "EQUAL"]],
    comments: [["hontom", 1, "Mua vé combo online rẻ hơn ở quầy khoảng 15%.", null]],
  },
  {
    slug: "tokyo-later",
    title: "Tokyo & Mount Fuji",
    description: "City days in Tokyo and one clear morning at Lake Kawaguchi.",
    destination: "Tokyo",
    coverKey: "fuji-mountain",
    currency: "JPY",
    startOffset: 64,
    planMode: "VIEW",
    notes: "Owner chốt lịch trình; mọi người góp ý trong phần bình luận địa điểm.",
    places: {
      shibuya: {
        name: "Shibuya Crossing",
        address: "Shibuya City",
        latitude: 35.6595,
        longitude: 139.7005,
        category: "Landmark",
      },
      sensoji: {
        name: "Sensō-ji",
        address: "2-3-1 Asakusa, Taitō City",
        latitude: 35.7148,
        longitude: 139.7967,
        category: "Temple",
      },
      kawaguchi: {
        name: "Lake Kawaguchi",
        address: "Fujikawaguchiko, Yamanashi",
        latitude: 35.5161,
        longitude: 138.7517,
        category: "Nature",
      },
      tsukiji: {
        name: "Tsukiji Outer Market",
        address: "4 Tsukiji, Chūō City",
        latitude: 35.6654,
        longitude: 139.7707,
        category: "Food",
      },
    },
    days: [
      { notes: null, items: [["shibuya", "18:00", null]] },
      {
        notes: null,
        items: [
          ["tsukiji", "08:00", "Ăn sáng sushi"],
          ["sensoji", "14:00", null],
        ],
      },
      { notes: "Đi bus sớm.", items: [["kawaguchi", "09:30", "Ngắm Phú Sĩ từ hồ"]] },
      { notes: null, items: [] },
      { notes: null, items: [] },
    ],
    expenses: [],
    comments: [["kawaguchi", 2, "Tháng này hay có mây buổi chiều, đi sáng sớm nhé.", null]],
  },
  {
    slug: "hagiang-past",
    title: "Hà Giang loop",
    description: "Three days on motorbikes through Quản Bạ, Đồng Văn and the Mã Pí Lèng Pass.",
    destination: "Hà Giang",
    coverKey: "mountain-lake",
    currency: "VND",
    startOffset: -46,
    planMode: "EDIT",
    publish: true,
    notes: "Thuê xe số ở Hà Giang, đổ đầy xăng mỗi sáng. Mang áo mưa.",
    places: {
      quanba: {
        name: "Cổng trời Quản Bạ",
        address: "Quản Bạ",
        latitude: 23.0645,
        longitude: 104.9769,
        category: "Viewpoint",
      },
      dongvan: {
        name: "Phố cổ Đồng Văn",
        address: "Đồng Văn",
        latitude: 23.2786,
        longitude: 105.3622,
        category: "Town",
      },
      mapileng: {
        name: "Đèo Mã Pí Lèng",
        address: "Mèo Vạc",
        latitude: 23.2369,
        longitude: 105.4097,
        category: "Viewpoint",
      },
      nhoque: {
        name: "Sông Nho Quế",
        address: "Mèo Vạc",
        latitude: 23.2284,
        longitude: 105.4202,
        category: "Nature",
      },
      lungcu: {
        name: "Cột cờ Lũng Cú",
        address: "Đồng Văn",
        latitude: 23.3636,
        longitude: 105.3163,
        category: "Landmark",
      },
    },
    days: [
      {
        notes: "Hà Giang → Đồng Văn.",
        items: [
          ["quanba", "10:00", "Dừng chụp núi đôi"],
          ["dongvan", "17:30", "Ngủ ở phố cổ"],
        ],
      },
      {
        notes: "Ngày đẹp nhất.",
        items: [
          ["lungcu", "07:30", null],
          ["mapileng", "13:00", "Đi chậm, nhiều xe khách"],
          ["nhoque", "15:00", "Đi thuyền trên sông"],
        ],
      },
      { notes: "Về lại Hà Giang.", items: [] },
    ],
    expenses: [
      ["Thuê 3 xe máy", "Transport", 1_350_000, 0, 0, "EQUAL"],
      ["Nhà nghỉ Đồng Văn", "Stay", 900_000, 1, 0, "EQUAL"],
      ["Thuyền sông Nho Quế", "Activities", 450_000, 2, 1, "EQUAL"],
      ["Thắng cố & rượu ngô", "Food", 360_000, 1, 1, "EQUAL"],
      ["Xăng 3 ngày", "Transport", 540_000, 0, 2, "EQUAL"],
    ],
    settle: true,
    comments: [["mapileng", 1, "Cung đường đẹp nhất chuyến, nên dừng ở điểm ngắm Tu Sản.", 5]],
  },
  {
    slug: "halong-past",
    title: "Hạ Long by boat",
    description: "One night on a small cruise between the limestone islands.",
    destination: "Hạ Long",
    coverKey: "coastal-beach",
    currency: "VND",
    startOffset: -18,
    planMode: "EDIT",
    notes: null,
    places: {
      pier: {
        name: "Cảng tàu khách Tuần Châu",
        address: "Tuần Châu, Hạ Long",
        latitude: 20.9259,
        longitude: 106.9909,
        category: "Transport",
      },
      sungsot: {
        name: "Hang Sửng Sốt",
        address: "Vịnh Hạ Long",
        latitude: 20.8429,
        longitude: 107.0919,
        category: "Nature",
      },
      titop: {
        name: "Đảo Ti Tốp",
        address: "Vịnh Hạ Long",
        latitude: 20.8558,
        longitude: 107.0793,
        category: "Beach",
      },
    },
    days: [
      {
        notes: null,
        items: [
          ["pier", "11:00", "Lên tàu"],
          ["sungsot", "15:00", null],
        ],
      },
      { notes: null, items: [["titop", "07:00", "Leo lên đỉnh trước khi đông"]] },
    ],
    expenses: [
      ["Du thuyền 1 đêm", "Stay", 4_200_000, 0, 0, "EQUAL"],
      ["Xe limousine Hà Nội – Hạ Long", "Transport", 900_000, 1, 0, "EQUAL"],
      ["Chèo kayak", "Activities", 300_000, 2, 1, "EQUAL"],
    ],
    // One transfer recorded, one still open, so the settle-up checklist has both states.
    settle: "partial",
    comments: [],
  },
];

// Published plans without a cover get one from the catalog, picked by destination.
const COVER_BY_DESTINATION = [
  [/hội an|hoi an|đà nẵng|da nang/i, "hoian-lantern"],
  [/hà nội|ha noi|hanoi|kyoto|temple|chùa/i, "mountain-temple"],
  [/paris/i, "eiffel-tower"],
  [/sydney/i, "opera-sydney"],
  [/tokyo|fuji|japan|nhật/i, "fuji-mountain"],
  [/bắc kinh|beijing|china/i, "great-wall"],
  [/santorini|greece/i, "santorini"],
  [/sa pa|sapa|hà giang|ha giang|đà lạt|da lat/i, "mountain-lake"],
  [/nha trang|coral/i, "coral-sea"],
  [/phú quốc|phu quoc/i, "tropical-beach"],
];
const FALLBACK_COVERS = ["coastal-beach", "sunset-valley", "mountain-lake", "tropical-beach"];

function coverFor(destination, index) {
  const match = COVER_BY_DESTINATION.find(([pattern]) => pattern.test(destination));
  return match ? match[1] : FALLBACK_COVERS[index % FALLBACK_COVERS.length];
}

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const localFile = new URL("../.env.local", import.meta.url);
  if (existsSync(localFile)) return dotenv.parse(readFileSync(localFile)).DATABASE_URL;
  return undefined;
}

function requireLocalDevDatabase(value) {
  if (!value) throw new Error("DATABASE_URL is not set.");
  const url = new URL(value);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "::1"].includes(url.hostname) ||
    database !== "tripshare_dev"
  ) {
    throw new Error(
      "Refusing to seed: target must be the local PostgreSQL database tripshare_dev.",
    );
  }
  return { host: url.hostname, database };
}

/** Rows, Yjs plan and dates for one demo trip. */
function buildTrip(trip, startDate) {
  const tripId = `${ID_PREFIX}${trip.slug}`;
  const placeId = (key) => `${tripId}-place-${key}`;
  const days = trip.days.map((day, index) => ({
    id: `${tripId}-day-${index + 1}`,
    dayIndex: index + 1,
    date: addDays(startDate, index),
    notes: day.notes,
    items: day.items.map(([key, startTime, notes], order) => {
      if (!trip.places[key]) throw new Error(`${trip.slug}: unknown place ${key}`);
      return {
        id: `${tripId}-item-${index + 1}-${order + 1}`,
        placeId: placeId(key),
        order,
        startTime,
        notes,
      };
    }),
  }));
  return {
    tripId,
    startDate,
    endDate: addDays(startDate, trip.days.length - 1),
    places: Object.entries(trip.places).map(([key, place]) => ({
      id: placeId(key),
      key,
      ...place,
    })),
    placeId,
    days,
    docState: encodePlan(trip.notes, days),
  };
}

// Mirrors snapshotToDocument in src/modules/collaboration/domain/yjs-document.ts.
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

/** Per-person shares in major units; the rounding remainder goes to the first sharer. */
function splitShares(amount, split, peopleCount) {
  if (split === "EQUAL") {
    const base = Math.floor(amount / peopleCount);
    return Array.from({ length: peopleCount }, (_, index) =>
      index === 0 ? amount - base * (peopleCount - 1) : base,
    );
  }
  if (split.PERCENTAGE) {
    const shares = split.PERCENTAGE.map((percent) => Math.floor((amount * percent) / 100));
    shares[0] += amount - shares.reduce((sum, value) => sum + value, 0);
    return shares;
  }
  const shares = split.CUSTOM;
  if (shares.reduce((sum, value) => sum + value, 0) !== amount) {
    throw new Error(`Custom split does not add up to ${amount}.`);
  }
  return shares;
}

const decimal = (value) => `${value}.0000`;

async function writeTrip(client, trip, built, people) {
  const { tripId } = built;
  const owner = people[0];

  // Detach a publication so the trip can be replaced, then remove the old trip.
  await client.query(
    `UPDATE "PublicPlan" SET "sourceTripId" = NULL, status = 'UNPUBLISHED' WHERE "sourceTripId" = $1`,
    [tripId],
  );
  await client.query(
    `DELETE FROM "ItineraryItem" WHERE "itineraryId" IN (SELECT id FROM "Itinerary" WHERE "tripId" = $1)`,
    [tripId],
  );
  await client.query(`DELETE FROM "Trip" WHERE id = $1`, [tripId]);

  await client.query(
    `INSERT INTO "Trip" (id, name, description, destination, "startDate", "endDate", currency, "planMode", "createdBy", "coverKey", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8::"PlanMode", $9, $10, now(), now())`,
    [
      tripId,
      trip.title,
      trip.description,
      trip.destination,
      built.startDate,
      built.endDate,
      trip.currency,
      trip.planMode,
      owner.id,
      trip.coverKey,
    ],
  );
  for (const [index, person] of people.entries()) {
    await client.query(
      `INSERT INTO "TripMember" (id, "tripId", "userId", role, nickname, "joinedAt")
       VALUES ($1, $2, $3, $4::"TripRole", $5, now() - ($6::integer * interval '1 day'))`,
      [
        `${tripId}-member-${index}`,
        tripId,
        person.id,
        index === 0 ? "OWNER" : "MEMBER",
        person.name,
        30 - index * 5,
      ],
    );
  }
  for (const [index, place] of built.places.entries()) {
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
        people[index % people.length].id,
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
    `INSERT INTO "YjsDocument" (id, "tripId", "docState", "updatedAt") VALUES ($1, $2, $3, now())`,
    [`${tripId}-document`, tripId, built.docState],
  );

  for (const [index, [placeKey, personIndex, content, rating]] of trip.comments.entries()) {
    await client.query(
      `INSERT INTO "Comment" (id, "placeId", "userId", content, rating, "createdAt")
       VALUES ($1, $2, $3, $4, $5, now() - ($6::integer * interval '1 hour'))`,
      [
        `${tripId}-comment-${index + 1}`,
        built.placeId(placeKey),
        people[personIndex].id,
        content,
        rating,
        48 - index * 6,
      ],
    );
  }

  // net[i] > 0: person i is owed money.
  const net = people.map(() => 0);
  for (const [
    index,
    [description, category, amount, payerIndex, dayIndex, split],
  ] of trip.expenses.entries()) {
    const expenseId = `${tripId}-expense-${index + 1}`;
    const shares = splitShares(amount, split, people.length);
    const splitType = split === "EQUAL" ? "EQUAL" : split.PERCENTAGE ? "PERCENTAGE" : "CUSTOM";
    const date = addDays(built.startDate, dayIndex);
    await client.query(
      `INSERT INTO "Expense" (id, "tripId", "paidBy", "createdBy", amount, description, category, "splitType", "expenseDate", "createdAt")
       VALUES ($1, $2, $3, $3, $4::numeric, $5, $6, $7::"ExpenseSplitType", $8::timestamptz, now())`,
      [
        expenseId,
        tripId,
        people[payerIndex].id,
        decimal(amount),
        description,
        category,
        splitType,
        `${date}T${String(9 + index).padStart(2, "0")}:30:00+07:00`,
      ],
    );
    net[payerIndex] += amount;
    for (const [personIndex, share] of shares.entries()) {
      if (share === 0) continue;
      net[personIndex] -= share;
      await client.query(
        `INSERT INTO "ExpenseSplit" (id, "expenseId", "userId", amount, percentage) VALUES ($1, $2, $3, $4::numeric, $5)`,
        [
          `${expenseId}-split-${personIndex}`,
          expenseId,
          people[personIndex].id,
          decimal(share),
          split.PERCENTAGE ? split.PERCENTAGE[personIndex] : null,
        ],
      );
    }
  }

  if (trip.settle) {
    const transfers = [];
    const debtors = net
      .map((value, index) => ({ index, value }))
      .filter((entry) => entry.value < 0);
    const creditors = net
      .map((value, index) => ({ index, value }))
      .filter((entry) => entry.value > 0);
    for (const debtor of debtors) {
      for (const creditor of creditors) {
        const amount = Math.min(-debtor.value, creditor.value);
        if (amount <= 0) continue;
        transfers.push([debtor.index, creditor.index, amount]);
        debtor.value += amount;
        creditor.value -= amount;
      }
    }
    const recorded = trip.settle === "partial" ? transfers.slice(0, 1) : transfers;
    for (const [index, [from, to, amount]] of recorded.entries()) {
      await client.query(
        `INSERT INTO "SettlementPayment" (id, "tripId", "fromUserId", "toUserId", amount, "createdBy", "createdAt")
         VALUES ($1, $2, $3, $4, $5::numeric, $3, now() - ($6::integer * interval '1 day'))`,
        [
          `${tripId}-payment-${index + 1}`,
          tripId,
          people[from].id,
          people[to].id,
          decimal(amount),
          5 - index,
        ],
      );
    }
  }

  if (trip.publish) {
    // Reuse the Explore sample builder so the public snapshot matches what the app publishes.
    const { snapshot } = buildSamplePlan({
      slug: trip.slug,
      notes: trip.notes ?? "",
      places: trip.places,
      days: trip.days.map((day) => ({ notes: day.notes, items: day.items })),
    });
    await client.query(
      `INSERT INTO "PublicPlan" (id, "sourceTripId", "authorId", "authorNameSnapshot", title, description, destination, "durationDays", status, snapshot, "coverKey", "publishedAt", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PUBLISHED', $9::jsonb, $10, now() - interval '30 days', now(), now())
       ON CONFLICT (id) DO UPDATE SET
         "sourceTripId" = EXCLUDED."sourceTripId", "authorId" = EXCLUDED."authorId",
         "authorNameSnapshot" = EXCLUDED."authorNameSnapshot", title = EXCLUDED.title, description = EXCLUDED.description,
         destination = EXCLUDED.destination, "durationDays" = EXCLUDED."durationDays", status = 'PUBLISHED',
         snapshot = EXCLUDED.snapshot, "coverKey" = EXCLUDED."coverKey", "updatedAt" = now()`,
      [
        `${tripId}-public`,
        tripId,
        owner.id,
        owner.name ?? "Traveler",
        trip.title,
        trip.description,
        trip.destination,
        trip.days.length,
        JSON.stringify(snapshot),
        trip.coverKey,
      ],
    );
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const target = requireLocalDevDatabase(databaseUrl());
  const ownerEmail = argument("owner") ?? DEFAULT_OWNER;
  const memberEmails = argument("members")?.split(",") ?? DEFAULT_MEMBERS;
  const start = today();

  console.log(`Target: ${target.host}/${target.database} · today ${start}`);
  const built = TRIPS.map((trip) => buildTrip(trip, addDays(start, trip.startOffset)));
  for (const trip of built) {
    console.log(`  ${trip.tripId}: ${trip.startDate} → ${trip.endDate}`);
  }
  if (!dryRun && argument("confirm") !== target.database) {
    throw new Error(`Refusing to write: pass --confirm=${target.database} (or --dry-run).`);
  }

  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    const emails = [ownerEmail, ...memberEmails];
    const found = await client.query(
      `SELECT id, name, email FROM "User" WHERE status = 'ACTIVE' AND email = ANY($1::text[])`,
      [emails],
    );
    const people = emails.map((email) => {
      const person = found.rows.find((row) => row.email === email);
      if (!person)
        throw new Error(`No ACTIVE account ${email}; sign up first or pass --owner/--members.`);
      return person;
    });
    console.log(
      `Owner ${people[0].email}; members ${people
        .slice(1)
        .map((p) => p.email)
        .join(", ")}`,
    );
    if (dryRun) {
      console.log("Dry run: data is valid and the accounts exist; nothing written.");
      return;
    }

    await client.query("BEGIN");
    for (const [index, trip] of TRIPS.entries())
      await writeTrip(client, trip, built[index], people);

    const uncovered = await client.query(
      `SELECT id, destination, "sourceTripId" FROM "PublicPlan" WHERE "coverKey" IS NULL ORDER BY "publishedAt", id`,
    );
    for (const [index, plan] of uncovered.rows.entries()) {
      const coverKey = coverFor(plan.destination, index);
      await client.query(
        `UPDATE "PublicPlan" SET "coverKey" = $2, "updatedAt" = now() WHERE id = $1`,
        [plan.id, coverKey],
      );
      if (plan.sourceTripId) {
        await client.query(
          `UPDATE "Trip" SET "coverKey" = $2, "updatedAt" = now() WHERE id = $1 AND "coverKey" IS NULL`,
          [plan.sourceTripId, coverKey],
        );
      }
    }
    await client.query("COMMIT");
    console.log(
      `Seeded ${TRIPS.length} demo trips; added covers to ${uncovered.rows.length} published plan(s).`,
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Unknown seed failure.");
  process.exitCode = 1;
});
