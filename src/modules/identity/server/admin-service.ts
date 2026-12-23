import "server-only";

import { UserStatus } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { getAdminEmails } from "@/shared/env/server";
import { AppError } from "@/shared/http/errors";

// Plan 41 L14b: an admin is an ACTIVE account whose email is listed in ADMIN_EMAILS. There is no
// role column: who is an admin is decided where the app is deployed, not in the database.

/** Kiểm tra người dùng có phải quản trị viên đang hoạt động hay không. */
export async function isAdmin(userId: string): Promise<boolean> {
  const admins = getAdminEmails();
  if (admins.size === 0) return false;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, status: true },
  });
  return Boolean(user && user.status === UserStatus.ACTIVE && admins.has(user.email.toLowerCase()));
}

/** Bắt buộc là quản trị viên; người khác nhận 404 để không lộ trang quản trị. */
export async function requireAdmin(userId: string): Promise<void> {
  if (!(await isAdmin(userId)))
    throw new AppError({ code: "NOT_FOUND", message: "Not found.", status: 404 });
}
