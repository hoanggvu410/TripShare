import { z } from "zod";

import { remindPayment } from "@/modules/expenses/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

const remindSchema = z.strictObject({ fromUserId: z.string().min(1).max(64) });

/** API POST /api/v1/trips/[tripId]/settlement/reminders: nhắc người đang nợ mình trả tiền. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, remindSchema),
    ]);
    await remindPayment(user.id, tripId, input);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
