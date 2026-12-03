"use client";

import { tripPagesMessages } from "@/app/[lang]/trips/messages";
import { useMessages } from "@/shared/i18n/locale-provider";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { cn } from "@/shared/utils";

/** Khối xám giả khi đang tải. */
function Block({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-card bg-surface-muted motion-reduce:animate-none",
        className,
      )}
    />
  );
}

const bodies = {
  plan: (
    <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-3">
        <Block className="h-24" />
        {Array.from({ length: 5 }, (_, index) => (
          <Block key={index} className="h-16" />
        ))}
      </div>
      <Block className="min-h-[28rem]" />
    </div>
  ),
  expenses: (
    <div className="mt-8 space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <Block key={index} className="h-28" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Block key={index} className="h-24" />
          ))}
        </div>
        <Block className="h-72" />
      </div>
    </div>
  ),
  members: (
    <div className="mt-8 grid gap-7 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
      <div className="space-y-2">
        {Array.from({ length: 3 }, (_, index) => (
          <Block key={index} className="h-20" />
        ))}
      </div>
      <Block className="h-56" />
    </div>
  ),
} as const;

/**
 * Loading state for the Plan, Expenses and Members tabs; mirrors the workspace shell. A client
 * component: loading.tsx gets no params, so the status text follows the LocaleProvider.
 */
/** Khung đang tải của các tab chuyến đi. */
export function TripWorkspaceSkeleton({
  layout,
}: {
  /** Ignored since Wave J: the text follows `layout` and the locale (same English text). */
  label?: string;
  layout: keyof typeof bodies;
}) {
  const label = useMessages(tripPagesMessages).loading[layout];
  return (
    <>
      {/* Thanh điều hướng trên cùng */}
      <GlobalNavbar />
      <PageContainer as="main" className="pb-16">
        <p role="status" aria-live="polite" className="pt-5 text-sm text-muted-foreground">
          {label}
        </p>
        <div aria-hidden="true">
          <div className="mt-3 flex items-center justify-between">
            <Block className="h-5 w-36" />
            <Block className="h-9 w-40" />
          </div>
          <Block className="mt-6 h-10 w-80 max-w-full" />
          <Block className="mt-3 h-5 w-64 max-w-full" />
          <div className="mt-6 flex gap-7 border-b border-border pb-3">
            {Array.from({ length: 4 }, (_, index) => (
              <Block key={index} className="h-5 w-20" />
            ))}
          </div>
          {bodies[layout]}
        </div>
      </PageContainer>
    </>
  );
}
