export interface PlaceDto {
  id: string;
  tripId: string;
  name: string;
  address: string | null;
  category: string | null;
  latitude: number;
  longitude: number;
  addedBy: string;
  createdAt: string;
}

export interface PlaceSearchResultDto {
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  category: string | null;
}

export interface PlaceSearchResponseDto {
  results: PlaceSearchResultDto[];
}

export interface CommentDto {
  id: string;
  placeId: string;
  userId: string;
  content: string;
  rating: number | null;
  createdAt: string;
  author: { userId: string; name: string | null; image: string | null };
}

export interface ItineraryItemDto {
  id: string;
  placeId: string;
  removedPlace?: boolean;
  order: number;
  startTime: string | null;
  notes: string | null;
}

export interface ItineraryDayDto {
  id: string;
  date: string;
  dayIndex: number;
  notes: string | null;
  items: ItineraryItemDto[];
}

export interface ItineraryDto {
  tripId: string;
  planMode: "VIEW" | "EDIT";
  days: ItineraryDayDto[];
}
