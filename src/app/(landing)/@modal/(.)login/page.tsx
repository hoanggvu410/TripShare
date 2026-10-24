import { AuthModal } from "@/app/(landing)/_components/auth-modal";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { LoginForm } from "@/modules/identity/ui/auth-forms";
import { getAuthEnvironment } from "@/shared/env/server";

// /login reached by a client-side navigation: the same form as the full page, in the popup.
export default async function LoginModal({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  // Same notices as the full /login page: the verify-email and reset-password forms land here
  // with a client-side navigation, which this popup intercepts.
  const notice =
    params.verified === "1"
      ? "email-verified"
      : params.passwordReset === "1"
        ? "password-reset"
        : undefined;
  // The presence of a provider error is enough to select our fixed copy. Never render its value.
  const providerError = typeof params.error === "string" || Array.isArray(params.error);
  const environment = getAuthEnvironment();

  return (
    <AuthModal
      mode="login"
      callbackUrl={safeCallback}
      title="Welcome back"
      description="Sign in to pick up where your group left off."
    >
      <LoginForm
        redirectTo={safeCallback}
        googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
        notice={notice}
        providerError={providerError}
      />
    </AuthModal>
  );
}
