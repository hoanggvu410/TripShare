import type { Metadata } from "next";

import { AuthRouteModal } from "@/app/[lang]/(landing)/_components/auth-route-modal";
import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { getAuthEnvironment } from "@/shared/env/server";

export const metadata: Metadata = { title: "Sign in · TripShare" };

// UI-02: a typed or redirected /login shows the landing page with the sign-in popup open.
// Plan 36 G2: static; the popup reads the query string in the browser.
export default function LoginPage() {
  const environment = getAuthEnvironment();
  return (
    <>
      <LandingPage />
      <AuthRouteModal
        mode="login"
        closeHref="/"
        googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
      />
    </>
  );
}
