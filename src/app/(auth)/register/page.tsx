import type { Metadata } from "next";
import Link from "next/link";

import { RegisterForm } from "@/components/auth/auth-forms";
import { AuthShell } from "@/components/auth/auth-shell";
import { getSafeAuthRedirect } from "@/lib/auth/redirect";

export const metadata: Metadata = { title: "Create account · TripShare" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  return (
    <AuthShell
      title="Plan your next trip together"
      description="Make a private space for plans and shared expenses with friends."
      footer={
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            className="font-semibold text-primary hover:underline"
            href={`/login?callbackUrl=${encodeURIComponent(safeCallback)}`}
          >
            Sign in
          </Link>
        </p>
      }
    >
      <RegisterForm redirectTo={safeCallback} />
    </AuthShell>
  );
}
