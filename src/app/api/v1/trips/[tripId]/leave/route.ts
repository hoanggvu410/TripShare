import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { leaveTrip } from "@/services/member-service";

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
