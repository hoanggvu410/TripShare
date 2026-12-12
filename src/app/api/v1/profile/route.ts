import { deleteAccountSchema } from "@/modules/identity/domain/validation";
import { deleteOwnAccount } from "@/modules/identity/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

/** API DELETE /api/v1/profile: xóa tài khoản của chính mình (gõ lại email để xác nhận). */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, deleteAccountSchema),
    ]);
    await deleteOwnAccount(user.id, input.confirmEmail);
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
