import type { Metadata } from "next";
import Link from "next/link";

import { ResetPasswordForm } from "@/modules/identity/ui/auth-forms";
import { AuthShell } from "@/modules/identity/ui/auth-shell";

export const metadata: Metadata = { title: "New password · TripShare" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  return (
    <AuthShell
      title="Choose a new password"
      description="Changing your password here won't sign you out on other devices."
      footer={
        <p className="text-center text-sm">
          <Link className="font-semibold text-primary hover:underline" href="/login">
            Back to sign in
          </Link>
        </p>
      }
    >
      <ResetPasswordForm token={token} />
    </AuthShell>
  );
}
