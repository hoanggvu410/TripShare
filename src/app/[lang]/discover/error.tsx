"use client";

import { exploreMessages } from "@/modules/community/ui/explore/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

export default function DiscoverError({ reset }: { reset: () => void }) {
  const t = useMessages(exploreMessages).error;
  return (
    <>
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="py-16">
        <Card variant="dashed" className="mx-auto max-w-2xl text-center" role="alert">
          <h1 className="font-display text-2xl font-semibold leading-[1.2]">{t.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t.body}</p>
          <Button className="mt-5" onClick={reset}>
            {t.retry}
          </Button>
        </Card>
      </PageContainer>
    </>
  );
}
