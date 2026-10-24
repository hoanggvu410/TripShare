import { AuthModal } from "@/app/(landing)/_components/auth-modal";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { LoginForm } from "@/modules/identity/ui/auth-forms";
import { getAuthEnvironment } from "@/shared/env/server";

// /login opened from the landing page: the same form as the full page, in the popup.
export default async function LoginModal({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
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
      />
    </AuthModal>
  );
}
