import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { createChecklistItemsSchema } from "@/modules/trips/domain/checklist";
import { createChecklistItems } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API POST /api/v1/trips/[tripId]/checklist/bulk: thêm nhiều việc một lần từ một mẫu. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createChecklistItemsSchema),
    ]);
    return NextResponse.json(await createChecklistItems(user.id, tripId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
