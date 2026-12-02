"use client";

import Link from "next/link";

import { OffTheMap } from "@/app/[lang]/_components/off-the-map";
import { detailMessages } from "@/modules/community/ui/detail/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { buttonVariants } from "@/shared/ui/button";

// A Client Component so it reads the locale from the LocaleProvider: not-found files get no params.
export default function PublicPlanNotFound() {
  const t = useMessages(detailMessages).notFound;
  return (
    <>
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main">
        <OffTheMap title={t.title} description={t.body}>
          <Link href="/discover" className={buttonVariants({ size: "lg" })}>
            {t.explore}
          </Link>
        </OffTheMap>
      </PageContainer>
    </>
  );
}
