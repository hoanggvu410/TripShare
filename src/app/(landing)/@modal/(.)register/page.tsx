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
      mode="register"
      callbackUrl={safeCallback}
      title="Plan your next trip"
      description="Make an account, then send the link to your group."
    >
      <RegisterForm redirectTo={safeCallback} />
    </AuthModal>
  );
}
