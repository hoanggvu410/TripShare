import Link from "next/link";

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
      title="Welcome back"
      description="Sign in to continue."
      footer={
        <p className="text-center text-sm text-muted-foreground">
          New to TripShare?{" "}
          {/* replace: switching forms keeps one history entry, so Back closes the popup. */}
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
      />
    </AuthModal>
  );
}
