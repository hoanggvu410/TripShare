import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LandingPage } from "@/app/(landing)/_components/landing-page";
import { resolveCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = {
  title: "TripShare · Plan trips together",
  description:
    "Plan the route, log the bills and settle up with your friends, all in one shared trip.",
};

export default async function HomePage() {
  let user = null;
  try {
    user = await resolveCurrentUser();
  } catch {
    user = null;
  }
  // Signed-in people go straight to Explore; visitors get the landing page (UI-02).
  if (user) redirect("/discover");
  return <LandingPage />;
}
