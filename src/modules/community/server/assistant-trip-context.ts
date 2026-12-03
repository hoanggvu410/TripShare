import "server-only";

import {
  ASSISTANT_TRIP_CONTEXT_MAX_CHARS,
  ASSISTANT_TRIP_MAX_DAYS,
  ASSISTANT_TRIP_MAX_ITEMS_PER_DAY,
  ASSISTANT_TRIP_MAX_PLACES,
  ASSISTANT_TRIP_NOTE_MAX,
  type AssistantTripContext,
} from "@/modules/community/domain/assistant";
import { getMaterializedItinerary, listPlaces } from "@/modules/planning/server";
import { getTripForUser } from "@/modules/trips/server";

/** Rút gọn ghi chú dài trước khi gửi cho AI. */
function shortNote(note: string | null, state: { truncated: boolean }): string | null {
  if (!note) return null;
  const trimmed = note.trim();
  if (!trimmed) return null;
  if (trimmed.length <= ASSISTANT_TRIP_NOTE_MAX) return trimmed;
  state.truncated = true;
  return `${trimmed.slice(0, ASSISTANT_TRIP_NOTE_MAX)}…`;
}

/**
 * Loads one trip for the assistant (plan 32 §4.4b). Access is checked by the services it calls:
 * not a member → 403 FORBIDDEN, no such trip → 404 TRIP_NOT_FOUND, account not active → 403
 * ACCOUNT_DISABLED. Only names, places, days and notes: never expenses, members, comments, emails.
 */
/** Lấy dữ liệu một chuyến đi làm ngữ cảnh cho trợ lý. */
export async function loadAssistantTripContext(
  userId: string,
  tripId: string,
): Promise<AssistantTripContext> {
  const [trip, places, itinerary] = await Promise.all([
    getTripForUser(userId, tripId),
    listPlaces(userId, tripId),
    getMaterializedItinerary(userId, tripId),
  ]);
  const state = { truncated: false };

  const nameById = new Map(places.map((place) => [place.id, place.name]));
  const keptPlaces = places.slice(0, ASSISTANT_TRIP_MAX_PLACES);
  if (places.length > keptPlaces.length) state.truncated = true;

  const keptDays = itinerary.days.slice(0, ASSISTANT_TRIP_MAX_DAYS);
  if (itinerary.days.length > keptDays.length) state.truncated = true;

  const days = keptDays.map((day) => {
    const items = [...day.items]
      .sort((left, right) => left.order - right.order)
      .flatMap((item) => {
        const place = item.removedPlace ? undefined : nameById.get(item.placeId);
        return place
          ? [{ place, startTime: item.startTime, notes: shortNote(item.notes, state) }]
          : [];
      });
    if (items.length > ASSISTANT_TRIP_MAX_ITEMS_PER_DAY) state.truncated = true;
    return {
      dayIndex: day.dayIndex,
      date: day.date,
      notes: shortNote(day.notes, state),
      items: items.slice(0, ASSISTANT_TRIP_MAX_ITEMS_PER_DAY),
    };
  });

  return {
    tripId: trip.id,
    name: trip.name,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    places: keptPlaces.map((place) => ({
      name: place.name,
      address: place.address,
      category: place.category,
      latitude: place.latitude,
      longitude: place.longitude,
    })),
    days,
    truncated: state.truncated,
  };
}

/**
 * The JSON block put in the system prompt (C-D18 limits applied). No `tripId`: the assistant does
 * not need it. Over the size cap, items are dropped from the last day, then places from the end,
 * until it fits, and `truncated` is set.
 */
/** Tạo khối JSON chuyến đi đưa vào prompt, cắt nếu quá dài. */
export function tripContextJson(trip: AssistantTripContext): string {
  /** Tạo chuỗi JSON của chuyến đi ở một mức rút gọn. */
  const view = (current: AssistantTripContext, truncated: boolean) =>
    JSON.stringify({
      name: current.name,
      destination: current.destination,
      startDate: current.startDate,
      endDate: current.endDate,
      places: current.places.map((place) => ({
        name: place.name,
        address: place.address,
        category: place.category,
      })),
      days: current.days,
      truncated,
    });

  const current: AssistantTripContext = {
    ...trip,
    places: [...trip.places],
    days: trip.days.map((day) => ({ ...day, items: [...day.items] })),
  };
  let truncated = trip.truncated;
  let json = view(current, truncated);
  while (json.length > ASSISTANT_TRIP_CONTEXT_MAX_CHARS) {
    truncated = true;
    const lastDay = [...current.days].reverse().find((day) => day.items.length > 0);
    if (lastDay) {
      lastDay.items.pop();
    } else if (current.days.length > 0) {
      current.days.pop();
    } else if (current.places.length > 0) {
      current.places.pop();
    } else {
      break;
    }
    json = view(current, truncated);
  }
  return json;
}
