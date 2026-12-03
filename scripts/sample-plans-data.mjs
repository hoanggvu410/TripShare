// Ten public sample plans for launch (M9-B7, plan 25 Q1). Vietnamese copy, author "TripShare".
// Coordinates were looked up with Photon (OpenStreetMap data) on 2026-10-23.

/** Tạo một đối tượng địa điểm mẫu (tên, địa chỉ, tọa độ). */
const P = (name, address, category, latitude, longitude) => ({
  name,
  address,
  category,
  latitude,
  longitude,
});

export const SAMPLE_PLANS = [
  {
    slug: "ha-noi",
    title: "Hà Nội 3 ngày: phố cổ và ẩm thực",
    description:
      "Dạo phố cổ, ăn những món nổi tiếng và ghé các di tích chính của thủ đô, nhịp độ thong thả.",
    destination: "Hà Nội",
    coverKey: null,
    notes:
      "- Đi bộ nhiều, mang giày êm.\n- Tối thứ Sáu tới hết Chủ nhật, phố đi bộ quanh hồ Hoàn Kiếm cấm xe máy.\n- Ở trong phố cổ để đi bộ tới hầu hết các điểm.",
    places: {
      "hoan-kiem": P("Hồ Hoàn Kiếm", "Hoàn Kiếm, Hà Nội", "Sightseeing", 21.02883, 105.85254),
      "ngoc-son": P("Đền Ngọc Sơn", "Hoàn Kiếm, Hà Nội", "Culture", 21.03073, 105.85238),
      "dong-xuan": P("Chợ Đồng Xuân", "Hoàn Kiếm, Hà Nội", "Market", 21.0381, 105.8494),
      "hang-buom": P("Phố Hàng Buồm", "Hoàn Kiếm, Hà Nội", "Food", 21.03604, 105.85229),
      "lang-bac": P("Lăng Chủ tịch Hồ Chí Minh", "Ba Đình, Hà Nội", "Culture", 21.03678, 105.83469),
      "van-mieu": P("Văn Miếu – Quốc Tử Giám", "Đống Đa, Hà Nội", "Culture", 21.02879, 105.83595),
      "tran-quoc": P("Chùa Trấn Quốc", "Tây Hồ, Hà Nội", "Culture", 21.04788, 105.83684),
      "dan-toc-hoc": P(
        "Bảo tàng Dân tộc học Việt Nam",
        "Cầu Giấy, Hà Nội",
        "Museum",
        21.04008,
        105.79884,
      ),
      "nha-hat-lon": P(
        "Nhà hát Lớn Hà Nội",
        "Hoàn Kiếm, Hà Nội",
        "Sightseeing",
        21.02338,
        105.85723,
      ),
      "long-bien": P("Cầu Long Biên", "Hoàn Kiếm, Hà Nội", "Sightseeing", 21.04319, 105.85819),
    },
    days: [
      {
        notes: "Phố cổ và hồ Hoàn Kiếm",
        items: [
          ["hoan-kiem", "07:00", "Đi bộ một vòng hồ buổi sáng, xem người dân tập thể dục."],
          ["ngoc-son", "08:30", "Qua cầu Thê Húc vào đền."],
          ["dong-xuan", "10:00", "Chợ lớn nhất khu phố cổ."],
          ["hang-buom", "18:30", "Ăn tối trong phố cổ, thử bún chả và nem rán."],
        ],
      },
      {
        notes: "Di tích và Hồ Tây",
        items: [
          ["lang-bac", "07:30", "Kiểm tra giờ mở cửa trước, ăn mặc lịch sự."],
          ["van-mieu", "09:30", "Trường đại học đầu tiên của Việt Nam."],
          ["tran-quoc", "16:30", "Ngắm hoàng hôn Hồ Tây, ăn bánh tôm gần đó."],
        ],
      },
      {
        notes: "Bảo tàng và cầu Long Biên",
        items: [
          ["dan-toc-hoc", "09:00", "Khu nhà truyền thống ngoài trời rất đáng xem."],
          ["nha-hat-lon", "14:00", "Chụp ảnh kiến trúc Pháp."],
          ["long-bien", "17:00", "Đi bộ trên cầu lúc chiều tà."],
        ],
      },
    ],
  },
  {
    slug: "da-nang-hoi-an",
    title: "Đà Nẵng – Hội An 4 ngày",
    description: "Biển Mỹ Khê, Sơn Trà, Ngũ Hành Sơn, phố cổ Hội An lên đèn và Bà Nà Hills.",
    destination: "Đà Nẵng",
    coverKey: "hoian-lantern",
    notes:
      "- Từ Đà Nẵng đi Hội An khoảng 45 phút bằng xe máy hoặc xe công nghệ.\n- Mùa mưa thường từ tháng 9 tới tháng 12.\n- Phố cổ Hội An cần mua vé tham quan.",
    places: {
      "my-khe": P("Bãi biển Mỹ Khê", "Sơn Trà, Đà Nẵng", "Beach", 16.07563, 108.24688),
      "cho-han": P("Chợ Hàn", "Hải Châu, Đà Nẵng", "Market", 16.06835, 108.22428),
      "cau-rong": P("Cầu Rồng", "Hải Châu, Đà Nẵng", "Sightseeing", 16.06117, 108.2279),
      "linh-ung": P("Chùa Linh Ứng Sơn Trà", "Sơn Trà, Đà Nẵng", "Culture", 16.10016, 108.27841),
      "ngu-hanh-son": P("Ngũ Hành Sơn", "Ngũ Hành Sơn, Đà Nẵng", "Nature", 16.00402, 108.26277),
      "bay-mau": P("Rừng dừa Bảy Mẫu", "Cẩm Thanh, Hội An", "Nature", 15.87753, 108.37198),
      "an-bang": P("Biển An Bàng", "Cẩm An, Hội An", "Beach", 15.91418, 108.33966),
      "chua-cau": P("Chùa Cầu", "Phố cổ Hội An", "Culture", 15.87712, 108.32602),
      "cho-dem": P("Chợ đêm Hội An", "Phố cổ Hội An", "Food", 15.87578, 108.32593),
      "cau-vang": P("Cầu Vàng Bà Nà", "Hòa Vang, Đà Nẵng", "Sightseeing", 15.99509, 107.99641),
    },
    days: [
      {
        notes: "Biển và trung tâm Đà Nẵng",
        items: [
          ["my-khe", "06:00", "Tắm biển sáng sớm khi nước còn êm."],
          ["cho-han", "10:00", "Mua đặc sản, thử bánh tráng cuốn thịt heo."],
          ["cau-rong", "21:00", "Cuối tuần cầu phun lửa và nước lúc 21h."],
        ],
      },
      {
        notes: "Sơn Trà và Ngũ Hành Sơn",
        items: [
          ["linh-ung", "07:00", "Tượng Quán Thế Âm nhìn ra vịnh."],
          ["ngu-hanh-son", "14:00", "Leo bậc đá và vào các hang động."],
        ],
      },
      {
        notes: "Hội An",
        items: [
          ["bay-mau", "09:00", "Đi thuyền thúng trong rừng dừa."],
          ["an-bang", "14:00", "Bãi biển yên tĩnh, nhiều quán cà phê."],
          ["chua-cau", "17:30", "Phố cổ lên đèn lồng sau 18h."],
          ["cho-dem", "19:30", "Ăn cao lầu và bánh mì."],
        ],
      },
      {
        notes: "Bà Nà Hills",
        items: [["cau-vang", "08:00", "Đi sớm để tránh đông, mang áo khoác."]],
      },
    ],
  },
  {
    slug: "da-lat",
    title: "Đà Lạt 3 ngày săn mây",
    description: "Hồ Xuân Hương, đồi chè Cầu Đất lúc bình minh, thác Datanla và đỉnh Langbiang.",
    destination: "Đà Lạt",
    coverKey: "sunset-valley",
    notes:
      "- Trời se lạnh quanh năm, buổi tối nên mang áo ấm.\n- Muốn săn mây thì xuất phát trước 5h sáng.\n- Đường đèo nhiều, thuê xe có tài xế nếu không quen.",
    places: {
      "xuan-huong": P("Hồ Xuân Hương", "Phường 1, Đà Lạt", "Nature", 11.94508, 108.44872),
      "ga-da-lat": P("Ga Đà Lạt", "Phường 10, Đà Lạt", "Sightseeing", 11.9416, 108.45443),
      "lam-vien": P(
        "Quảng trường Lâm Viên",
        "Phường 10, Đà Lạt",
        "Sightseeing",
        11.93884,
        108.44501,
      ),
      "cho-da-lat": P("Chợ Đà Lạt", "Phường 1, Đà Lạt", "Market", 11.94352, 108.43721),
      "cau-dat": P("Đồi chè Cầu Đất", "Xuân Trường, Đà Lạt", "Nature", 11.87775, 108.56034),
      datanla: P("Thác Datanla", "Phường 3, Đà Lạt", "Nature", 11.90118, 108.44884),
      "truc-lam": P("Thiền viện Trúc Lâm", "Phường 3, Đà Lạt", "Culture", 11.90416, 108.43479),
      "tuyen-lam": P("Hồ Tuyền Lâm", "Phường 4, Đà Lạt", "Nature", 11.8908, 108.42508),
      langbiang: P("Núi Langbiang", "Lạc Dương, Lâm Đồng", "Nature", 12.04726, 108.44058),
    },
    days: [
      {
        notes: "Trung tâm thành phố",
        items: [
          ["xuan-huong", "07:00", "Đi bộ hoặc đạp xe quanh hồ."],
          ["ga-da-lat", "09:30", "Nhà ga cổ, có chuyến tàu ngắn đi Trại Mát."],
          ["lam-vien", "16:00", "Quảng trường với công trình hoa dã quỳ."],
          ["cho-da-lat", "19:00", "Chợ đêm, ăn bánh tráng nướng và sữa đậu nành."],
        ],
      },
      {
        notes: "Đồi chè và thác",
        items: [
          ["cau-dat", "05:00", "Săn mây và đón bình minh trên đồi chè."],
          ["datanla", "11:00", "Có máng trượt xuống thác."],
          ["truc-lam", "14:00", "Thiền viện yên tĩnh trên đồi."],
          ["tuyen-lam", "16:00", "Ngắm hồ, có thể đi thuyền."],
        ],
      },
      {
        notes: "Langbiang",
        items: [["langbiang", "07:30", "Đi xe jeep lên đỉnh Radar, nhìn toàn thung lũng."]],
      },
    ],
  },
  {
    slug: "phu-quoc",
    title: "Phú Quốc 4 ngày biển đảo",
    description: "Hoàng hôn Dinh Cậu, Bãi Sao, cáp treo Hòn Thơm và các bãi biển phía bắc đảo.",
    destination: "Phú Quốc",
    coverKey: "tropical-beach",
    notes:
      "- Mùa khô (tháng 11 tới tháng 4) biển đẹp nhất.\n- Thuê xe máy để đi các bãi biển phía nam.\n- Mang kem chống nắng và thuốc chống say sóng.",
    places: {
      "dinh-cau": P("Dinh Cậu", "Dương Đông, Phú Quốc", "Sightseeing", 10.21722, 103.95643),
      "cho-dem": P("Chợ đêm Dinh Cậu", "Dương Đông, Phú Quốc", "Food", 10.2163, 103.96058),
      "nha-tu": P("Nhà tù Phú Quốc", "An Thới, Phú Quốc", "Museum", 10.04345, 104.01879),
      "bai-sao": P("Bãi Sao", "An Thới, Phú Quốc", "Beach", 10.05247, 104.03519),
      "cap-treo": P("Cáp treo Hòn Thơm", "An Thới, Phú Quốc", "Sightseeing", 9.99201, 104.01244),
      "sunset-town": P(
        "Thị trấn Hoàng Hôn",
        "An Thới, Phú Quốc",
        "Sightseeing",
        10.02943,
        104.00831,
      ),
      vinwonders: P(
        "VinWonders Phú Quốc",
        "Gành Dầu, Phú Quốc",
        "Entertainment",
        10.3384,
        103.85467,
      ),
      "bai-dai": P("Bãi Dài", "Gành Dầu, Phú Quốc", "Beach", 10.33593, 103.84907),
      "ganh-dau": P("Mũi Gành Dầu", "Gành Dầu, Phú Quốc", "Nature", 10.37077, 103.84472),
    },
    days: [
      {
        notes: "Dương Đông",
        items: [
          ["dinh-cau", "17:00", "Ngắm hoàng hôn trên mỏm đá."],
          ["cho-dem", "19:00", "Hải sản nướng và kem cuộn."],
        ],
      },
      {
        notes: "Nam đảo",
        items: [
          ["nha-tu", "09:00", "Di tích lịch sử, nên đi cùng hướng dẫn viên."],
          ["bai-sao", "11:00", "Cát trắng mịn, nước trong."],
        ],
      },
      {
        notes: "Hòn Thơm",
        items: [
          ["cap-treo", "09:00", "Cáp treo vượt biển, kết hợp công viên nước."],
          ["sunset-town", "17:00", "Thị trấn Hoàng Hôn và show buổi tối."],
        ],
      },
      {
        notes: "Bắc đảo",
        items: [
          ["vinwonders", "09:00", "Công viên giải trí, dành cả buổi."],
          ["bai-dai", "16:00", "Bãi biển hoang sơ, ít người."],
          ["ganh-dau", "18:00", "Mũi đất nhìn sang Campuchia."],
        ],
      },
    ],
  },
  {
    slug: "nha-trang",
    title: "Nha Trang 3 ngày lặn biển",
    description: "Tháp Bà Ponagar, lặn ngắm san hô Hòn Mun, đảo Hòn Tằm và tắm bùn khoáng.",
    destination: "Nha Trang",
    coverKey: "coral-sea",
    notes:
      "- Tour lặn ngắm san hô Hòn Mun nên đặt trước một ngày.\n- Từ tháng 2 tới tháng 8 biển êm, nước trong.\n- Đừng chạm hoặc giẫm lên san hô.",
    places: {
      "thap-ba": P("Tháp Bà Ponagar", "Vĩnh Phước, Nha Trang", "Culture", 12.26551, 109.19851),
      "nha-tho-nui": P(
        "Nhà thờ Núi Nha Trang",
        "Phước Tân, Nha Trang",
        "Culture",
        12.24673,
        109.18814,
      ),
      "cho-dam": P("Chợ Đầm", "Vạn Thạnh, Nha Trang", "Market", 12.25533, 109.19166),
      "bien-tran-phu": P("Biển Trần Phú", "Lộc Thọ, Nha Trang", "Beach", 12.23631, 109.19791),
      "hon-mun": P("Hòn Mun", "Vịnh Nha Trang", "Nature", 12.16669, 109.30494),
      "hon-tam": P("Hòn Tằm", "Vịnh Nha Trang", "Beach", 12.17472, 109.24474),
      "hon-chong": P("Hòn Chồng", "Vĩnh Phước, Nha Trang", "Nature", 12.27284, 109.20656),
      "i-resort": P("Tắm bùn I-Resort", "Vĩnh Ngọc, Nha Trang", "Wellness", 12.27175, 109.17479),
    },
    days: [
      {
        notes: "Thành phố",
        items: [
          ["thap-ba", "08:00", "Di tích Chăm, ăn mặc kín đáo."],
          ["nha-tho-nui", "10:00", "Nhà thờ đá kiểu Gothic."],
          ["cho-dam", "15:00", "Mua hải sản khô làm quà."],
          ["bien-tran-phu", "18:00", "Dạo biển buổi tối."],
        ],
      },
      {
        notes: "Lặn biển",
        items: [
          ["hon-mun", "08:00", "Khu bảo tồn biển, san hô đẹp nhất vịnh."],
          ["hon-tam", "13:00", "Nghỉ ngơi và tắm biển."],
        ],
      },
      {
        notes: "Đá và bùn khoáng",
        items: [
          ["hon-chong", "07:00", "Bãi đá ven biển, đi sớm cho mát."],
          ["i-resort", "10:00", "Tắm bùn khoáng nóng."],
        ],
      },
    ],
  },
  {
    slug: "sa-pa",
    title: "Sa Pa 3 ngày trekking",
    description: "Thị trấn Sa Pa, trekking thung lũng Mường Hoa qua các bản và cáp treo Fansipan.",
    destination: "Sa Pa",
    coverKey: "mountain-lake",
    notes:
      "- Mang giày leo núi chống trơn và áo mưa.\n- Thuê người dẫn đường địa phương khi trekking qua bản.\n- Tháng 9 lúa chín vàng trên ruộng bậc thang.",
    places: {
      "nha-tho-da": P("Nhà thờ đá Sa Pa", "Thị trấn Sa Pa", "Culture", 22.3352, 103.84225),
      "ham-rong": P("Núi Hàm Rồng", "Thị trấn Sa Pa", "Nature", 22.33258, 103.86243),
      "cat-cat": P("Bản Cát Cát", "Sa Pa, Lào Cai", "Culture", 22.32853, 103.83468),
      "lao-chai": P("Lao Chải", "Thung lũng Mường Hoa", "Nature", 22.30985, 103.87566),
      "ta-van": P("Tả Van", "Thung lũng Mường Hoa", "Culture", 22.30266, 103.88858),
      fansipan: P("Đỉnh Fansipan", "Sa Pa, Lào Cai", "Nature", 22.30661, 103.77478),
      "thac-bac": P("Thác Bạc", "Sa Pa, Lào Cai", "Nature", 22.36324, 103.77683),
      "o-quy-ho": P("Đèo Ô Quy Hồ", "Lào Cai – Lai Châu", "Nature", 22.35674, 103.76399),
    },
    days: [
      {
        notes: "Thị trấn Sa Pa",
        items: [
          ["nha-tho-da", "14:00", "Trung tâm thị trấn, chợ phiên gần đó."],
          ["ham-rong", "15:30", "Vườn hoa và điểm ngắm toàn cảnh."],
        ],
      },
      {
        notes: "Trekking thung lũng Mường Hoa",
        items: [
          ["cat-cat", "08:00", "Bản người H'Mông, có thác nhỏ."],
          ["lao-chai", "10:30", "Ruộng bậc thang dọc đường đi."],
          ["ta-van", "13:00", "Ăn trưa và nghỉ ở homestay."],
        ],
      },
      {
        notes: "Fansipan",
        items: [
          ["fansipan", "08:00", "Đi cáp treo lên nóc nhà Đông Dương."],
          ["thac-bac", "14:00", "Thác cao, đường đi dễ."],
          ["o-quy-ho", "16:30", "Đèo dài, ngắm hoàng hôn."],
        ],
      },
    ],
  },
  {
    slug: "tokyo-phu-si",
    title: "Tokyo và núi Phú Sĩ 5 ngày",
    description:
      "Asakusa, Shibuya, chợ Tsukiji, teamLab và một ngày ngắm núi Phú Sĩ ở Kawaguchiko.",
    destination: "Tokyo",
    coverKey: "fuji-mountain",
    notes:
      "- Mua thẻ IC (Suica hoặc Pasmo) để đi tàu điện.\n- Ngày đi Phú Sĩ nên xem dự báo mây, buổi sáng thường quang nhất.\n- Nhiều quán nhỏ chỉ nhận tiền mặt.",
    places: {
      "senso-ji": P("Chùa Sensō-ji", "Asakusa, Tokyo", "Culture", 35.7134, 139.79553),
      skytree: P("Tokyo Skytree", "Sumida, Tokyo", "Sightseeing", 35.71005, 139.81071),
      meiji: P("Đền Meiji", "Shibuya, Tokyo", "Culture", 35.67484, 139.69963),
      shibuya: P("Ngã tư Shibuya", "Shibuya, Tokyo", "Sightseeing", 35.6595, 139.7005),
      tsukiji: P("Chợ Tsukiji", "Chūō, Tokyo", "Food", 35.66539, 139.77047),
      teamlab: P("teamLab Planets", "Kōtō, Tokyo", "Museum", 35.64938, 139.78973),
      akihabara: P("Akihabara", "Chiyoda, Tokyo", "Shopping", 35.70189, 139.77437),
      chureito: P(
        "Chùa tháp Chureito",
        "Fujiyoshida, Yamanashi",
        "Sightseeing",
        35.50129,
        138.80136,
      ),
      kawaguchiko: P("Hồ Kawaguchi", "Fujikawaguchiko, Yamanashi", "Nature", 35.51306, 138.74482),
      oshino: P("Làng Oshino Hakkai", "Oshino, Yamanashi", "Nature", 35.46024, 138.8327),
      "shinjuku-gyoen": P(
        "Vườn quốc gia Shinjuku Gyoen",
        "Shinjuku, Tokyo",
        "Nature",
        35.68507,
        139.70955,
      ),
    },
    days: [
      {
        notes: "Asakusa",
        items: [
          ["senso-ji", "08:00", "Ngôi chùa cổ nhất Tokyo."],
          ["skytree", "11:00", "Đặt vé lên đài quan sát trước."],
        ],
      },
      {
        notes: "Harajuku và Shibuya",
        items: [
          ["meiji", "09:00", "Đền nằm trong rừng giữa thành phố."],
          ["shibuya", "18:00", "Ngã tư đông người nhất, đẹp nhất lúc tối."],
        ],
      },
      {
        notes: "Chợ cá và nghệ thuật",
        items: [
          ["tsukiji", "08:00", "Ăn sushi và trứng cuộn sáng sớm."],
          ["teamlab", "13:00", "Bảo tàng nghệ thuật số, đặt vé trước."],
          ["akihabara", "17:00", "Khu đồ điện tử và anime."],
        ],
      },
      {
        notes: "Phú Sĩ – Kawaguchiko",
        items: [
          ["chureito", "08:30", "Chùa tháp năm tầng với núi Phú Sĩ phía sau."],
          ["kawaguchiko", "11:00", "Đạp xe quanh hồ."],
          ["oshino", "15:00", "Làng cổ với các hồ nước ngầm trong vắt."],
        ],
      },
      {
        notes: "Ngày nhẹ nhàng",
        items: [["shinjuku-gyoen", "10:00", "Vườn rộng, mùa hoa anh đào rất đẹp."]],
      },
    ],
  },
  {
    slug: "paris",
    title: "Paris 4 ngày",
    description: "Tháp Eiffel, Louvre, Notre-Dame, khu Marais và đồi Montmartre.",
    destination: "Paris",
    coverKey: "eiffel-tower",
    notes:
      "- Mua vé Louvre và tháp Eiffel trước trên trang chính thức.\n- Cẩn thận móc túi ở các khu đông khách du lịch.\n- Bảo tàng đóng cửa một ngày trong tuần, xem lịch trước.",
    places: {
      eiffel: P("Tháp Eiffel", "Quận 7, Paris", "Sightseeing", 48.85826, 2.2945),
      trocadero: P("Trocadéro", "Quận 16, Paris", "Sightseeing", 48.86304, 2.28719),
      louvre: P("Bảo tàng Louvre", "Quận 1, Paris", "Museum", 48.86115, 2.33803),
      tuileries: P("Vườn Tuileries", "Quận 1, Paris", "Nature", 48.86357, 2.32696),
      orsay: P("Bảo tàng Orsay", "Quận 7, Paris", "Museum", 48.85992, 2.32658),
      "notre-dame": P("Nhà thờ Đức Bà Paris", "Quận 4, Paris", "Culture", 48.85294, 2.35005),
      "sainte-chapelle": P("Sainte-Chapelle", "Quận 1, Paris", "Culture", 48.85539, 2.34499),
      marais: P("Quảng trường Vosges", "Le Marais, Paris", "Sightseeing", 48.85563, 2.36553),
      montmartre: P(
        "Vương cung thánh đường Sacré-Cœur",
        "Montmartre, Paris",
        "Culture",
        48.88681,
        2.34302,
      ),
      "khai-hoan-mon": P("Khải Hoàn Môn", "Quận 8, Paris", "Sightseeing", 48.87378, 2.29504),
    },
    days: [
      {
        notes: "Tháp Eiffel",
        items: [
          ["eiffel", "09:00", "Lên tầng 2 là đủ ngắm toàn cảnh."],
          ["trocadero", "18:00", "Chụp tháp Eiffel lúc lên đèn."],
        ],
      },
      {
        notes: "Bảo tàng",
        items: [
          ["louvre", "09:00", "Ưu tiên Mona Lisa và khu điêu khắc."],
          ["tuileries", "14:00", "Nghỉ chân trong vườn."],
          ["orsay", "15:30", "Tranh trường phái Ấn tượng."],
        ],
      },
      {
        notes: "Đảo Cité và Marais",
        items: [
          ["notre-dame", "09:00", "Ngắm mặt tiền và quảng trường."],
          ["sainte-chapelle", "10:30", "Kính màu đẹp nhất khi trời nắng."],
          ["marais", "14:00", "Khu phố cổ, nhiều quán cà phê."],
        ],
      },
      {
        notes: "Montmartre",
        items: [
          ["montmartre", "09:00", "Đồi nghệ sĩ, nhìn toàn Paris."],
          ["khai-hoan-mon", "16:00", "Leo lên nóc ngắm đại lộ Champs-Élysées."],
        ],
      },
    ],
  },
  {
    slug: "sydney",
    title: "Sydney mùa hè 4 ngày",
    description:
      "Nhà hát Opera, cầu cảng, bãi biển Bondi, đi phà sang Manly và một ngày ở Blue Mountains.",
    destination: "Sydney",
    coverKey: "opera-sydney",
    notes:
      "- Dùng thẻ Opal hoặc quẹt thẻ ngân hàng khi đi tàu và phà.\n- Nắng rất gắt, luôn mang kem chống nắng và mũ.\n- Chỉ bơi giữa hai lá cờ đỏ vàng ở bãi biển.",
    places: {
      opera: P("Nhà hát Opera Sydney", "Bennelong Point, Sydney", "Culture", -33.8572, 151.21512),
      botanic: P("Vườn Bách thảo Hoàng gia", "Sydney", "Nature", -33.86277, 151.21571),
      rocks: P("The Rocks", "Sydney", "Sightseeing", -33.85999, 151.20832),
      "harbour-bridge": P("Cầu cảng Sydney", "Sydney", "Sightseeing", -33.85212, 151.21078),
      bondi: P("Bãi biển Bondi", "Bondi Beach, Sydney", "Beach", -33.8907, 151.27241),
      coogee: P("Bãi biển Coogee", "Coogee, Sydney", "Beach", -33.92083, 151.25792),
      taronga: P("Sở thú Taronga", "Mosman, Sydney", "Nature", -33.84383, 151.24137),
      manly: P("Bãi biển Manly", "Manly, Sydney", "Beach", -33.79774, 151.28894),
      darling: P("Darling Harbour", "Sydney", "Food", -33.86755, 151.19956),
      "three-sisters": P(
        "Ba Chị Em (Three Sisters)",
        "Katoomba, Blue Mountains",
        "Nature",
        -33.73536,
        150.31496,
      ),
    },
    days: [
      {
        notes: "Cảng Sydney",
        items: [
          ["opera", "09:00", "Có tour tham quan bên trong."],
          ["botanic", "11:00", "Đi bộ tới ghế đá Mrs Macquarie."],
          ["rocks", "17:00", "Khu phố cổ, chợ cuối tuần."],
          ["harbour-bridge", "19:00", "Đi bộ qua cầu lúc tối."],
        ],
      },
      {
        notes: "Bờ biển phía đông",
        items: [
          ["bondi", "08:00", "Đi bộ ven biển từ Bondi tới Coogee khoảng 6 km."],
          ["coogee", "12:00", "Ăn trưa và tắm biển."],
        ],
      },
      {
        notes: "Đi phà",
        items: [
          ["taronga", "09:00", "Đi phà từ Circular Quay, cảnh cảng rất đẹp."],
          ["manly", "15:00", "Bãi biển và phố đi bộ."],
          ["darling", "19:00", "Ăn tối ven cảng."],
        ],
      },
      {
        notes: "Blue Mountains",
        items: [["three-sisters", "09:00", "Đi tàu từ ga Central khoảng 2 tiếng."]],
      },
    ],
  },
  {
    slug: "bac-kinh",
    title: "Bắc Kinh và Vạn Lý Trường Thành 4 ngày",
    description:
      "Cố Cung, Vạn Lý Trường Thành Mộ Điền Dục, Thiên Đàn, các ngõ hutong và Di Hòa Viên.",
    destination: "Bắc Kinh",
    coverKey: "great-wall",
    notes:
      "- Mang hộ chiếu khi vào Cố Cung và quảng trường Thiên An Môn.\n- Đặt vé Cố Cung trước vài ngày.\n- Cài sẵn ứng dụng thanh toán và bản đồ dùng được ở Trung Quốc.",
    places: {
      "thien-an-mon": P(
        "Quảng trường Thiên An Môn",
        "Đông Thành, Bắc Kinh",
        "Sightseeing",
        39.90272,
        116.39144,
      ),
      "co-cung": P("Cố Cung", "Đông Thành, Bắc Kinh", "Culture", 39.91728, 116.39077),
      "canh-son": P("Công viên Cảnh Sơn", "Tây Thành, Bắc Kinh", "Nature", 39.92446, 116.3904),
      "mo-dien-duc": P(
        "Vạn Lý Trường Thành Mộ Điền Dục",
        "Hoài Nhu, Bắc Kinh",
        "Sightseeing",
        40.43452,
        116.56058,
      ),
      "thien-dan": P("Thiên Đàn", "Đông Thành, Bắc Kinh", "Culture", 39.87991, 116.40287),
      "ung-hoa-cung": P("Ung Hòa Cung", "Đông Thành, Bắc Kinh", "Culture", 39.94558, 116.411),
      "nam-la-co-hang": P("Ngõ Nam La Cổ Hạng", "Đông Thành, Bắc Kinh", "Food", 39.93577, 116.3969),
      "hau-hai": P("Hồ Hậu Hải", "Tây Thành, Bắc Kinh", "Nature", 39.94078, 116.37965),
      "di-hoa-vien": P("Di Hòa Viên", "Hải Điến, Bắc Kinh", "Culture", 39.9901, 116.26474),
      "khu-798": P("Khu nghệ thuật 798", "Triều Dương, Bắc Kinh", "Museum", 39.98281, 116.49048),
    },
    days: [
      {
        notes: "Trung tâm Bắc Kinh",
        items: [
          ["thien-an-mon", "08:00", "Xếp hàng kiểm tra an ninh."],
          ["co-cung", "09:00", "Cần cả buổi sáng."],
          ["canh-son", "14:00", "Leo đồi nhìn toàn cảnh Cố Cung."],
        ],
      },
      {
        notes: "Vạn Lý Trường Thành",
        items: [["mo-dien-duc", "08:00", "Ít đông hơn Bát Đạt Lĩnh, có máng trượt xuống."]],
      },
      {
        notes: "Đền chùa và hutong",
        items: [
          ["thien-dan", "08:00", "Buổi sáng có người dân tập thái cực quyền."],
          ["ung-hoa-cung", "13:00", "Chùa Lạt Ma lớn nhất Bắc Kinh."],
          ["nam-la-co-hang", "16:00", "Ngõ phố cổ, nhiều quán ăn vặt."],
          ["hau-hai", "19:00", "Hồ và phố bar buổi tối."],
        ],
      },
      {
        notes: "Di Hòa Viên và 798",
        items: [
          ["di-hoa-vien", "09:00", "Đi thuyền trên hồ Côn Minh."],
          ["khu-798", "15:00", "Khu nghệ thuật trong nhà máy cũ."],
        ],
      },
    ],
  },
];
