import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { removeTripMember } from "@/services/member-service";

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
