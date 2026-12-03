import type { Metadata } from "next";
import Link from "next/link";

import { ResetPasswordForm } from "@/modules/identity/ui/auth-forms";
import { AuthShell } from "@/modules/identity/ui/auth-shell";
import { identityMessages } from "@/modules/identity/ui/messages";
import { toLocale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang Đặt lại mật khẩu theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: identityMessages[toLocale(lang)].pages.reset.metaTitle };
}

/** Trang Đặt lại mật khẩu, đọc token từ đường link. */
export default async function ResetPasswordPage({
  params: routeParams,
  searchParams,
}: LangParams & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = identityMessages[toLocale((await routeParams).lang)];
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  return (
    <AuthShell
      stub="recovery"
      title={t.pages.reset.title}
      description={t.pages.reset.description}
      footer={
        <p className="text-center text-sm">
          {/* Link quay lại đăng nhập */}
          <Link className="font-semibold text-primary hover:underline" href="/login">
            {t.common.backToSignIn}
          </Link>
        </p>
      }
    >
      {/* Form đặt lại mật khẩu */}
      <ResetPasswordForm token={token} />
    </AuthShell>
  );
}
