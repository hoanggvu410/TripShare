import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "@/modules/identity/ui/auth-forms";
import { AuthShell } from "@/modules/identity/ui/auth-shell";

export const metadata: Metadata = { title: "Forgot password · TripShare" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      stub="recovery"
      title="Reset your password"
      description="Enter your email. If it has an account, we send a link to set a new password."
      footer={
        <p className="text-center text-sm">
          <Link className="font-semibold text-primary hover:underline" href="/login">
            Back to sign in
          </Link>
        </p>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
