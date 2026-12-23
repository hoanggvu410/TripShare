import { render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/[lang]/trips/[tripId]/_components/overview/trip-overview-map", () => ({
  TripOverviewMap: () => <div data-testid="overview-map" />,
}));

import { TripOverviewBento } from "@/app/[lang]/trips/[tripId]/_components/overview/trip-overview-bento";

type Props = ComponentProps<typeof TripOverviewBento>;

const trip: Props["trip"] = {
  id: "trip-1",
  name: "Hành trình rất dài qua nhiều thành phố của cả nhóm",
  description: null,
  destination: "Đà Nẵng",
  startDate: "2026-11-12",
  endDate: "2026-11-15",
  currency: "VND",
  planMode: "VIEW",
  coverKey: null,
  coverPhoto: null,
  createdBy: "user-1",
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-01T00:00:00Z",
  currentUserRole: "MEMBER",
  attribution: null,
};

const props: Props = {
  trip,
  members: [
    {
      userId: "user-1",
      nickname: null,
      role: "MEMBER",
      joinedAt: "2026-10-01T00:00:00Z",
      name: "Lan",
      image: null,
    },
  ],
  itinerary: { tripId: trip.id, planMode: "VIEW", days: [] },
  places: [],
  expenses: [],
  today: "2026-10-12",
  userName: "Lan",
  routeBase: "/trips/trip-1",
};

describe("Trip Overview bento states", () => {
  it("renders honest empty cards and retains Plan, Expenses, Members links", () => {
    render(<TripOverviewBento {...props} />);
    expect(screen.getAllByText("No expenses yet")).toHaveLength(2);
    expect(screen.getByText("No destinations yet")).toBeInTheDocument();
    expect(screen.getByText("No activities yet")).toBeInTheDocument();
    const itineraryCard = screen
      .getByRole("heading", { name: "Days & activities" })
      .closest("article");
    expect(itineraryCard).not.toBeNull();
    expect(within(itineraryCard!).getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /View members/ })).toHaveAttribute(
      "href",
      "/trips/trip-1/members",
    );
    expect(screen.getAllByRole("link", { name: /plan/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /expenses/i }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/budget|readiness|packing/i)).not.toBeInTheDocument();
  });

  it("shows the current trip day while the trip is ongoing", () => {
    render(<TripOverviewBento {...props} today="2026-11-13" />);
    const timeline = screen
      .getByRole("heading", { name: "You are on the road" })
      .closest("article");
    expect(timeline).not.toBeNull();
    expect(screen.getByTestId("trip-countdown")).toHaveTextContent(/Day 2\s*of 4/);
    expect(timeline!).toHaveTextContent("Started 12 Nov 2026");
  });

  it("counts the group in words and announces each member name once", () => {
    const members = ["Lan", "Minh", "Hoa", "Tuấn", "Vy", "Phúc"].map((name, index) => ({
      ...props.members[0],
      userId: `user-${index + 1}`,
      name,
    }));
    render(<TripOverviewBento {...props} members={members} />);

    expect(screen.getByText("6 people on this trip")).toBeInTheDocument();
    expect(screen.getByText("And 1 more member")).toBeInTheDocument();
    const groupCard = screen.getByRole("heading", { name: "Your group" }).closest("article")!;
    const avatars = groupCard.querySelectorAll("[title]");
    expect(avatars).toHaveLength(5);
    avatars.forEach((avatar) => expect(avatar).toHaveAttribute("aria-hidden", "true"));
  });

  it("names a single spending category in the singular", () => {
    const expense: NonNullable<Props["expenses"]>[number] = {
      id: "expense-1",
      tripId: trip.id,
      paidBy: "user-1",
      createdBy: "user-1",
      amount: "120000",
      description: "Bánh mì Phượng",
      category: "food",
      splitType: "EQUAL",
      original: null,
      expenseDate: "2026-11-12T05:00:00.000Z",
      createdAt: "2026-11-12T05:00:00.000Z",
      splits: [{ userId: "user-1", amount: "120000", percentage: null }],
    };
    render(<TripOverviewBento {...props} expenses={[expense]} />);
    expect(screen.getByTestId("spending-legend").children).toHaveLength(1);
    expect(screen.getByRole("img", { name: /Spending breakdown: .* 100%/ })).toBeInTheDocument();
  });

  it("counts down to departure on the ticket stub", () => {
    render(<TripOverviewBento {...props} />);
    expect(screen.getByRole("heading", { name: "Your trip starts soon" })).toBeInTheDocument();
    expect(screen.getByTestId("trip-countdown")).toHaveTextContent(/31\s*days to go/);
  });

  it("shows unsupported currency as unavailable, not zero spending", () => {
    render(<TripOverviewBento {...props} expenses={null} />);
    expect(screen.getAllByText("Currency not supported yet")).toHaveLength(2);
    expect(screen.queryByText("No expenses yet")).not.toBeInTheDocument();
  });

  it("includes real itinerary/map data without invalid coordinates", () => {
    render(
      <TripOverviewBento
        {...props}
        places={[
          {
            id: "place-1",
            tripId: trip.id,
            name: "Bãi biển Mỹ Khê",
            address: null,
            category: null,
            latitude: 16.06,
            longitude: 108.25,
            addedBy: "user-1",
            createdAt: "2026-10-01T00:00:00Z",
          },
        ]}
        itinerary={{
          tripId: trip.id,
          planMode: "VIEW",
          days: [
            {
              id: "day-1",
              date: "2026-11-12",
              dayIndex: 1,
              notes: null,
              items: [{ id: "item-1", placeId: "place-1", order: 1, startTime: null, notes: null }],
            },
          ],
        }}
      />,
    );
    expect(screen.getByTestId("overview-map")).toBeInTheDocument();
    expect(screen.getAllByText("Bãi biển Mỹ Khê")).toHaveLength(2);
  });

  it("keeps a text fallback when saved coordinates are not finite", () => {
    render(
      <TripOverviewBento
        {...props}
        places={[
          {
            id: "bad-coordinate",
            tripId: trip.id,
            name: "Địa điểm thiếu tọa độ",
            address: null,
            category: null,
            latitude: Number.NaN,
            longitude: 108.25,
            addedBy: "user-1",
            createdAt: "2026-10-01T00:00:00Z",
          },
        ]}
      />,
    );
    expect(screen.queryByTestId("overview-map")).not.toBeInTheDocument();
    expect(screen.getByText("No map locations yet")).toBeInTheDocument();
    expect(screen.getByText("Địa điểm thiếu tọa độ")).toBeInTheDocument();
  });
});
