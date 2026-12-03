import type { Metadata } from "next";

import { AuthRouteModal } from "@/app/[lang]/(landing)/_components/auth-route-modal";
import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { identityMessages } from "@/modules/identity/ui/messages";
import { getAuthEnvironment } from "@/shared/env/server";
import { toLocale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang Đăng nhập theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: identityMessages[toLocale(lang)].pages.login.metaTitle };
}

// UI-02: a typed or redirected /login shows the landing page with the sign-in popup open.
// Plan 36 G2: static; the popup reads the query string in the browser.
/** Trang Đăng nhập: hiện landing page kèm hộp thoại đăng nhập. */
export default async function LoginPage({ params }: LangParams) {
  const environment = getAuthEnvironment();
  const locale = toLocale((await params).lang);
  return (
    <>
      <LandingPage locale={locale} />
      <AuthRouteModal
        mode="login"
        closeHref="/"
        googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
      />
    </>
  );
}
