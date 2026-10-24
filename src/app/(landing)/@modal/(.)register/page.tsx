import Link from "next/link";

import { AuthModal } from "@/app/(landing)/_components/auth-modal";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { RegisterForm } from "@/modules/identity/ui/auth-forms";

// /register opened from the landing page ("Start a trip"): the full page's form, in the popup.
export default async function RegisterModal({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);

  return (
    <AuthModal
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
  );
}
