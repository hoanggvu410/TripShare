import type { Metadata } from "next";

import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";

export const metadata: Metadata = {
  title: "TripShare · Plan trips together",
  description:
    "Plan the route, log the bills and settle up with your friends, all in one shared trip.",
};

// Plan 36 G2: static (served from the CDN). The browser picks the signed-in buttons.
export default function HomePage() {
  return <LandingPage />;
}
