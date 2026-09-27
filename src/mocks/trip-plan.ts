export type PlanPlaceIcon = "market" | "landmark" | "food" | "viewpoint";

export interface PlanPlaceMock {
  id: string;
  name: string;
  category: string;
  description: string;
  address: string;
  icon: PlanPlaceIcon;
  marker: {
    x: number;
    y: number;
  };
}

export interface PlanItineraryItemMock {
  id: string;
  placeId: string;
  order: number;
  startTime: string | null;
  period?: string;
  duration?: string;
  notes: string | null;
}

export interface PlanDayMock {
  id: string;
  dayIndex: number;
  date: string;
  shortDate: string;
  title: string;
  notes: string | null;
  items: PlanItineraryItemMock[];
}

export interface TripPlanMock {
  tripId: string;
  planMode: "VIEW" | "EDIT";
  currentUserRole: "OWNER" | "MEMBER";
  days: PlanDayMock[];
  places: PlanPlaceMock[];
}

export const tripPlanMock: TripPlanMock = {
  tripId: "japan-spring-2027",
  planMode: "VIEW",
  currentUserRole: "MEMBER",
  days: [
    {
      id: "itinerary-day-1",
      dayIndex: 1,
      date: "March 10, 2027",
      shortDate: "Mar 10",
      title: "Central Tokyo Highlights",
      notes: null,
      items: [
        {
          id: "item-tsukiji",
          placeId: "place-tsukiji",
          order: 1,
          startTime: "08:00",
          period: "Morning",
          duration: "2 hr",
          notes: null,
        },
        {
          id: "item-sensoji",
          placeId: "place-sensoji",
          order: 2,
          startTime: "11:00",
          period: "Morning",
          duration: "1.5 hr",
          notes: null,
        },
        {
          id: "item-lunch",
          placeId: "place-asakusa-lunch",
          order: 3,
          startTime: "13:00",
          period: "Lunch",
          duration: "1 hr",
          notes: "Seasonal set menu",
        },
        {
          id: "item-skytree",
          placeId: "place-skytree",
          order: 4,
          startTime: "15:00",
          period: "Afternoon",
          duration: "2 hr",
          notes: null,
        },
      ],
    },
    {
      id: "itinerary-day-2",
      dayIndex: 2,
      date: "March 11, 2027",
      shortDate: "Mar 11",
      title: "Asakusa & Old Tokyo",
      notes: null,
      items: [],
    },
    {
      id: "itinerary-day-3",
      dayIndex: 3,
      date: "March 12, 2027",
      shortDate: "Mar 12",
      title: "Shibuya & Harajuku",
      notes: null,
      items: [],
    },
    {
      id: "itinerary-day-4",
      dayIndex: 4,
      date: "March 13, 2027",
      shortDate: "Mar 13",
      title: "Tokyo to Kyoto",
      notes: null,
      items: [],
    },
    {
      id: "itinerary-day-5",
      dayIndex: 5,
      date: "March 14, 2027",
      shortDate: "Mar 14",
      title: "Kyoto Temples",
      notes: null,
      items: [],
    },
    {
      id: "itinerary-day-6",
      dayIndex: 6,
      date: "March 15, 2027",
      shortDate: "Mar 15",
      title: "Arashiyama",
      notes: null,
      items: [],
    },
    {
      id: "itinerary-day-7",
      dayIndex: 7,
      date: "March 16, 2027",
      shortDate: "Mar 16",
      title: "Osaka Food Walk",
      notes: null,
      items: [],
    },
  ],
  places: [
    {
      id: "place-tsukiji",
      name: "Tsukiji Outer Market",
      category: "Food & Market",
      description:
        "Explore famous fresh sushi stalls, street snacks and the seafood market district.",
      address: "Tsukiji, Chuo City, Tokyo",
      icon: "market",
      marker: { x: 34, y: 79 },
    },
    {
      id: "place-sensoji",
      name: "Senso-ji Temple",
      category: "Culture & Temple",
      description:
        "Historic Buddhist temple in Asakusa with the Kaminarimon gate and Nakamise-dori.",
      address: "Asakusa, Taito City, Tokyo",
      icon: "landmark",
      marker: { x: 54, y: 47 },
    },
    {
      id: "place-asakusa-lunch",
      name: "Lunch at Asakusa Imahan",
      category: "Dining & Food",
      description: "Local Japanese cuisine and renowned sukiyaki in the Asakusa neighborhood.",
      address: "Asakusa, Taito City, Tokyo",
      icon: "food",
      marker: { x: 58, y: 34 },
    },
    {
      id: "place-skytree",
      name: "Tokyo Skytree Observation Deck",
      category: "Sightseeing",
      description: "Panoramic views from the Tembo Galleria overlooking the Tokyo skyline.",
      address: "Oshiage, Sumida City, Tokyo",
      icon: "viewpoint",
      marker: { x: 76, y: 18 },
    },
  ],
};
