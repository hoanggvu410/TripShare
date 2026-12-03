import type { Metadata } from "next";
import Link from "next/link";

import { VerifyEmailForm } from "@/modules/identity/ui/auth-forms";
import { AuthShell } from "@/modules/identity/ui/auth-shell";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { identityMessages } from "@/modules/identity/ui/messages";
import { toLocale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang Xác minh email theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: identityMessages[toLocale(lang)].pages.verify.metaTitle };
}

/** Trang Xác minh email. */
export default async function VerifyEmailPage({
  params: routeParams,
  searchParams,
}: LangParams & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = identityMessages[toLocale((await routeParams).lang)];
  const copy = t.pages.verify;
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const callback = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const safeCallback = getSafeAuthRedirect(callback);
  const delivery = Array.isArray(params.delivery) ? params.delivery[0] : params.delivery;
  const sent = Array.isArray(params.sent) ? params.sent[0] : params.sent;
  return (
    <AuthShell
      title={token ? copy.tokenTitle : copy.title}
      description={token ? copy.tokenDescription : copy.description}
      footer={
        <p className="text-center text-sm">
          {/* Link quay lại đăng nhập */}
          <Link className="font-semibold text-primary hover:underline" href="/login">
            {t.common.backToSignIn}
          </Link>
        </p>
      }
    >
      {/* Form xác minh email */}
      <VerifyEmailForm
        token={token}
        redirectTo={safeCallback}
        deliveryWarning={delivery === "failed"}
        initialCooldown={sent === "1"}
      />
    </AuthShell>
  );
}
