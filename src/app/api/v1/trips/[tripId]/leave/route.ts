import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { leaveTrip } from "@/modules/trips/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    await leaveTrip(user.id, tripId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
