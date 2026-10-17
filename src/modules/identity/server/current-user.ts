import "server-only";

import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { assertActiveUser } from "@/modules/identity/server/auth-service";

export async function resolveCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  return assertActiveUser(session.user.id);
}

export async function requireCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  try {
    return await assertActiveUser(session.user.id);
  } catch {
    redirect("/login?error=account_disabled");
  }
}
