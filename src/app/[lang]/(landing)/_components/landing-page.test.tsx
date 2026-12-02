import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  LANDING_CREDITS,
  LANDING_DESTINATIONS,
} from "@/app/[lang]/(landing)/_components/landing-data";
import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { resetViewerSession } from "@/modules/identity/ui/viewer";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { landingMessages } from "@/app/[lang]/(landing)/_components/messages";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

describe("LandingPage", () => {
  it("has one h1 and sends sign-in and sign-up to the auth routes the popup intercepts", () => {
    render(<LandingPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Where to next, together?" }),
    ).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Sign in" })) {
      expect(link).toHaveAttribute("href", "/login");
    }
    for (const link of screen.getAllByRole("link", { name: "Start a trip" })) {
      expect(link).toHaveAttribute("href", "/register");
    }
    for (const heading of ["Day one, on one board.", "One receipt for the whole trip."]) {
      expect(screen.getByRole("heading", { level: 2, name: heading })).toBeInTheDocument();
    }
  });

  it("switches the ticket and the departure board to the picked destination", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);
    const board = screen.getByRole("region", { name: "Day one, on one board." });
    const [first, second] = LANDING_DESTINATIONS;

    expect(screen.getByRole("button", { name: first.name })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(board).getByText(first.stops[0].place)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: second.name }));
    expect(screen.getByRole("button", { name: second.name })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // The ticket photo follows the pick (the first destination has no postcard of its own).
    expect(screen.queryByRole("img", { name: first.alt })).not.toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: second.alt }).length).toBeGreaterThan(0);
    expect(within(board).getByText(second.stops[0].place)).toBeInTheDocument();
    expect(within(board).queryByText(first.stops[0].place)).not.toBeInTheDocument();
  });

  it("keeps crew and nights inside their limits", async () => {
    const user = userEvent.setup();
    render(<LandingPage />);
    const fewer = screen.getByRole("button", { name: "One fewer friend" });
    await user.click(fewer);
    await user.click(fewer);
    expect(fewer).toBeDisabled();
    expect(screen.getByText(/· 2 friends ·/)).toBeInTheDocument();

    const nightsDown = screen.getByRole("button", { name: "One fewer night" });
    await user.click(nightsDown);
    await user.click(nightsDown);
    expect(nightsDown).toBeDisabled();
    expect(screen.getByText(/· 1 night$/)).toBeInTheDocument();
  });

  it("credits every landing picture with its licence", () => {
    render(<LandingPage />);
    for (const credit of LANDING_CREDITS) {
      expect(screen.getByRole("link", { name: `“${credit.title}”` })).toHaveAttribute(
        "href",
        credit.source,
      );
    }
  });
});

describe("LandingPage for a signed-in visitor (plan 36 G-D5)", () => {
  it("shows My Trips from the hint cookie, before the session answers", () => {
    document.cookie = "ts_signed_in=1; Path=/";
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    try {
      render(<LandingPage />);
      expect(screen.getAllByRole("link", { name: "My Trips" })[0]).toHaveAttribute(
        "href",
        "/trips",
      );
      for (const link of screen.getAllByRole("link", { name: "Go to My Trips" })) {
        expect(link).toHaveAttribute("href", "/trips");
      }
      expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    } finally {
      document.cookie = "ts_signed_in=; Path=/; Max-Age=0";
      vi.unstubAllGlobals();
      resetViewerSession();
    }
  });
});

describe("LandingPage in Vietnamese (Wave J)", () => {
  it("translates the page words and image descriptions; sample trips stay as written", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <LocaleProvider locale="vi">
        <LandingPage locale="vi" />
      </LocaleProvider>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Đi đâu tiếp, cùng nhau?" }),
    ).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Đăng nhập" })) {
      expect(link).toHaveAttribute("href", "/login");
    }
    for (const link of screen.getAllByRole("link", { name: "Bắt đầu chuyến đi" })) {
      expect(link).toHaveAttribute("href", "/register");
    }
    expect(screen.getByRole("link", { name: "Tôi đã có tài khoản" })).toHaveAttribute(
      "href",
      "/login",
    );
    for (const heading of ["Ngày 1, trên một bảng.", "Một hóa đơn cho cả chuyến đi."]) {
      expect(screen.getByRole("heading", { level: 2, name: heading })).toBeInTheDocument();
    }
    expect(screen.getByText("Trang trả Minh")).toBeInTheDocument();
    expect(screen.getByText("3 ngày · 4 người bạn · 12 điểm dừng")).toBeInTheDocument();
    expect(screen.getAllByText("Dùng lịch trình này")).toHaveLength(3);
    expect(
      screen.getByRole("img", { name: "Nhà ga Đà Lạt màu vàng dưới bầu trời xanh" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Số người" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thêm một người" })).toBeInTheDocument();
    // Sample content is not translated.
    expect(screen.getByText("Đà Lạt by train")).toBeInTheDocument();
    expect(findEnglishLeft(container, [landingMessages])).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Hội An" }));
    // The ticket photo and the Hội An postcard share the picture and its description.
    expect(
      screen.getAllByRole("img", { name: "Các xưởng đèn lồng sáng đèn về đêm ở Hội An" }),
    ).toHaveLength(2);
  });

  it("keeps the English page byte for byte without a locale", () => {
    render(<LandingPage />);
    expect(screen.getByText("Trang pays Minh")).toBeInTheDocument();
    expect(screen.getByText("3 days · 4 friends · 12 stops")).toBeInTheDocument();
    expect(screen.getByText("Total · 680.000 ₫ each")).toBeInTheDocument();
  });
});
