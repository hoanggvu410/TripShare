import { deleteAccountSchema } from "@/modules/identity/domain/validation";
import { deleteOwnAccount } from "@/modules/identity/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { enforceRateLimits, RATE_LIMITS } from "@/shared/http/rate-limit";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

/** API DELETE /api/v1/profile: xóa tài khoản của chính mình (gõ lại email để xác nhận). */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, deleteAccountSchema),
    ]);
    await enforceRateLimits([{ rule: RATE_LIMITS.accountDelete, subject: user.id }]);
    await deleteOwnAccount(user.id, input.confirmEmail);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
