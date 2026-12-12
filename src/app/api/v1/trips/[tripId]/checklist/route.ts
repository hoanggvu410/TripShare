import { NextResponse } from "next/server";

import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { createChecklistItemSchema } from "@/modules/trips/domain/checklist";
import { createChecklistItem, listChecklist } from "@/modules/trips/server";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

type Context = { params: Promise<{ tripId: string }> };

/** API GET /api/v1/trips/[tripId]/checklist: lấy danh sách chuẩn bị. */
export async function GET(_request: Request, context: Context) {
  try {
    const [user, { tripId }] = await Promise.all([requireApiUser(), context.params]);
    return NextResponse.json(await listChecklist(user.id, tripId), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API POST /api/v1/trips/[tripId]/checklist: thêm một việc cần chuẩn bị. */
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const [user, { tripId }, input] = await Promise.all([
      requireApiUser(),
      context.params,
      parseJsonBody(request, createChecklistItemSchema),
    ]);
    return NextResponse.json(await createChecklistItem(user.id, tripId, input), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
