import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse } from "@/shared/http/route";
import { readMemberBalance } from "@/modules/expenses/server";
import { leaveTrip } from "@/modules/trips/server";

// M9-B6: this route waits on the Liveblocks API inside a database transaction (permission
// cutover, room lock or itinerary sync); one plan-mode change has taken 30-40 s. 300 s is the
// Vercel Hobby maximum with Fluid compute (also its default); a lower value would cut it short.
export const maxDuration = 300;

/** API POST /api/v1/trips/[tripId]/leave: rời khỏi chuyến đi. */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }] = await Promise.all([requireApiUser(), params]);
    // Plan 37 H-D2: without the flag a non-zero balance answers 409 OUTSTANDING_BALANCE.
    const confirmBalance = new URL(request.url).searchParams.get("confirmBalance") === "1";
    await leaveTrip(user.id, tripId, { confirmBalance, readBalance: readMemberBalance });
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
