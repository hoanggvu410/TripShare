// The two services that src/app composes with planning (AGENTS.md "Module structure"), composed the
// same way for integration tests.
import { authorizeRealtime as authorizeRealtimeWith } from "@/modules/collaboration/server";
import { changeTripDates, prepareRealtimeConnect } from "@/modules/planning/server";
import type { UpdateTripInput } from "@/modules/trips/domain/validation";
import { updateTrip as updateTripWith } from "@/modules/trips/server";

/** Sửa chuyến đi như route PATCH /trips/:tripId. */
export function updateTrip(userId: string, tripId: string, input: UpdateTripInput) {
  return updateTripWith(userId, tripId, input, changeTripDates);
}

/** Cấp quyền phòng như route POST /trips/:tripId/realtime-auth. */
export function authorizeRealtime(userId: string, tripId: string) {
  return authorizeRealtimeWith(userId, tripId, prepareRealtimeConnect);
}
