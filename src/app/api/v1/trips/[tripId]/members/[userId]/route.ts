import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { removeTripMember } from "@/modules/trips/server";

// M9-B6: this route can hold a Liveblocks lock transaction for up to 30 s (several provider
// calls in a row). Give the function room so the platform does not cut it off mid-cutover.
export const maxDuration = 60;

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
