import type { Metadata } from "next";

import { AuthRouteModal } from "@/app/[lang]/(landing)/_components/auth-route-modal";
import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { identityMessages } from "@/modules/identity/ui/messages";
import { getAuthEnvironment } from "@/shared/env/server";
import { toLocale } from "@/shared/i18n/locales";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang Đăng ký theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: identityMessages[toLocale(lang)].pages.register.metaTitle };
}

// UI-02: a typed or redirected /register shows the landing page with the sign-up popup open.
// Plan 36 G2: static; the popup reads the query string in the browser.
/** Trang Đăng ký: hiện landing page kèm hộp thoại đăng ký. */
export default async function RegisterPage({ params }: LangParams) {
  const environment = getAuthEnvironment();
  const locale = toLocale((await params).lang);
  return (
    <>
      <LandingPage locale={locale} />
      <AuthRouteModal
        mode="register"
        closeHref="/"
        googleEnabled={Boolean(environment.AUTH_GOOGLE_ID && environment.AUTH_GOOGLE_SECRET)}
      />
    </>
  );
}
