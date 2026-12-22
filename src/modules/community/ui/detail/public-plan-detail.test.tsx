import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  PublicPlanDetail,
  TripNotes,
  type PublicPlanDetailProps,
} from "@/modules/community/ui/detail/public-plan-detail";
import type { PublicCommentListDto, PublicPlanDetailDto } from "@/modules/community/domain/dto";
import { coverImagePath, getCover } from "@/shared/covers/catalog";
import { destinationCoverSrc } from "@/shared/ui/destination-mark";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { communityMessages } from "@/modules/community/ui/messages";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

function pathOf(image: Element | null | undefined) {
  const src = image?.getAttribute("src");
  return src ? new URL(src, window.location.href).pathname : null;
}

const plan: PublicPlanDetailDto = {
  id: "public-plan-1",
  title: "Four quiet days in Kyoto",
  description: "Temples, gardens and neighborhood walks at an easy pace.",
  destination: "Kyoto, Japan",
  durationDays: 2,
  author: { name: "Ari Traveler" },
  publishedAt: "2027-03-03T08:30:00.000Z",
  coverKey: null,
  coverPhoto: null,
  groupSize: null,
  spend: null,
  photos: [],
  engagement: { likeCount: 0, viewCount: 0, commentCount: 0, cloneCount: 0 },
  likedByMe: null,
  snapshot: {
    schemaVersion: 1,
    places: [
      {
        key: "place_1",
        name: "Fushimi Inari Taisha",
        address: "68 Fukakusa Yabunouchicho, Kyoto",
        latitude: 34.9671,
        longitude: 135.7727,
        category: "Temple",
      },
      {
        key: "place_2",
        name: "Philosopher's Path",
        address: null,
        latitude: 35.0267,
        longitude: 135.7982,
        category: null,
      },
    ],
    days: [
      {
        dayIndex: 1,
        notes: "Start before the morning crowds.",
        items: [
          {
            placeKey: "place_1",
            order: 0,
            startTime: "08:30",
            notes: "Walk through the lower torii gates.",
          },
        ],
      },
      { dayIndex: 2, notes: null, items: [] },
    ],
  },
};

const noComments: PublicCommentListDto = { items: [], nextCursor: null };

function Detail(
  props: Pick<PublicPlanDetailProps, "plan" | "isAuthenticated"> & Partial<PublicPlanDetailProps>,
) {
  return <PublicPlanDetail comments={noComments} viewer={null} {...props} />;
}

describe("PublicPlanDetail", () => {
  it("lists the other plans of the author, and nothing when there are none (plan 41 L11)", () => {
    const { unmount } = render(
      <Detail
        plan={plan}
        isAuthenticated={false}
        moreByAuthor={[{ id: "p 2", title: "Hai ngày Huế", destination: "Huế", durationDays: 2 }]}
      />,
    );
    const section = screen.getByRole("region", { name: `More from ${plan.author.name}` });
    expect(within(section).getByRole("link", { name: /Hai ngày Huế/ })).toHaveAttribute(
      "href",
      "/plans/p%202",
    );
    expect(section).toHaveTextContent("Huế · 2 days");
    unmount();
    render(<Detail plan={plan} isAuthenticated={false} />);
    expect(screen.queryByRole("region", { name: /More from/ })).not.toBeInTheDocument();
  });

  it("shows a 1600 banner with the catalog alt text on top of the header", () => {
    render(<Detail plan={{ ...plan, coverKey: "mountain-temple" }} isAuthenticated={false} />);

    const header = screen.getByRole("banner");
    const banner = header.querySelector("[data-cover-key]") as HTMLElement;
    expect(banner).toHaveAttribute("data-cover-key", "mountain-temple");
    const image = within(header).getByRole("img", { name: getCover("mountain-temple")!.alt });
    expect(pathOf(image)).toBe(coverImagePath("mountain-temple", 1600));
    expect(image).toHaveAttribute("loading", "eager");
    expect(within(header).getByRole("heading", { level: 1, name: plan.title })).toBeVisible();
  });

  it("keeps the banner frame with the marble when the cover file fails to load", () => {
    render(<Detail plan={{ ...plan, coverKey: "mountain-temple" }} isAuthenticated={false} />);
    const banner = screen.getByRole("banner").querySelector("[data-cover-key]") as HTMLElement;
    const frameClasses = banner.className;

    fireEvent.error(banner.querySelector("img")!);

    expect(banner).toHaveAttribute("data-cover-state", "fallback");
    expect(banner.className).toBe(frameClasses);
    expect(banner).toHaveAttribute("aria-hidden", "true");
    expect(pathOf(banner.querySelector("[data-tone] img"))).toBe(
      destinationCoverSrc(plan.destination),
    );
  });

  it("keeps the plain header when the plan has no cover or an unknown key", () => {
    for (const coverKey of [null, "retired-cover"]) {
      const { unmount } = render(<Detail plan={{ ...plan, coverKey }} isAuthenticated={false} />);
      const header = screen.getByRole("banner");
      expect(header.querySelector("[data-cover-state]")).toBeNull();
      expect(within(header).queryByRole("img")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("shows the traveler's photos as a flip-through stack instead of the catalog cover", () => {
    const photos = [
      { url: "https://photos.test/1.webp", width: 1600, height: 1200, caption: "Fushimi at dawn" },
      { url: "https://photos.test/2.webp", width: 1600, height: 1200, caption: null },
    ];
    const { container } = render(
      <Detail
        plan={{ ...plan, coverKey: "mountain-temple", photos, coverPhoto: photos[0]! }}
        isAuthenticated={false}
      />,
    );

    const stack = screen.getByRole("button", { name: "Photo 1 of 2. Show next photo" });
    expect(stack.querySelector("img")?.getAttribute("src")).toContain("1.webp");
    expect(screen.getByText("Fushimi at dawn", { selector: "span:not(.sr-only)" })).toBeVisible();
    expect(container.querySelector("[data-cover-key]")).toBeNull();

    fireEvent.click(stack);
    expect(screen.getByRole("button", { name: "Photo 2 of 2. Show next photo" })).toBeVisible();
  });

  it("shows one photo as a single print, without the stack button", () => {
    const photo = { url: "https://photos.test/1.webp", width: 1600, height: 1200, caption: null };
    render(
      <Detail plan={{ ...plan, photos: [photo], coverPhoto: photo }} isAuthenticated={false} />,
    );

    expect(screen.queryByRole("button", { name: /Show next photo/ })).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Photos of Four quiet days in Kyoto" }),
    ).toBeInTheDocument();
  });

  it("renders allowlisted metadata and a relative-day itinerary", () => {
    render(<Detail plan={plan} isAuthenticated={false} />);

    expect(screen.getByRole("heading", { name: plan.title })).toBeVisible();
    expect(screen.getByText(plan.destination)).toBeVisible();
    expect(screen.getAllByText(plan.author.name)).toHaveLength(2);
    expect(screen.getByTitle(plan.author.name)).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("heading", { name: "Day 1" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Day 2" })).toBeVisible();
    expect(screen.getByText("08:30")).toHaveAttribute("datetime", "08:30");
    expect(screen.getByText("Temple")).toBeVisible();
    expect(screen.getByText("No places shared")).toBeVisible();
  });

  it("renders a read-only map without the OpenStreetMap iframe and linked snapshot places", () => {
    const { container } = render(<Detail plan={plan} isAuthenticated={false} />);

    expect(container.querySelector("iframe")).toBeNull();
    const mappedPlaces = screen.getByRole("list", { name: "Places on the map" });
    expect(within(mappedPlaces).getAllByRole("link")).toHaveLength(2);
    expect(
      within(mappedPlaces).getByRole("link", { name: /Fushimi Inari Taisha/ }),
    ).toHaveAttribute("target", "_blank");
  });

  it("offers anonymous readers a safe login boundary without private workspace controls", () => {
    render(<Detail plan={plan} isAuthenticated={false} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Use this itinerary" })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Fplans%2Fpublic-plan-1",
    );
    // Wave B: public comments are shown, but guests only get a sign-in prompt and a Like link.
    expect(screen.queryByText(/expense|member|realtime|liveblocks/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sign in to like this itinerary/ })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Fplans%2Fpublic-plan-1",
    );
    expect(screen.getByRole("link", { name: "Sign in to comment" })).toBeVisible();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("handles a valid snapshot without mapped places", () => {
    render(
      <Detail
        plan={{
          ...plan,
          durationDays: 1,
          snapshot: {
            schemaVersion: 1,
            places: [],
            days: [{ dayIndex: 1, notes: null, items: [] }],
          },
        }}
        isAuthenticated={false}
      />,
    );

    expect(screen.getByText("No places to show on the map")).toBeVisible();
    // The map's empty state covers it; the separate places grid was removed (UI-01-T9).
    expect(
      screen.queryByRole("heading", { name: "Places in this itinerary" }),
    ).not.toBeInTheDocument();
  });

  it("shows trip notes as a bullet list or plain text, and hides the section when absent (M9-F7)", () => {
    const { unmount } = render(
      <TripNotes notes={"- Bring cash" + String.fromCharCode(10) + "- Book early"} />,
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Bring cash",
      "Book early",
    ]);
    unmount();
    render(<TripNotes notes="Pack light" />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText("Pack light")).toBeVisible();
  });

  it("renders the Trip notes section only when the snapshot has notes", () => {
    const { unmount } = render(<Detail plan={plan} isAuthenticated={false} />);
    expect(screen.queryByRole("heading", { name: "Trip notes" })).not.toBeInTheDocument();
    unmount();
    render(
      <Detail
        plan={{ ...plan, snapshot: { ...plan.snapshot, notes: "Pack light" } }}
        isAuthenticated={false}
      />,
    );
    expect(screen.getByRole("heading", { name: "Trip notes" })).toBeVisible();
    expect(screen.getByText("Pack light")).toBeVisible();
  });
});

describe("PublicPlanDetail group size and spend (Wave I)", () => {
  it("shows only the tier and the daily cost", () => {
    render(
      <Detail
        plan={{
          ...plan,
          groupSize: 4,
          spend: { tier: "HIGH", currency: "VND", total: "18400000", perPersonPerDay: "2600000" },
        }}
        isAuthenticated={false}
      />,
    );
    const facts = within(screen.getByRole("list", { name: "Itinerary facts" }));
    expect(facts.getByText("Group of 4")).toBeVisible();
    const cost = within(screen.getByRole("region", { name: "Trip cost" }));
    expect(cost.getByText("₫2.6M/person/day")).toBeVisible();
    expect(cost.getByText("Premium")).toBeVisible();
    expect(cost.queryByText(/Group total|expenses/)).not.toBeInTheDocument();
  });

  it("shows no tier for a currency without a rate", () => {
    render(
      <Detail
        plan={{
          ...plan,
          groupSize: 1,
          spend: { tier: null, currency: "CHF", total: "900.00", perPersonPerDay: "450.00" },
        }}
        isAuthenticated={false}
      />,
    );
    const cost = within(screen.getByRole("region", { name: "Trip cost" }));
    expect(cost.getByText(/^CHF\s450\/person\/day$/)).toBeVisible();
    expect(cost.queryByText(/Budget|Mid-range|Premium/)).not.toBeInTheDocument();
  });

  it("adds nothing for a plan without group size or spend", () => {
    render(<Detail plan={plan} isAuthenticated={false} />);
    const facts = within(screen.getByRole("list", { name: "Itinerary facts" }));
    expect(facts.getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("PublicPlanDetail in Vietnamese (Wave J)", () => {
  it("translates the header facts, the snapshot and the map; user content stays as written", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <Detail
          locale="vi"
          plan={{
            ...plan,
            author: { name: "Ari Nguyễn" },
            groupSize: 4,
            spend: { tier: "LOW", currency: "VND", total: "18400000", perPersonPerDay: "1234567" },
          }}
          isAuthenticated={false}
        />
      </LocaleProvider>,
    );

    expect(screen.getByRole("link", { name: "Quay lại Khám phá" })).toHaveAttribute(
      "href",
      "/discover",
    );
    const facts = screen.getByRole("list", { name: "Thông tin lịch trình" });
    expect(within(facts).getByText("2 ngày")).toBeVisible();
    expect(within(facts).getByText("1 điểm dừng")).toBeVisible();
    expect(within(facts).getByText("Nhóm 4 người")).toBeVisible();
    const cost = within(screen.getByRole("region", { name: "Chi phí chuyến đi" }));
    expect(cost.getByText("1,2tr/ng")).toBeVisible();
    expect(cost.getByText("Tiết kiệm")).toBeVisible();
    expect(screen.getByRole("link", { name: "Dùng lịch trình này" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Từng ngày" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Ngày 1" })).toBeVisible();
    expect(screen.getByText("Chưa có địa điểm nào")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Bản đồ" })).toBeVisible();
    expect(screen.getByRole("list", { name: "Các địa điểm trên bản đồ" })).toBeVisible();
    expect(screen.getByText("Start before the morning crowds.")).toBeVisible();
    expect(findEnglishLeft(container, [detailMessages, communityMessages])).toEqual([]);
  });
});
