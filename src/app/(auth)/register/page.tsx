import type { Metadata } from "next";

import { AuthModal } from "@/app/(landing)/_components/auth-modal";
import { LandingPage } from "@/app/(landing)/_components/landing-page";
import { RegisterForm } from "@/modules/identity/ui/auth-forms";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { getAuthEnvironment } from "@/shared/env/server";

export const metadata: Metadata = { title: "Create account · TripShare" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  // Same flag as sign-in (A-D11): Google shows only when its OAuth client is configured.
  const environment = getAuthEnvironment();
  // UI-02: a typed or redirected /register shows the landing page with the sign-up popup open.
  return (
    <>
      <LandingPage />
      <AuthModal
        mode="register"
        callbackUrl={safeCallback}
        closeHref="/"
        title="Plan your next trip"
        description="Make an account, then send the link to your group."
      >
        <RegisterForm
          redirectTo={safeCallback}
          googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
        />
      </AuthModal>
    </>
  );
}
