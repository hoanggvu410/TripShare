import { redirect } from "next/navigation";

import { resolveCurrentUser } from "@/lib/auth/current-user";

export default async function HomePage() {
  let user = null;
  try {
    user = await resolveCurrentUser();
  } catch {
    user = null;
  }
  redirect(user ? "/discover" : "/login");
}
