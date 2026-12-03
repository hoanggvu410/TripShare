"use client";

import { detailMessages } from "@/modules/community/ui/detail/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";

// A Client Component so it reads the locale from the LocaleProvider: loading files get no params.
/** Giao diện đang tải của trang chi tiết plan công khai. */
export default function PublicPlanLoading() {
  const t = useMessages(detailMessages).loading;
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="py-5 sm:py-8">
        <div role="status" aria-label={t.label} aria-busy="true" className="space-y-8">
          <span className="sr-only">{t.text}</span>
          <div className="h-80 animate-pulse rounded-card-lg bg-primary-soft motion-reduce:animate-none sm:h-96" />
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="space-y-5">
              <div className="h-10 w-64 animate-pulse rounded-control bg-surface-muted motion-reduce:animate-none" />
              <div className="h-52 animate-pulse rounded-card bg-surface-muted motion-reduce:animate-none" />
              <div className="h-52 animate-pulse rounded-card bg-surface-muted motion-reduce:animate-none" />
            </div>
            <div className="h-96 animate-pulse rounded-card bg-surface-muted motion-reduce:animate-none" />
          </div>
        </div>
      </PageContainer>
    </>
  );
}
