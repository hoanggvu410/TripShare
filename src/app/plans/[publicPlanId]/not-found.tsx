import Link from "next/link";
import { Compass } from "lucide-react";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function PublicPlanNotFound() {
  return (
    <>
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main" className="py-10 sm:py-16">
        <Card
          variant="dashed"
          className="mx-auto flex min-h-96 max-w-2xl flex-col items-center justify-center px-6 text-center"
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Compass aria-hidden="true" className="size-7" />
          </span>
          <h1 className="mt-5 text-2xl font-bold tracking-tight sm:text-3xl">
            Itinerary not found
          </h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
            This itinerary may no longer be shared, or the link may be incorrect. You can still
            explore other community itineraries.
          </p>
          <Button asChild className="mt-6">
            <Link href="/discover">Explore itineraries</Link>
          </Button>
        </Card>
      </PageContainer>
    </>
  );
}
