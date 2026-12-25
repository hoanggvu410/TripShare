import "server-only";

import { redirect } from "next/navigation";

import { auth } from "@/modules/identity/server/auth";
import { assertActiveUser } from "@/modules/identity/server/auth-service";
import { AppError } from "@/shared/http/errors";

/** Lấy người dùng hiện tại, chưa đăng nhập thì trả null. */
export async function resolveCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  return assertActiveUser(session.user.id);
}

/** Bắt buộc đăng nhập, chưa thì chuyển sang trang đăng nhập. */
export async function requireCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  try {
    return await assertActiveUser(session.user.id);
  } catch (error) {
    // Only "no such user" and "disabled" end the session. A failed query (a Neon branch waking
    // up, a pool timeout) must not look like a sign-out: let the error boundary offer a retry.
    if (!(error instanceof AppError)) throw error;
    redirect(error.code === "ACCOUNT_DISABLED" ? "/login?error=account_disabled" : "/login");
  }
}
