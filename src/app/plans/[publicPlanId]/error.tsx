"use client";

import { CircleAlert, RotateCcw } from "lucide-react";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function PublicPlanError({ reset }: { reset: () => void }) {
  return (
    <>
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
          <h1 className="mt-5 text-2xl font-bold tracking-tight sm:text-3xl">
            We couldn&apos;t load this plan
          </h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
            A temporary error interrupted this public plan. Try loading it again.
          </p>
          <Button type="button" className="mt-6" onClick={reset}>
            <RotateCcw aria-hidden="true" />
            Try again
          </Button>
        </Card>
      </PageContainer>
    </>
  );
}
