import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { requireCurrentUser, getTripForUser, listTripMembers, loadTripWorkspaceCounts } = vi.hoisted(
  () => ({
    requireCurrentUser: vi.fn(),
    getTripForUser: vi.fn(),
    listTripMembers: vi.fn(),
    loadTripWorkspaceCounts: vi.fn(),
  }),
);

vi.mock("@/modules/identity/session", () => ({ requireCurrentUser }));
vi.mock("@/modules/trips/server", () => ({ getTripForUser, listTripMembers }));
vi.mock("@/app/trips/[tripId]/_components/workspace/workspace-counts", () => ({
  loadTripWorkspaceCounts,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/trips/trip-1/members",
}));

import TripMembersPage from "@/app/trips/[tripId]/members/page";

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

    render(await TripMembersPage({ params: Promise.resolve({ tripId: "trip-1" }) }));

    expect(
      screen.getByRole("heading", { level: 2, name: "1 person on this trip" }),
    ).toBeInTheDocument();
    const member = screen.getByRole("heading", { level: 3, name: "Linh" }).closest("li");
    expect(member).not.toBeNull();
    expect(member!.querySelector('[title="Linh"]')).toHaveAttribute("aria-hidden", "true");
  });
});
