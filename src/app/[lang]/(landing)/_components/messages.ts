import { defineMessages } from "@/shared/i18n/messages";

// Plan 39 §4.4: the landing page and its sign-in popup. The sample trips (places, plan titles,
// receipt items, people) and the picture credits stay as written; only the page's own words and
// the image descriptions are translated. Glossary: My Trips = Chuyến đi của tôi,
// Sign in / Sign up = Đăng nhập / Đăng ký, Settle up = Thanh toán, Expense = Khoản chi.
export const landingMessages = defineMessages(
  {
    metaTitle: "TripShare · Plan trips together",
    metaDescription:
      "Plan the route, log the bills and settle up with your friends, all in one shared trip.",
    nav: {
      label: "Landing",
      plan: "The plan",
      expenses: "Expenses",
      community: "Community",
      myTrips: "My Trips",
      signIn: "Sign in",
      start: "Start a trip",
    },
    cta: {
      myTrips: "Go to My Trips",
      explore: "Explore plans",
      start: "Start a trip",
      haveAccount: "I have an account",
      signIn: "Sign in",
    },
    hero: {
      title: "Where to next, together?",
      lead: "Pick a place, bring your friends. TripShare keeps the plan, the bills and the settle-up in one trip you all share.",
    },
    receipt: {
      title: "One receipt for the whole trip.",
      lead: "Whoever pays logs it in seconds. At the end, each friend gets exactly one line: who to pay, and how much.",
      summary: ({ people, expenses }: { people: number; expenses: number }) =>
        `${people} friends · ${expenses} expenses`,
      stampLabel: ({ transfers, direct }: { transfers: number; direct: number }) =>
        `Settled in ${transfers} transfers instead of ${direct}`,
      stamp: ({ transfers, direct }: { transfers: number; direct: number }) =>
        `${transfers} transfers, not ${direct}`,
      total: (each: string) => `Total · ${each} each`,
      pays: ({ from, to }: { from: string; to: string }) => `${from} pays ${to}`,
    },
    postcards: {
      title: "Postcards from other groups.",
      lead: "Every published trip is a plan you can copy into yours, stops and all.",
      meta: ({ days, friends, stops }: { days: number; friends: number; stops: number }) =>
        `${days} days · ${friends} friends · ${stops} stops`,
      copy: "Copy this plan",
    },
    end: { title: "Boarding now." },
    footer: {
      label: "Footer",
      tagline: "Plan the route together, log every bill, and settle up in the fewest transfers.",
      product: "Product",
      features: "Features",
      help: "Help",
      explore: "Explore plans",
      myTrips: "My Trips",
      createAccount: "Create an account",
      signIn: "Sign in",
      planTogether: "Plan together",
      splitExpenses: "Split expenses",
      settleUp: "Settle up",
      communityPlans: "Community plans",
      howItWorks: "How it works",
      copyright: "© 2026 TripShare. Made for friends who travel together.",
      backToTop: "Back to top ↑",
      photos: "Photos via Wikimedia Commons:",
    },
    ticket: {
      from: "From",
      to: "To",
      starterPlan: "Starter plan",
      dayOne: "Day one",
      stops: (count: number) => `${count} stops`,
      crew: "Crew",
      fewerFriend: "One fewer friend",
      moreFriend: "One more friend",
      nights: "Nights",
      fewerNight: "One fewer night",
      moreNight: "One more night",
      pick: "Pick a destination",
      boardTitle: "Day one, on one board.",
      boardSummary: ({ crew, nights }: { crew: number; nights: number }) =>
        `${crew} friends · ${nights} ${nights === 1 ? "night" : "nights"}`,
      boardLead:
        "Everyone adds stops and votes on the maybes. The board updates for the whole group as it happens.",
      addedBy: (name: string) => `Added by ${name}`,
      confirmed: "Confirmed",
      voting: ({ votes, crew }: { votes: number; crew: number }) => `Voting ${votes} of ${crew}`,
    },
    alt: {
      "/landing/dalat.jpg": "The yellow Đà Lạt railway station under a blue sky",
      "/landing/hoian.jpg": "Lantern workshops lit up at night in Hội An",
      "/landing/halong.jpg": "Cruise boats among limestone islands in Hạ Long Bay",
      "/landing/hagiang.jpg": "A road winding below the peaks of Mã Pí Lèng Pass, Hà Giang",
      "/landing/muine.jpg": "Wind-rippled sand dunes at Mũi Né",
    },
    modal: {
      loginTitle: "Welcome back",
      loginDescription: "Sign in to your TripShare account.",
      registerTitle: "Create account",
      registerDescription: "Create a TripShare account.",
    },
  },
  {
    metaTitle: "TripShare · Cùng nhau lên kế hoạch chuyến đi",
    metaDescription:
      "Lên lộ trình, ghi lại hóa đơn và thanh toán với bạn bè, tất cả trong một chuyến đi chung.",
    nav: {
      label: "Trang chủ",
      plan: "Lịch trình",
      expenses: "Khoản chi",
      community: "Cộng đồng",
      myTrips: "Chuyến đi của tôi",
      signIn: "Đăng nhập",
      start: "Bắt đầu chuyến đi",
    },
    cta: {
      myTrips: "Đến Chuyến đi của tôi",
      explore: "Khám phá lịch trình",
      start: "Bắt đầu chuyến đi",
      haveAccount: "Tôi đã có tài khoản",
      signIn: "Đăng nhập",
    },
    hero: {
      title: "Đi đâu tiếp, cùng nhau?",
      lead: "Chọn một nơi, rủ bạn bè. TripShare giữ lịch trình, hóa đơn và phần thanh toán trong một chuyến đi cả nhóm cùng dùng.",
    },
    receipt: {
      title: "Một hóa đơn cho cả chuyến đi.",
      lead: "Ai trả thì ghi lại trong vài giây. Cuối chuyến, mỗi người chỉ còn một dòng: trả cho ai, bao nhiêu.",
      summary: ({ people, expenses }) => `${people} người bạn · ${expenses} khoản chi`,
      stampLabel: ({ transfers, direct }) =>
        `Thanh toán xong bằng ${transfers} lần chuyển thay vì ${direct}`,
      stamp: ({ transfers, direct }) => `${transfers} lần chuyển, không phải ${direct}`,
      total: (each) => `Tổng · mỗi người ${each}`,
      pays: ({ from, to }) => `${from} trả ${to}`,
    },
    postcards: {
      title: "Bưu thiếp từ các nhóm khác.",
      lead: "Mỗi chuyến đi được công khai là một lịch trình bạn có thể dùng cho chuyến của mình, đủ cả điểm dừng.",
      meta: ({ days, friends, stops }) =>
        `${days} ngày · ${friends} người bạn · ${stops} điểm dừng`,
      copy: "Dùng lịch trình này",
    },
    end: { title: "Lên đường thôi." },
    footer: {
      label: "Chân trang",
      tagline: "Cùng lên lộ trình, ghi lại mọi hóa đơn, và thanh toán với ít lần chuyển nhất.",
      product: "Sản phẩm",
      features: "Tính năng",
      help: "Trợ giúp",
      explore: "Khám phá lịch trình",
      myTrips: "Chuyến đi của tôi",
      createAccount: "Tạo tài khoản",
      signIn: "Đăng nhập",
      planTogether: "Lên lịch trình cùng nhau",
      splitExpenses: "Chia khoản chi",
      settleUp: "Thanh toán",
      communityPlans: "Lịch trình cộng đồng",
      howItWorks: "Cách hoạt động",
      copyright: "© 2026 TripShare. Dành cho những người bạn cùng đi du lịch.",
      backToTop: "Lên đầu trang ↑",
      photos: "Ảnh từ Wikimedia Commons:",
    },
    ticket: {
      from: "Từ",
      to: "Đến",
      starterPlan: "Lịch trình mẫu",
      dayOne: "Ngày 1",
      stops: (count) => `${count} điểm dừng`,
      crew: "Số người",
      fewerFriend: "Bớt một người",
      moreFriend: "Thêm một người",
      nights: "Số đêm",
      fewerNight: "Bớt một đêm",
      moreNight: "Thêm một đêm",
      pick: "Chọn một điểm đến",
      boardTitle: "Ngày 1, trên một bảng.",
      boardSummary: ({ crew, nights }) => `${crew} người bạn · ${nights} đêm`,
      boardLead:
        "Mọi người cùng thêm điểm dừng và bình chọn những chỗ còn phân vân. Bảng cập nhật cho cả nhóm ngay khi có thay đổi.",
      addedBy: (name) => `${name} đã thêm`,
      confirmed: "Đã chốt",
      voting: ({ votes, crew }) => `Đang bình chọn ${votes}/${crew}`,
    },
    alt: {
      "/landing/dalat.jpg": "Nhà ga Đà Lạt màu vàng dưới bầu trời xanh",
      "/landing/hoian.jpg": "Các xưởng đèn lồng sáng đèn về đêm ở Hội An",
      "/landing/halong.jpg": "Tàu du lịch giữa các đảo đá vôi trên vịnh Hạ Long",
      "/landing/hagiang.jpg": "Con đường uốn lượn dưới các đỉnh núi đèo Mã Pí Lèng, Hà Giang",
      "/landing/muine.jpg": "Đồi cát gợn sóng vì gió ở Mũi Né",
    },
    modal: {
      loginTitle: "Chào mừng bạn trở lại",
      loginDescription: "Đăng nhập vào tài khoản TripShare của bạn.",
      registerTitle: "Tạo tài khoản",
      registerDescription: "Tạo một tài khoản TripShare.",
    },
  },
);

/** The image description in `alt` for a landing picture, or the data file's English one. */
/** Lấy mô tả ảnh (alt) theo ngôn ngữ, không có thì dùng bản tiếng Anh. */
export function landingAlt(
  t: { alt: Readonly<Record<string, string>> },
  image: string,
  fallback: string,
): string {
  return t.alt[image] ?? fallback;
}
