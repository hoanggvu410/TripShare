// @vitest-environment node
// Plan 39 J-D3: the landing page is static per `[lang]`; it reads the locale from params only.
import { describe, expect, it } from "vitest";

import LandingDefault from "@/app/[lang]/(landing)/default";
import HomePage, { generateMetadata } from "@/app/[lang]/(landing)/page";

describe("/ (landing) per locale (Wave J)", () => {
  it("writes the metadata in the page's language", async () => {
    expect(await generateMetadata({ params: Promise.resolve({ lang: "vi" }) })).toEqual({
      title: "TripShare · Cùng nhau lên kế hoạch chuyến đi",
      description:
        "Lên lộ trình, ghi lại hóa đơn và thanh toán với bạn bè, tất cả trong một chuyến đi chung.",
    });
    expect(await generateMetadata({ params: Promise.resolve({ lang: "en" }) })).toEqual({
      title: "TripShare · Plan trips together",
      description:
        "Plan the route, log the bills and settle up with your friends, all in one shared trip.",
    });
  });

  it("hands the [lang] param to the landing page, also from the slot default", async () => {
    const page = await HomePage({ params: Promise.resolve({ lang: "vi" }) });
    expect(page.props.locale).toBe("vi");
    const fallback = await LandingDefault({ params: Promise.resolve({ lang: "fr" }) });
    expect(fallback.props.locale).toBe("en");
  });
});
