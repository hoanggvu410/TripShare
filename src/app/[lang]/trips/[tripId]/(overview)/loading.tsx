"use client";

import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";

const block = "animate-pulse rounded-card-lg bg-surface-muted motion-reduce:animate-none";

// A client component: loading.tsx gets no params, so the locale comes from LocaleProvider.
/** Giao diện đang tải của trang tổng quan chuyến đi. */
export default function TripOverviewLoading() {
  const t = useMessages(tripPagesMessages).loading;
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar />
      <PageContainer as="main" className="pb-24 pt-8">
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {t.overview}
        </p>
        <div aria-hidden="true">
          <div className={`${block} mt-4 h-14 max-w-xl`} />
          <div className={`${block} mt-6 h-12`} />
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,8fr)_minmax(0,4.5fr)]">
            <div className="flex flex-col gap-6">
              <div className={`${block} h-32`} />
              <div className={`${block} h-80 bg-board/80`} />
              <div className={`${block} h-72`} />
            </div>
            <div className="flex flex-col gap-6">
              <div className={`${block} h-72`} />
              <div className={`${block} h-60`} />
              <div className={`${block} h-60`} />
            </div>
          </div>
        </div>
      </PageContainer>
    </>
  );
}
