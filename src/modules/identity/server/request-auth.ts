import "server-only";

import { auth } from "@/modules/identity/server/auth";
import { getAuthEnvironment } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";
import { isAllowedMutationOrigin } from "@/shared/http/origin";
import { assertActiveUser } from "@/modules/identity/server/auth-service";

/** Bắt buộc đăng nhập cho API. */
export async function requireApiUser() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  }
  return assertActiveUser(session.user.id);
}

/** Chặn yêu cầu từ trang khác (chống CSRF). */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!isAllowedMutationOrigin(origin, getAuthEnvironment().APP_URL)) {
    throw new AppError({
      code: "INVALID_ORIGIN",
      message: "Request origin is not allowed.",
      status: 403,
    });
  }
}
