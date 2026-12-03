"use client";

import { CircleAlert, RotateCcw } from "lucide-react";

import { detailMessages } from "@/modules/community/ui/detail/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

/** Giao diện lỗi của trang chi tiết plan công khai. */
export default function PublicPlanError({ reset }: { reset: () => void }) {
  const t = useMessages(detailMessages).error;
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="py-10 sm:py-16">
        <Card
          role="alert"
          variant="dashed"
          className="mx-auto flex min-h-96 max-w-2xl flex-col items-center justify-center px-6 text-center"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-coral-soft text-coral">
            <CircleAlert aria-hidden="true" className="size-7" />
          </span>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {t.title}
          </h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">{t.body}</p>
          {/* Nút Thử lại */}
          <Button type="button" className="mt-6" onClick={reset}>
            <RotateCcw aria-hidden="true" />
            {t.retry}
          </Button>
        </Card>
      </PageContainer>
    </>
  );
}
