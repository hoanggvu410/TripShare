export type TripMemberRole = "Owner" | "Member";

export interface TripMemberMock {
  id: string;
  name: string;
  role: TripMemberRole;
  color: "primary" | "yellow" | "coral" | "neutral";
}

export interface TripRouteStopMock {
  id: string;
  city: string;
  x: number;
  y: number;
}

export type ItineraryIconName = "plane" | "hotel" | "food" | "landmark";

export interface ItineraryEventMock {
  id: string;
  time: string;
  title: string;
  description: string;
  icon: ItineraryIconName;
  category?: string;
  categoryTone?: "primary" | "yellow" | "coral";
}

export interface ItineraryDayMock {
  id: string;
  label: string;
  date: string;
  area: string;
  events: ItineraryEventMock[];
}

export interface TripOverviewMock {
  id: string;
  name: string;
  destination: string;
  dateRange: string;
  compactDateRange: string;
  status: string;
  description: string;
  members: TripMemberMock[];
  expenses: {
    total: string;
    currency: string;
    transactionCount: number;
    categories: Array<{ label: string; percentage: number }>;
  };
  route: {
    distance: string;
    transport: string;
    stops: TripRouteStopMock[];
  };
  itinerary: ItineraryDayMock[];
}

export const tripOverviewMock: TripOverviewMock = {
  id: "japan-spring-2027",
  name: "Japan Spring 2027",
  destination: "Tokyo, Kyoto and Osaka",
  dateRange: "March 10–17, 2027 (7 days)",
  compactDateRange: "Mar 10 – Mar 17, 2027",
  status: "Active Planning",
  description: "Temples, food, culture and more with great company.",
  members: [
    { id: "hoang", name: "Hoang Nguyen", role: "Owner", color: "primary" },
    { id: "minh", name: "Minh Tran", role: "Member", color: "yellow" },
    { id: "lan", name: "Lan Pham", role: "Member", color: "coral" },
    { id: "duc", name: "Duc Le", role: "Member", color: "neutral" },
    { id: "mai", name: "Mai Nguyen", role: "Member", color: "primary" },
  ],
  expenses: {
    total: "$942",
    currency: "USD",
    transactionCount: 12,
    categories: [
      { label: "Accommodation", percentage: 40 },
      { label: "Food & drinks", percentage: 28 },
      { label: "Transport", percentage: 18 },
      { label: "Activities", percentage: 14 },
    ],
  },
  route: {
    distance: "513 km",
    transport: "Shinkansen",
    stops: [
      { id: "osaka", city: "Osaka", x: 27, y: 76 },
      { id: "kyoto", city: "Kyoto", x: 41, y: 67 },
      { id: "tokyo", city: "Tokyo", x: 73, y: 43 },
    ],
  },
  itinerary: [
    {
      id: "day-1",
      label: "Day 1",
      date: "Tuesday, March 10",
      area: "Tokyo Arrival",
      events: [
        {
          id: "arrive-tokyo",
          time: "15:40",
          title: "Arrive in Tokyo (Narita Airport NRT)",
          description: "Collect Japan Rail Pass, then take the Narita Express to Shinjuku.",
          icon: "plane",
          category: "Flight NH898",
          categoryTone: "primary",
        },
        {
          id: "hotel-check-in",
          time: "17:30",
          title: "Shinjuku Hotel Check-in",
          description: "Drop bags and refresh near Park Tower.",
          icon: "hotel",
          category: "Confirmed",
          categoryTone: "primary",
        },
        {
          id: "omoide-dinner",
          time: "19:00",
          title: "Dinner at Omoide Yokocho",
          description: "Lantern alleyway, charcoal yakitori and local food.",
          icon: "food",
          category: "Food & Drinks",
          categoryTone: "yellow",
        },
      ],
    },
    {
      id: "day-2",
      label: "Day 2",
      date: "Wednesday, March 11",
      area: "Asakusa & Old Tokyo",
      events: [
        {
          id: "tsukiji-breakfast",
          time: "08:00",
          title: "Tsukiji Outer Market Breakfast",
          description: "Fresh sushi, tamagoyaki skewers and matcha latte.",
          icon: "food",
        },
        {
          id: "sensoji",
          time: "11:00",
          title: "Senso-ji Temple & Nakamise-dori",
          description: "Tokyo's oldest Buddhist temple and fortune omikuji.",
          icon: "landmark",
          category: "Culture",
          categoryTone: "coral",
        },
        {
          id: "tempura-lunch",
          time: "13:00",
          title: "Traditional Tempura Lunch",
          description: "A historic shop serving sesame-oil tendon and cold soba.",
          icon: "food",
        },
      ],
    },
  ],
};
