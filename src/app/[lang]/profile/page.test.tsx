import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const {
  requireCurrentUser,
  listTripsForUser,
  getOwnBankAccount,
  getAccountDeletionPreview,
  isAdmin,
} = vi.hoisted(() => ({
  requireCurrentUser: vi.fn(),
  isAdmin: vi.fn(async () => false),
  listTripsForUser: vi.fn(),
  getOwnBankAccount: vi.fn(async () => null),
  getAccountDeletionPreview: vi.fn(async () => ({
    deletedTrips: [],
    transferredTrips: [],
    leftTripCount: 0,
    publishedPlanCount: 0,
  })),
}));

vi.mock("@/modules/identity/session", () => ({ requireCurrentUser }));
vi.mock("@/modules/trips/server", () => ({ listTripsForUser }));
vi.mock("@/modules/community/server", () => ({
  listSavedPublicPlans: async () => [
    {
      id: "pp1",
      title: "Ba ngày ở Hội An",
      destination: "Hội An",
      durationDays: 3,
      coverKey: null,
      authorName: "Lan",
      savedAt: "2026-12-20T00:00:00.000Z",
    },
  ],
}));
vi.mock("@/modules/identity/server", () => ({
  getOwnBankAccount,
  getAccountDeletionPreview,
  isAdmin,
  getPushConfig: () => ({ publicKey: null }),
}));
vi.mock("@/modules/identity/ui/account-controls", () => ({
  SignOutButton: () => null,
  ThemeControl: () => null,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/profile" }));

import ProfilePage, { generateMetadata } from "@/app/[lang]/profile/page";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

describe("ProfilePage", () => {
  it("reads the account name once next to its avatar", async () => {
    requireCurrentUser.mockResolvedValue({
      id: "user-1",
      name: "Linh",
      email: "linh@example.com",
      image: null,
    });
    listTripsForUser.mockResolvedValue([{ id: "trip-1" }, { id: "trip-2" }]);

    render(await ProfilePage({ params: Promise.resolve({ lang: "en" }) }));

    const main = screen.getByRole("main");
    expect(within(main).getByText("Linh", { selector: "p" })).toBeVisible();
    expect(within(main).getByTitle("Linh")).toHaveAttribute("aria-hidden", "true");
    expect(listTripsForUser).toHaveBeenCalledWith("user-1");
    expect(within(main).getByText("trips planned")).toBeVisible();
    expect(getOwnBankAccount).toHaveBeenCalledWith("user-1");
    expect(within(main).getByRole("heading", { name: "Payee account" })).toBeVisible();
    const saved = within(main).getByRole("link", { name: /Ba ngày ở Hội An/ });
    expect(saved).toHaveAttribute("href", "/plans/pp1");
    expect(saved).toHaveTextContent("Hội An · 3 days · by Lan");
    expect(within(main).queryByRole("heading", { name: "Admin" })).toBeNull();
  });

  it("links an admin to the report queue (plan 41 L14b)", async () => {
    requireCurrentUser.mockResolvedValue({
      id: "user-1",
      name: "Linh",
      email: "linh@example.com",
      image: null,
    });
    listTripsForUser.mockResolvedValue([]);
    isAdmin.mockResolvedValueOnce(true);

    render(await ProfilePage({ params: Promise.resolve({ lang: "en" }) }));

    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { name: "Admin" })).toBeVisible();
    expect(within(main).getByRole("link", { name: "Review reports" })).toHaveAttribute(
      "href",
      "/admin/reports",
    );
  });

  it("is Vietnamese under the vi locale (plan 39 §4.4, WJ-J2)", async () => {
    requireCurrentUser.mockResolvedValue({
      id: "user-1",
      name: null,
      email: "linh@example.com",
      image: null,
    });
    listTripsForUser.mockResolvedValue([{ id: "trip-1" }]);
    const params = Promise.resolve({ lang: "vi" });

    expect((await generateMetadata({ params })).title).toBe("Hồ sơ · TripShare");
    render(<LocaleProvider locale="vi">{await ProfilePage({ params })}</LocaleProvider>);

    const main = screen.getByRole("main");
    expect(within(main).getByRole("heading", { level: 1 })).toHaveTextContent("Hồ sơ của bạn");
    expect(within(main).getByRole("region", { name: "Thông tin cá nhân" })).toBeInTheDocument();
    expect(within(main).getByText("Du khách", { selector: "p" })).toBeVisible();
    expect(within(main).getByText("Hành khách")).toBeVisible();
    expect(within(main).getByText("chuyến đi đã lên kế hoạch")).toBeVisible();
    expect(within(main).getByRole("link", { name: "Mở Chuyến đi của tôi →" })).toBeVisible();
    expect(within(main).getByRole("heading", { name: "Giao diện" })).toBeVisible();
    expect(within(main).getByRole("heading", { name: "Tài khoản" })).toBeVisible();
    expect(within(main).getByText("Đăng xuất trên thiết bị này")).toBeVisible();
    expect(main.textContent).not.toMatch(
      /\b(Your|profile|Passenger|trips?|planned|Open|Appearance|Saved|Account|Sign|Traveler)\b/,
    );
  });
});
