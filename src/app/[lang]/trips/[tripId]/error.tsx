"use client";

import Link from "next/link";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { Button } from "@/shared/ui/button";

/** Giao diện lỗi của trang chuyến đi. */
export default function TripOverviewError({ reset }: { reset: () => void }) {
  const t = useMessages(tripPagesMessages).tripError;
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar />
      <main
        id="main-content"
        className="mx-auto w-full max-w-screen-xl px-4 py-16 sm:px-6 xl:px-10"
      >
        {/* Khối báo lỗi */}
        <section role="alert" className="mx-auto max-w-xl text-center">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">{t.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">{t.body}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {/* Nút Thử lại */}
            <Button onClick={reset}>{t.retry}</Button>
            {/* Nút quay lại danh sách chuyến đi */}
            <Button asChild variant="secondary">
              <Link href="/trips">{t.backToTrips}</Link>
            </Button>
          </div>
        </section>
      </main>
    </>
  );
}
