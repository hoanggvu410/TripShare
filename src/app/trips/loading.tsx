import { PageContainer } from "@/components/layout/page-container";

export default function TripsLoading() {
  return (
    <PageContainer as="main" className="py-10" aria-busy="true">
      <div className="h-12 w-64 animate-pulse rounded-card bg-surface-muted" />
      <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="h-80 animate-pulse rounded-card border border-border bg-surface-muted"
          />
        ))}
      </div>
    </PageContainer>
  );
}
