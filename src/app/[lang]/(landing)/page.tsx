import type { Metadata } from "next";

import { LandingPage } from "@/app/[lang]/(landing)/_components/landing-page";
import { landingMessages } from "@/app/[lang]/(landing)/_components/messages";
import { toLocale } from "@/shared/i18n/locales";

// Typed by hand: CI runs `tsc` before `next build` generates PageProps.
type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề và mô tả trang chủ theo ngôn ngữ. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const t = landingMessages[toLocale((await params).lang)];
  return { title: t.metaTitle, description: t.metaDescription };
}

// Plan 36 G2: static (served from the CDN), one page per `[lang]` (plan 39 J-D3). The browser
// picks the signed-in buttons. The locale comes from params only: no cookie or header read here.
/** Trang chủ. */
export default async function HomePage({ params }: LangParams) {
  return <LandingPage locale={toLocale((await params).lang)} />;
}
