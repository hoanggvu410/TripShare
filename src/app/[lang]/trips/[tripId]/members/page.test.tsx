import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireCurrentUser,
  getTripForUser,
  listTripMembers,
  loadTripWorkspaceCounts,
  getSettlement,
} = vi.hoisted(() => ({
  requireCurrentUser: vi.fn(),
  getTripForUser: vi.fn(),
  listTripMembers: vi.fn(),
  loadTripWorkspaceCounts: vi.fn(),
  getSettlement: vi.fn(),
}));

vi.mock("@/modules/identity/session", () => ({ requireCurrentUser }));
vi.mock("@/modules/trips/server", () => ({ getTripForUser, listTripMembers }));
vi.mock("@/modules/expenses/server", () => ({ getSettlement }));
vi.mock("@/app/[lang]/trips/[tripId]/_components/workspace/workspace-counts", () => ({
  loadTripWorkspaceCounts,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/trips/trip-1/members",
}));

import TripMembersPage from "@/app/[lang]/trips/[tripId]/members/page";

const trip = {
  id: "trip-1",
  name: "Đà Nẵng Coastal Week",
  description: null,
  destination: "Đà Nẵng",
  startDate: "2026-11-12",
  endDate: "2026-11-15",
  currency: "VND",
  planMode: "EDIT",
  createdBy: "user-1",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  currentUserRole: "OWNER",
  attribution: null,
};
const member = (userId: string, name: string, role: "OWNER" | "MEMBER") => ({
  userId,
  nickname: null,
  role,
  joinedAt: "2026-10-01T00:00:00.000Z",
  name,
  image: null,
});
const settlement = (balances: { userId: string; balance: string }[]) => ({
  currency: "VND",
  balances,
  transfers: [],
  payments: [],
  reduction: { directCount: 0, simplifiedCount: 0 },
});

beforeEach(() => {
  getSettlement.mockReset();
  getSettlement.mockResolvedValue(settlement([]));
});

describe("TripMembersPage", () => {
  it("counts a solo trip in the singular and reads the member name once", async () => {
    requireCurrentUser.mockResolvedValue({
      id: "user-1",
      name: "Linh",
      email: "linh@example.com",
      image: null,
    });
    getTripForUser.mockResolvedValue({
      id: "trip-1",
      name: "Đà Nẵng Coastal Week",
      description: null,
      destination: "Đà Nẵng",
      startDate: "2026-11-12",
      endDate: "2026-11-15",
      currency: "VND",
      planMode: "EDIT",
      createdBy: "user-1",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      currentUserRole: "OWNER",
      attribution: null,
    });
    listTripMembers.mockResolvedValue([
      {
        userId: "user-1",
        nickname: null,
        role: "OWNER",
        joinedAt: "2026-10-01T00:00:00.000Z",
        name: "Linh",
        image: null,
      },
    ]);
    loadTripWorkspaceCounts.mockResolvedValue({ placeCount: 0, expenseCount: 0, memberCount: 1 });

    render(await TripMembersPage({ params: Promise.resolve({ lang: "en", tripId: "trip-1" }) }));

    expect(
      screen.getByRole("heading", { level: 2, name: "1 person on this trip" }),
    ).toBeInTheDocument();
    const member = screen.getByRole("heading", { level: 3, name: "Linh" }).closest("li");
    expect(member).not.toBeNull();
    expect(member!.querySelector('[title="Linh"]')).toHaveAttribute("aria-hidden", "true");
  });

  it("passes each member's balance to the remove dialog (plan 37 H-D1)", async () => {
    requireCurrentUser.mockResolvedValue({ id: "user-1", name: "Linh", email: "l@x", image: null });
    getTripForUser.mockResolvedValue(trip);
    listTripMembers.mockResolvedValue([
      member("user-1", "Linh", "OWNER"),
      member("user-2", "Mai", "MEMBER"),
      member("user-3", "Bao", "MEMBER"),
    ]);
    loadTripWorkspaceCounts.mockResolvedValue({ placeCount: 0, expenseCount: 1, memberCount: 3 });
    getSettlement.mockResolvedValue(
      settlement([
        { userId: "user-1", balance: "300000" },
        { userId: "user-2", balance: "-300000" },
        { userId: "user-3", balance: "0" },
      ]),
    );
    const user = userEvent.setup();

    render(await TripMembersPage({ params: Promise.resolve({ lang: "en", tripId: "trip-1" }) }));
    expect(getSettlement).toHaveBeenCalledWith("user-1", "trip-1");

    await user.click(screen.getByRole("button", { name: "Remove Mai from the trip" }));
    const mai = screen.getByRole("dialog", { name: "Remove Mai from the trip?" });
    expect(mai).toHaveTextContent(/Mai still owes 300,000\s₫\./);
    expect(within(mai).getByRole("button", { name: "Remove anyway" })).toBeVisible();
    await user.click(within(mai).getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Remove Bao from the trip" }));
    const bao = screen.getByRole("dialog", { name: "Remove Bao from the trip?" });
    expect(bao).not.toHaveTextContent(/Settle up/);
    expect(within(bao).getByRole("button", { name: "Remove member" })).toBeVisible();
  });

  it("gives a member their own balance on Leave and skips an unsupported currency", async () => {
    requireCurrentUser.mockResolvedValue({ id: "user-2", name: "Mai", email: "m@x", image: null });
    getTripForUser.mockResolvedValue({ ...trip, currentUserRole: "MEMBER" });
    listTripMembers.mockResolvedValue([
      member("user-1", "Linh", "OWNER"),
      member("user-2", "Mai", "MEMBER"),
    ]);
    loadTripWorkspaceCounts.mockResolvedValue({ placeCount: 0, expenseCount: 1, memberCount: 2 });
    getSettlement.mockResolvedValue(settlement([{ userId: "user-2", balance: "-150000" }]));
    const user = userEvent.setup();

    const { unmount } = render(
      await TripMembersPage({ params: Promise.resolve({ lang: "en", tripId: "trip-1" }) }),
    );
    await user.click(screen.getByRole("button", { name: "Leave trip" }));
    expect(screen.getByRole("dialog", { name: "Leave this trip?" })).toHaveTextContent(
      /You still owe 150,000\s₫\./,
    );
    unmount();

    getSettlement.mockClear();
    getTripForUser.mockResolvedValue({ ...trip, currency: "XYZ", currentUserRole: "MEMBER" });
    render(await TripMembersPage({ params: Promise.resolve({ lang: "en", tripId: "trip-1" }) }));
    expect(getSettlement).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Leave trip" }));
    expect(screen.getByRole("dialog", { name: "Leave this trip?" })).not.toHaveTextContent(
      /Settle up/,
    );
  });
});
