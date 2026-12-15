import type { Metadata } from "next";

import { OfflineTrips } from "@/modules/planning/ui/offline-trips";
import { planningMessages } from "@/modules/planning/ui/messages";
import { toLocale } from "@/shared/i18n/locales";
import { Brand } from "@/shared/layout/brand";
import { PageContainer } from "@/shared/layout/page-container";

type LangParams = { params: Promise<{ lang: string }> };

/** Tạo tiêu đề trang chuyến đi đã lưu; trang này không để công cụ tìm kiếm lập chỉ mục. */
export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  return { title: planningMessages[toLocale(lang)].offline.metaTitle, robots: { index: false } };
}

// Plan 40 K4: static, so the service worker can keep one copy per language. It shows no account
// data: the trips come from this device (IndexedDB), read in the browser.
/** Trang các chuyến đi đã lưu, mở được khi không có mạng. */
export default async function OfflinePage({ params }: LangParams) {
  const locale = toLocale((await params).lang);
  return (
    <>
      <header className="py-4">
        <PageContainer>
          <Brand href="/" locale={locale} />
        </PageContainer>
      </header>
      <PageContainer as="main" className="max-w-3xl pb-16 pt-4">
        <OfflineTrips />
      </PageContainer>
    </>
  );
}
