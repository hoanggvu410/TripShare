import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EngagementStats } from "@/modules/community/ui/engagement/engagement-stats";
import { engagementMessages } from "@/modules/community/ui/engagement/messages";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const engagement = { likeCount: 0, viewCount: 1200, commentCount: 0, cloneCount: 1 };

describe("EngagementStats", () => {
  it("keeps the English counts", () => {
    render(<EngagementStats engagement={engagement} />);
    const stats = screen.getByRole("list", { name: "Itinerary stats" });
    expect(stats).toHaveTextContent("1200 views");
    expect(stats).toHaveTextContent("1.2K views");
    expect(stats).toHaveTextContent("1 clone");
  });

  it("translates the counts in Vietnamese (Wave J)", () => {
    const { container } = render(
      <LocaleProvider locale="vi">
        <EngagementStats engagement={engagement} />
      </LocaleProvider>,
    );
    const stats = screen.getByRole("list", { name: "Số liệu lịch trình" });
    expect(stats).toHaveTextContent("1200 lượt xem");
    expect(stats).toHaveTextContent(/1,2\sN lượt xem/);
    expect(stats).toHaveTextContent("1 lượt dùng");
    expect(findEnglishLeft(container, [engagementMessages], ["views", "clone"])).toEqual([]);
  });
});
