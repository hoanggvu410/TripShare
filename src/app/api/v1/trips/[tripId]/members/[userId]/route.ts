import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { removeTripMember } from "@/modules/trips/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ tripId: string; userId: string }> },
) {
  try {
    assertSameOrigin(request);
    const [actor, values] = await Promise.all([requireApiUser(), params]);
    await removeTripMember(actor.id, values.tripId, values.userId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
