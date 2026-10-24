import type { Metadata } from "next";
import Link from "next/link";

import { AuthModal } from "@/app/(landing)/_components/auth-modal";
import { LandingPage } from "@/app/(landing)/_components/landing-page";
import { RegisterForm } from "@/modules/identity/ui/auth-forms";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";

export const metadata: Metadata = { title: "Create account · TripShare" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  // UI-02: a typed or redirected /register shows the landing page with the sign-up popup open.
  return (
    <>
      <LandingPage />
      <AuthModal
        closeHref="/"
        title="Plan your next trip together"
        description="Make an account, then invite your group."
        footer={
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              replace
              className="font-semibold text-primary hover:underline"
              href={`/login?callbackUrl=${encodeURIComponent(safeCallback)}`}
            >
              Sign in
            </Link>
          </p>
        }
      >
        <RegisterForm redirectTo={safeCallback} />
      </AuthModal>
    </>
  );
}
