import { AuthModal } from "@/app/(landing)/_components/auth-modal";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { RegisterForm } from "@/modules/identity/ui/auth-forms";
import { getAuthEnvironment } from "@/shared/env/server";

// /register opened from the landing page ("Start a trip"): the full page's form, in the popup.
export default async function RegisterModal({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  // Same flag as sign-in (A-D11): Google shows only when its OAuth client is configured.
  const environment = getAuthEnvironment();

  return (
    <AuthModal
      mode="register"
      callbackUrl={safeCallback}
      title="Plan your next trip"
      description="Make an account, then send the link to your group."
    >
      <RegisterForm
        redirectTo={safeCallback}
        googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
      />
    </AuthModal>
  );
}
