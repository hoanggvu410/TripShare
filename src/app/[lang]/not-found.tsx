"use client";

import Link from "next/link";

import { OffTheMap } from "@/app/[lang]/_components/off-the-map";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { layoutMessages } from "@/shared/layout/messages";
import { PageContainer } from "@/shared/layout/page-container";
import { buttonVariants } from "@/shared/ui/button";

// A Client Component so it reads the locale from the LocaleProvider: not-found files get no
// params, and global-not-found.tsx renders it with its own provider.
/** Trang 404 chung. */
export default function NotFound() {
  const t = useMessages(layoutMessages).notFound;
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar />
      <PageContainer as="main">
        {/* Khung trang 404 */}
        <OffTheMap title={t.title} description={t.body}>
          {/* Link Chuyến đi của tôi */}
          <Link href="/trips" className={buttonVariants({ size: "lg" })}>
            {t.myTrips}
          </Link>
          {/* Link Khám phá */}
          <Link href="/discover" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            {t.explore}
          </Link>
        </OffTheMap>
      </PageContainer>
    </>
  );
}
