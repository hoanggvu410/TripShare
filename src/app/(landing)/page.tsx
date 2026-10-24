import type { Metadata } from "next";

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
  // Everyone lands here first (UI-02); signed-in visitors get "My Trips" instead of sign-in.
  return <LandingPage signedIn={Boolean(user)} />;
}
