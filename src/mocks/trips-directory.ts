export type TripListRole = "OWNER" | "MEMBER";
export type TripPlanMode = "VIEW" | "EDIT";
export type TripVisualTone = "primary" | "coral" | "yellow" | "deep";

export interface TripListItemMock {
  id: string;
  name: string;
  description: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: TripPlanMode;
  role: TripListRole;
  createdAt: string;
  updatedAt: string;
  visualTone: TripVisualTone;
}

export const tripsDirectoryReferenceDate = "2027-03-12T00:00:00.000Z";

export const tripsDirectoryMock: TripListItemMock[] = [
  {
    id: "japan-spring-2027",
    name: "Japan Spring 2027",
    description: "Temples, food and city walks across Japan's spring season.",
    destination: "Tokyo, Kyoto & Osaka, Japan",
    startDate: "2027-03-10T00:00:00.000Z",
    endDate: "2027-03-17T00:00:00.000Z",
    currency: "JPY",
    planMode: "EDIT",
    role: "OWNER",
    createdAt: "2026-09-01T10:00:00.000Z",
    updatedAt: "2027-03-11T08:30:00.000Z",
    visualTone: "primary",
  },
  {
    id: "da-nang-summer-getaway",
    name: "Da Nang Summer Getaway",
    description: "A relaxed coastal break with day trips to Hoi An.",
    destination: "Da Nang & Hoi An, Vietnam",
    startDate: "2027-04-15T00:00:00.000Z",
    endDate: "2027-04-19T00:00:00.000Z",
    currency: "VND",
    planMode: "EDIT",
    role: "OWNER",
    createdAt: "2026-10-12T09:15:00.000Z",
    updatedAt: "2027-03-09T14:00:00.000Z",
    visualTone: "yellow",
  },
  {
    id: "korea-food-tour",
    name: "Korea Food Tour",
    description: "Markets, neighborhood restaurants and a quick Busan escape.",
    destination: "Seoul & Busan, South Korea",
    startDate: "2027-05-04T00:00:00.000Z",
    endDate: "2027-05-10T00:00:00.000Z",
    currency: "KRW",
    planMode: "VIEW",
    role: "MEMBER",
    createdAt: "2026-11-08T12:00:00.000Z",
    updatedAt: "2027-03-08T16:20:00.000Z",
    visualTone: "coral",
  },
  {
    id: "ninh-binh-weekend-escape",
    name: "Ninh Binh Weekend Escape",
    description: "A compact countryside itinerary through rivers and limestone valleys.",
    destination: "Ninh Binh, Vietnam",
    startDate: "2027-06-12T00:00:00.000Z",
    endDate: "2027-06-14T00:00:00.000Z",
    currency: "VND",
    planMode: "EDIT",
    role: "OWNER",
    createdAt: "2027-01-20T07:45:00.000Z",
    updatedAt: "2027-03-05T11:10:00.000Z",
    visualTone: "deep",
  },
];
