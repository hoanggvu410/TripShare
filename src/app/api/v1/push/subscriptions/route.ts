import { pushSubscriptionSchema, pushUnsubscribeSchema } from "@/modules/identity/domain/push";
import { deletePushSubscription, savePushSubscription } from "@/modules/identity/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

/** API POST /api/v1/push/subscriptions: bật thông báo đẩy cho trình duyệt này. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, pushSubscriptionSchema),
    ]);
    await savePushSubscription(user.id, input);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/push/subscriptions: tắt thông báo đẩy cho trình duyệt này. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, pushUnsubscribeSchema),
    ]);
    await deletePushSubscription(user.id, input.endpoint);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
