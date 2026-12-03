"use client";

import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

/** Giao diện lỗi của trang Khám phá, có nút thử lại. */
export default function DiscoverError({ reset }: { reset: () => void }) {
  const t = useMessages(exploreMessages).error;
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="py-16">
        <Card variant="dashed" className="mx-auto max-w-2xl text-center" role="alert">
          <h1 className="font-display text-2xl font-semibold leading-[1.2]">{t.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t.body}</p>
          {/* Nút Thử lại */}
          <Button className="mt-5" onClick={reset}>
            {t.retry}
          </Button>
        </Card>
      </PageContainer>
    </>
  );
}
