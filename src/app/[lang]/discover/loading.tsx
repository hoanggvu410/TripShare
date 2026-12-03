"use client";

import { Compass } from "lucide-react";

import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { Card } from "@/shared/ui/card";

// A Client Component so it reads the locale from the LocaleProvider: loading files get no params.
/** Giao diện đang tải của trang Khám phá. */
export default function DiscoverLoading() {
  const t = useMessages(exploreMessages).loading;
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="pb-16">
        {/* Khối đầu trang đang tải */}
        <section className="py-16 text-center sm:py-24" aria-labelledby="discover-loading-heading">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Compass
              className="size-6 animate-pulse motion-reduce:animate-none"
              aria-hidden="true"
            />
          </span>
          <h1
            id="discover-loading-heading"
            className="mt-5 font-display text-3xl font-bold tracking-tight"
          >
            {t.title}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground" role="status" aria-live="polite">
            {t.body}
          </p>
        </section>
        {/* Khối danh sách đang tải */}
        <section aria-label={t.list} className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Card
              key={index}
              className="h-80 animate-pulse bg-surface-muted motion-reduce:animate-none"
            />
          ))}
        </section>
      </PageContainer>
    </>
  );
}
