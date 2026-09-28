import type { Metadata } from "next";
import Link from "next/link";

import { LoginForm } from "@/components/auth/auth-forms";
import { AuthShell } from "@/components/auth/auth-shell";
import { getSafeAuthRedirect } from "@/lib/auth/redirect";
import { getAuthEnvironment } from "@/lib/env/server";

export const metadata: Metadata = { title: "Sign in · TripShare" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  const environment = getAuthEnvironment();

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to continue planning with your travel group."
      footer={
        <p className="text-center text-sm text-muted-foreground">
          New to TripShare?{" "}
          <Link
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
    </AuthShell>
  );
}
