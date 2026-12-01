import type { Metadata } from "next";

import { AuthRouteModal } from "@/app/[lang]/(landing)/_components/auth-route-modal";
import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { getAuthEnvironment } from "@/shared/env/server";

export const metadata: Metadata = { title: "Create account · TripShare" };

// UI-02: a typed or redirected /register shows the landing page with the sign-up popup open.
// Plan 36 G2: static; the popup reads the query string in the browser.
export default function RegisterPage() {
  const environment = getAuthEnvironment();
  return (
    <>
      <LandingPage />
      <AuthRouteModal
        mode="register"
        closeHref="/"
        googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
      />
    </>
  );
}
