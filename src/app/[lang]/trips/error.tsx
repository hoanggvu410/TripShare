"use client";

import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

/** Giao diện lỗi của trang danh sách chuyến đi. */
export default function TripsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useMessages(tripPagesMessages).listError;
  return (
    <main id="main-content" className="mx-auto max-w-2xl px-4 py-16">
      <Card variant="dashed" className="text-center">
        <h1 className="font-display text-2xl font-semibold leading-[1.2]">{t.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.body}</p>
        {/* Nút Thử lại */}
        <Button className="mt-5" onClick={reset}>
          {t.retry}
        </Button>
      </Card>
    </main>
  );
}
