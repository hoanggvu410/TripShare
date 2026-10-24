import type { Metadata } from "next";
import Link from "next/link";

import { AuthModal } from "@/app/(landing)/_components/auth-modal";
import { LandingPage } from "@/app/(landing)/_components/landing-page";
import { LoginForm } from "@/modules/identity/ui/auth-forms";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { getAuthEnvironment } from "@/shared/env/server";

export const metadata: Metadata = { title: "Sign in · TripShare" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  const notice =
    params.verified === "1"
      ? "email-verified"
      : params.passwordReset === "1"
        ? "password-reset"
        : undefined;
  // The presence of a provider error is enough to select our fixed copy. Never render its value.
  const providerError = typeof params.error === "string" || Array.isArray(params.error);
  const environment = getAuthEnvironment();

  // UI-02: a typed or redirected /login shows the landing page with the sign-in popup open.
  return (
    <>
      <LandingPage />
      <AuthModal
        closeHref="/"
        title="Welcome back"
        description="Sign in to continue."
        footer={
          <p className="text-center text-sm text-muted-foreground">
            New to TripShare?{" "}
            <Link
              replace
              className="font-semibold text-primary hover:underline"
              href={`/register?callbackUrl=${encodeURIComponent(safeCallback)}`}
            >
              Create an account
            </Link>
          </p>
        }
      >
        <LoginForm
          redirectTo={safeCallback}
          googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
          notice={notice}
          providerError={providerError}
        />
      </AuthModal>
    </>
  );
}
