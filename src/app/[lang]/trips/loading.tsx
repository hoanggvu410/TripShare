import { PageContainer } from "@/shared/layout/page-container";

/** Giao diện đang tải danh sách chuyến đi. */
export default function TripsLoading() {
  return (
    <PageContainer as="main" className="py-10" aria-busy="true">
      <div className="h-10 w-72 animate-pulse rounded-control bg-surface-muted motion-reduce:animate-none" />
      <div className="mt-8 space-y-3">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="h-28 animate-pulse rounded-card border border-border bg-surface-muted motion-reduce:animate-none"
          />
        ))}
      </div>
    </PageContainer>
  );
}
