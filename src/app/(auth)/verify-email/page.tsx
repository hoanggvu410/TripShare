import type { Metadata } from "next";
import Link from "next/link";

import { VerifyEmailForm } from "@/modules/identity/ui/auth-forms";
import { AuthShell } from "@/modules/identity/ui/auth-shell";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";

export const metadata: Metadata = { title: "Verify email · TripShare" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  const delivery = Array.isArray(params.delivery) ? params.delivery[0] : params.delivery;
  const sent = Array.isArray(params.sent) ? params.sent[0] : params.sent;
  return (
    <AuthShell
      title={token ? "Verify your email" : "Almost there"}
      description={
        token
          ? "Check the details, then confirm your email when you're ready."
          : "Verify your email to start planning with TripShare."
      }
      footer={
        <p className="text-center text-sm">
          <Link className="font-semibold text-primary hover:underline" href="/login">
            Back to sign in
          </Link>
        </p>
      }
    >
      <VerifyEmailForm
        token={token}
        redirectTo={safeCallback}
        deliveryWarning={delivery === "failed"}
        initialCooldown={sent === "1"}
      />
    </AuthShell>
  );
}
