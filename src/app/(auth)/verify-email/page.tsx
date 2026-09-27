import type { Metadata } from "next";
import Link from "next/link";

import { VerifyEmailForm } from "@/components/auth/auth-forms";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Verify email · TripShare" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  return (
    <AuthShell
      title="Verify your email"
      description="Confirmation happens only after you press the button—opening this page never consumes the link."
      footer={
        <p className="text-center text-sm">
          <Link className="font-semibold text-primary hover:underline" href="/login">
            Back to sign in
          </Link>
        </p>
      }
    >
      <VerifyEmailForm token={token} />
    </AuthShell>
  );
}
