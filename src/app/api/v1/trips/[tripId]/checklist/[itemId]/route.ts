import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { updateChecklistItemSchema } from "@/modules/trips/domain/checklist";
import { deleteChecklistItem, updateChecklistItem } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string; itemId: string }> };

/** API PATCH /api/v1/trips/[tripId]/checklist/[itemId]: sửa, đánh dấu xong hoặc giao việc. */
export async function PATCH(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, itemId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, updateChecklistItemSchema),
    ]);
    return NextResponse.json(await updateChecklistItem(user.id, tripId, itemId, input));
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/trips/[tripId]/checklist/[itemId]: xoá một việc. */
export async function DELETE(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId, itemId }] = await Promise.all([requireApiUser(), context.params]);
    await deleteChecklistItem(user.id, tripId, itemId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
