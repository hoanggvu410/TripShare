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

/** Wave A (plan 30 §4.2): a city/region/country suggestion for a destination field. */
export interface DestinationSuggestionDto {
  /** What the field shows after picking, e.g. "Hà Giang". */
  name: string;
  /** What the list shows to tell places apart, e.g. "Hà Giang · Tuyên Quang, Việt Nam". */
  label: string;
  /** ISO 3166-1 alpha-2, upper case (Photon `countrycode`), or null when unknown. */
  countryCode: string | null;
  latitude: number;
  longitude: number;
  extent: { west: number; south: number; east: number; north: number } | null;
  kind: "region" | "city";
}

export interface DestinationSuggestResponseDto {
  results: DestinationSuggestionDto[];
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
