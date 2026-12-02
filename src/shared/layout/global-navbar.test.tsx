import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetViewerSession } from "@/modules/identity/ui/viewer";
import { LocaleProvider } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";

const usePathname = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => usePathname(),
}));

describe("GlobalNavbar", () => {
  beforeEach(() => {
    usePathname.mockReturnValue("/trips/japan-spring-2027");
    resetViewerSession();
    document.cookie = "ts_signed_in=; Path=/; Max-Age=0";
  });

  it("uses one shared set of real global destinations on Trip Overview", () => {
    render(<GlobalNavbar user={{ name: "Hoang Nguyen" }} />);

    const desktop = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(desktop).getByRole("link", { name: "Explore" })).toHaveAttribute(
      "href",
      "/discover",
    );
    expect(within(desktop).getByRole("link", { name: "My Trips" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const expenseTab = within(desktop).getByRole("button", { name: "Expenses" });
    expect(expenseTab).not.toHaveAttribute("aria-current");
    expect(expenseTab).toHaveClass("min-h-11", "rounded-control");
    expect(expenseTab).not.toHaveClass("bg-transparent");
    expect(desktop).not.toHaveTextContent("Dashboard");
    expect(desktop).not.toHaveTextContent("Overview");
    expect(desktop).not.toHaveTextContent("Archive");
    const createLink = screen.getByRole("link", { name: "New Trip" });
    expect(createLink).toHaveAttribute("href", "/trips/new");
    expect(desktop).not.toContainElement(createLink);
    expect(desktop.nextElementSibling).toBe(createLink);
    expect(createLink).toHaveClass("bg-primary-fill", "text-primary-foreground");
    expect(within(desktop).getByRole("link", { name: "My Trips" })).toHaveClass("decoration-stamp");
    expect(within(desktop).getByRole("link", { name: "Explore" })).not.toHaveClass(
      "decoration-stamp",
    );
    expect(screen.getAllByRole("link", { name: /open hoang nguyen's profile/i })).toHaveLength(2);
  });

  it("marks Expenses, not My Trips, current on a trip's Expenses tab, even with a legacy activeHref", () => {
    usePathname.mockReturnValue("/trips/japan-spring-2027/expenses");
    render(<GlobalNavbar activeHref="/trips/japan-spring-2027" />);

    const desktop = screen.getByRole("navigation", { name: "Main navigation" });
    const expenses = within(desktop).getByRole("button", { name: "Expenses" });
    expect(expenses).toHaveAttribute("aria-current", "page");
    expect(expenses).toHaveClass("decoration-stamp");
    expect(within(desktop).getByRole("link", { name: "My Trips" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktop).getByRole("link", { name: "My Trips" })).not.toHaveClass(
      "decoration-stamp",
    );
    expect(within(desktop).getByRole("link", { name: "Explore" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it.each(["/trips/japan-spring-2027", "/trips/japan-spring-2027/plan", "/trips", "/discover"])(
    "does not mark Expenses current on %s",
    (path) => {
      usePathname.mockReturnValue(path);
      render(<GlobalNavbar />);

      const desktop = screen.getByRole("navigation", { name: "Main navigation" });
      expect(within(desktop).getByRole("button", { name: "Expenses" })).not.toHaveAttribute(
        "aria-current",
      );
    },
  );

  it("treats only the trip's expenses route as Expenses, not a look-alike path", () => {
    usePathname.mockReturnValue("/trips/japan-spring-2027/expensesx");
    render(<GlobalNavbar />);

    const desktop = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(desktop).getByRole("button", { name: "Expenses" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktop).getByRole("link", { name: "My Trips" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it.each([
    ["/discover", "Explore"],
    ["/plans/public-plan-1", "Explore"],
    ["/trips", "My Trips"],
    ["/trips/new", "My Trips"],
    ["/trips/japan-spring-2027", "My Trips"],
    ["/trips/japan-spring-2027/plan", "My Trips"],
    ["/trips/japan-spring-2027/members", "My Trips"],
  ])("marks %s under %s", (path, currentLabel) => {
    usePathname.mockReturnValue(path);
    render(<GlobalNavbar />);
    expect(
      within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", {
        name: currentLabel,
      }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("keeps a neutral account link for a signed-in visitor on routes that do not supply user props", () => {
    usePathname.mockReturnValue("/discover");
    document.cookie = "ts_signed_in=1; Path=/";
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    render(<GlobalNavbar />);
    expect(screen.getAllByRole("link", { name: "Account" })).toHaveLength(2);
    for (const link of screen.getAllByRole("link", { name: "Account" })) {
      expect(link).toHaveAttribute("href", "/profile");
    }
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("shows a labelled Sign in button to a visitor who is not signed in, back to the same page", async () => {
    usePathname.mockReturnValue("/discover");
    document.cookie = "ts_signed_in=; Path=/; Max-Age=0";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ user: null }) }),
    );
    render(<GlobalNavbar />);

    const links = await screen.findAllByRole("link", { name: "Sign in" });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "/login?callbackUrl=%2Fdiscover");
    }
    expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
  });

  it("offers Sign in in the mobile menu and Vietnamese labels it Đăng nhập", async () => {
    usePathname.mockReturnValue("/discover");
    document.cookie = "ts_signed_in=; Path=/; Max-Age=0";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ user: null }) }),
    );
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="vi">
        <GlobalNavbar />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Mở menu điều hướng" }));
    const mobileNav = screen.getByRole("navigation", { name: "Điều hướng trên di động" });
    expect(within(mobileNav).getByRole("link", { name: "Đăng nhập" })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Fdiscover",
    );
    expect(screen.queryByRole("link", { name: "Tài khoản" })).not.toBeInTheDocument();
  });

  it("marks the mobile Expenses picker current, and not My Trips, on a trip's Expenses tab", async () => {
    usePathname.mockReturnValue("/trips/japan-spring-2027/expenses");
    const user = userEvent.setup();
    render(<GlobalNavbar />);

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobileNav).getByRole("button", { name: "Expenses" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileNav).getByRole("link", { name: "My Trips" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("keeps Expenses inside the mobile Sheet instead of opening a nested dialog", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [{ id: "trip-a", name: "Hà Giang", destination: "Hà Giang" }],
      }),
    );
    render(<GlobalNavbar />);

    const menuTrigger = screen.getByRole("button", { name: "Open navigation menu" });
    await user.click(menuTrigger);
    const mobileMenu = screen.getByRole("dialog", { name: "TripShare navigation" });
    const mobileNav = within(mobileMenu).getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobileNav).getByRole("link", { name: "My Trips" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const mobileCreateLink = within(mobileNav).getByRole("link", { name: "New Trip" });
    expect(mobileCreateLink).toHaveAttribute("href", "/trips/new");
    expect(mobileCreateLink).toHaveClass("bg-primary-fill");
    const mobileExpenses = within(mobileNav).getByRole("button", { name: "Expenses" });
    expect(mobileExpenses).not.toHaveAttribute("aria-current");
    await user.click(mobileExpenses);
    expect(mobileExpenses).toHaveAttribute("aria-expanded", "true");
    expect(mobileExpenses).not.toHaveAttribute("aria-current");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    const tripLink = await within(mobileNav).findByRole("link", { name: /Hà Giang/ });
    await user.tab();
    expect(tripLink).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuTrigger).toHaveFocus();
    vi.unstubAllGlobals();
  });
});

describe("GlobalNavbar in Vietnamese and on prerendered pages (plan 39)", () => {
  beforeEach(() => {
    usePathname.mockReturnValue("/trips");
  });

  it("marks the right item when usePathname returns the rewritten /en or /vi path", () => {
    usePathname.mockReturnValue("/en/trips/japan-spring-2027/expenses");
    render(<GlobalNavbar />);
    const desktop = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(desktop).getByRole("button", { name: "Expenses" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktop).getByRole("link", { name: "My Trips" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("puts a public plan under Explore with a locale prefix", () => {
    usePathname.mockReturnValue("/vi/plans/m8-pagination-19");
    render(<GlobalNavbar />);
    const desktop = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(desktop).getByRole("link", { name: "Explore" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("places the language toggle left of the account avatar", () => {
    render(<GlobalNavbar user={{ name: "Hoang Nguyen" }} />);
    const toggle = screen.getByRole("radiogroup", { name: "Language" });
    const avatars = screen.getAllByRole("link", { name: /open hoang nguyen's profile/i });
    const desktopAvatar = avatars.find((link) =>
      toggle.parentElement?.parentElement?.contains(link),
    );
    expect(desktopAvatar).toBeDefined();
    expect(
      toggle.compareDocumentPosition(desktopAvatar as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("renders every navbar label in Vietnamese, with the language row in the mobile sheet", async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="vi">
        <GlobalNavbar user={{ name: "Hoang Nguyen" }} />
      </LocaleProvider>,
    );
    const desktop = screen.getByRole("navigation", { name: "Điều hướng chính" });
    expect(within(desktop).getByRole("link", { name: "Khám phá" })).toBeInTheDocument();
    expect(within(desktop).getByRole("link", { name: "Chuyến đi của tôi" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktop).getByRole("button", { name: "Chi tiêu" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tạo chuyến đi" })).toHaveAttribute(
      "href",
      "/trips/new",
    );
    expect(screen.getByRole("link", { name: "TripShare — Chuyến đi của tôi" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Mở hồ sơ của Hoang Nguyen" })).toHaveLength(2);
    expect(screen.getByRole("radiogroup", { name: "Ngôn ngữ" })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Explore|My Trips|New Trip|Expenses/);

    await user.click(screen.getByRole("button", { name: "Mở menu điều hướng" }));
    const sheet = screen.getByRole("dialog", { name: "Điều hướng TripShare" });
    expect(
      within(sheet).getByRole("navigation", { name: "Điều hướng trên di động" }),
    ).toBeVisible();
    expect(within(sheet).getByRole("link", { name: "Tài khoản" })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Đóng bảng" })).toBeInTheDocument();
    const sheetToggle = within(sheet).getByRole("radiogroup", { name: "Ngôn ngữ" });
    expect(within(sheetToggle).getByRole("radio", { name: "Tiếng Việt" })).toHaveClass("min-h-11");
    expect(sheet).toHaveTextContent("Language / Ngôn ngữ");
    expect(within(sheet).queryByText(/Explore|My Trips|New Trip|Account/)).toBeNull();
  });
});
