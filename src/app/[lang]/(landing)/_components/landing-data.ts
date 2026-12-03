// Static landing content (UI-02 Q2): edited by hand, never read from the database, so the landing
// page shows no user data and costs no queries. Names and amounts are sample content.

export interface LandingStop {
  time: string;
  place: string;
  addedBy: string;
  /** Settled by the group, or still being voted on. */
  confirmed: boolean;
}

export interface LandingDestination {
  id: string;
  name: string;
  from: string;
  image: string;
  alt: string;
  planTitle: string;
  stops: LandingStop[];
}

/** Tạo một điểm dừng mẫu hiển thị trên landing page. */
const stop = (time: string, place: string, addedBy: string, confirmed = true): LandingStop => ({
  time,
  place,
  addedBy,
  confirmed,
});

export const LANDING_DESTINATIONS: LandingDestination[] = [
  {
    id: "dalat",
    name: "Đà Lạt",
    from: "Sài Gòn",
    image: "/landing/dalat.jpg",
    alt: "The yellow Đà Lạt railway station under a blue sky",
    planTitle: "Đà Lạt by train",
    stops: [
      stop("07:30", "Đà Lạt railway station", "Minh"),
      stop("09:30", "Trại Mát flower village", "Lan"),
      stop("12:00", "Bánh căn for lunch", "Huy", false),
      stop("16:30", "Tuyền Lâm lake", "Trang"),
      stop("19:30", "Night market", "Lan", false),
    ],
  },
  {
    id: "hoian",
    name: "Hội An",
    from: "Hà Nội",
    image: "/landing/hoian.jpg",
    alt: "Lantern workshops lit up at night in Hội An",
    planTitle: "Hội An after dark",
    stops: [
      stop("08:00", "Bánh mì Phượng", "Minh"),
      stop("10:30", "Japanese Covered Bridge", "Lan"),
      stop("15:00", "An Bàng beach", "Huy"),
      stop("17:30", "Tailor fitting", "Trang", false),
      stop("19:00", "Lantern boat ride", "Lan"),
    ],
  },
  {
    id: "halong",
    name: "Hạ Long",
    from: "Hà Nội",
    image: "/landing/halong.jpg",
    alt: "Cruise boats among limestone islands in Hạ Long Bay",
    planTitle: "Hạ Long by boat, slowly",
    stops: [
      stop("08:00", "Bus from the Old Quarter", "Minh"),
      stop("12:00", "Board at Tuần Châu", "Huy"),
      stop("14:30", "Sửng Sốt cave", "Lan"),
      stop("16:30", "Kayak at Luồn cave", "Trang", false),
      stop("18:00", "Ti Tốp island view", "Minh"),
    ],
  },
  {
    id: "hagiang",
    name: "Hà Giang",
    from: "Hà Nội",
    image: "/landing/hagiang.jpg",
    alt: "A road winding below the peaks of Mã Pí Lèng Pass, Hà Giang",
    planTitle: "The Hà Giang loop",
    stops: [
      stop("07:00", "Leave Hà Giang city", "Huy"),
      stop("09:30", "Quản Bạ Heaven Gate", "Lan"),
      stop("12:30", "Lunch in Yên Minh", "Minh", false),
      stop("16:00", "Mã Pí Lèng Pass", "Trang"),
      stop("18:30", "Đồng Văn old quarter", "Huy"),
    ],
  },
  {
    id: "muine",
    name: "Mũi Né",
    from: "Sài Gòn",
    image: "/landing/muine.jpg",
    alt: "Wind-rippled sand dunes at Mũi Né",
    planTitle: "Mũi Né at sunrise",
    stops: [
      stop("05:00", "Sunrise at the white dunes", "Lan"),
      stop("08:30", "Fairy Stream walk", "Minh"),
      stop("12:00", "Fishing village seafood", "Huy", false),
      stop("16:00", "Red dunes", "Trang"),
      stop("19:00", "Dinner by the beach", "Minh", false),
    ],
  },
];

/** Sample receipt: four expenses split four ways. The transfers are the exact net result. */
export const LANDING_RECEIPT = {
  title: "Hội An, 2 nights",
  people: 4,
  expenses: [
    { label: "Lantern boat ride · Lan", amount: "300.000 ₫" },
    { label: "Cao lầu dinner · Minh", amount: "640.000 ₫" },
    { label: "Grab to An Bàng · Huy", amount: "180.000 ₫" },
    { label: "Homestay · Minh", amount: "1.600.000 ₫" },
  ],
  total: "2.720.000 ₫",
  each: "680.000 ₫",
  /** "Trang pays Minh": the page words it in the visitor's language (Wave J). */
  transfers: [
    { from: "Trang", to: "Minh", amount: "680.000 ₫" },
    { from: "Huy", to: "Minh", amount: "500.000 ₫" },
    { from: "Lan", to: "Minh", amount: "380.000 ₫" },
  ],
  /** Settled bill by bill: each of the 4 expenses needs 3 payments. */
  directCount: 12,
};

export const LANDING_POSTCARDS = [
  {
    title: "Hội An after dark",
    meta: { days: 3, friends: 4, stops: 12 },
    image: "/landing/hoian.jpg",
    alt: "Lantern workshops lit up at night in Hội An",
    aspect: "aspect-[4/3]",
  },
  {
    title: "Mũi Né at sunrise",
    meta: { days: 2, friends: 4, stops: 7 },
    image: "/landing/muine.jpg",
    alt: "Wind-rippled sand dunes at Mũi Né",
    aspect: "aspect-square",
  },
  {
    title: "Hạ Long by boat, slowly",
    meta: { days: 3, friends: 6, stops: 11 },
    image: "/landing/halong.jpg",
    alt: "Cruise boats among limestone islands in Hạ Long Bay",
    aspect: "aspect-[4/5]",
  },
];

/** Picture credits (CC BY / public domain); see public/landing/CREDITS.md. */
export const LANDING_CREDITS = [
  {
    title: "Da Lat train station 02",
    author: "Diane Selwyn",
    license: "public domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
    source: "https://commons.wikimedia.org/wiki/File:Da_Lat_train_station_02.JPG",
  },
  {
    title: "Hoi An lantern lights",
    author: "dronepicr",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    source: "https://commons.wikimedia.org/w/index.php?curid=65466252",
  },
  {
    title: "View of sea from Titov Island, Ha Long Bay",
    author: "Jakub Hałun",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    source:
      "https://commons.wikimedia.org/wiki/File:View_of_sea_from_Titov_Island,_Ha_Long_Bay,_Vietnam,_20240128_1337_3732.jpg",
  },
  {
    title: "Ma Pi Leng Pass winding road",
    author: "Khánh Hmoong",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    source:
      "https://commons.wikimedia.org/wiki/File:Ma_Pi_Leng_Pass_winding_road_Ha_Giang_Vietnam.jpg",
  },
  {
    title: "Vietnam, Mui Ne sand dune",
    author: "Vyacheslav Argenberg",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Vietnam,_Mui_Ne_sand_dune.jpg",
  },
];
