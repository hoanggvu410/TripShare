"use client";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function DiscoverError({ reset }: { reset: () => void }) {
  return (
    <>
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="py-16">
        <Card variant="dashed" className="mx-auto max-w-2xl text-center" role="alert">
          <h1 className="font-editorial text-2xl">Couldn&apos;t load itineraries</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Explore is temporarily unavailable. Your private trips are unaffected.
          </p>
          <Button className="mt-5" onClick={reset}>
            Try again
          </Button>
        </Card>
      </PageContainer>
    </>
  );
}
