import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { TripOverviewStyles } from "@/app/trips/[tripId]/_components/overview/trip-overview-styles";

export default function TripOverviewLoading() {
  return (
    <>
      <TripOverviewStyles />
      <GlobalNavbar />
      <main
        id="main-content"
        className="trip-overview mx-auto mt-3 mb-12 w-full max-w-[1360px] rounded-[32px] px-5 py-6 sm:w-[calc(100%-48px)] sm:px-7 sm:py-7 xl:px-8"
      >
        <p role="status" aria-live="polite" className="mb-6 text-sm text-[var(--ov-muted)]">
          Loading trip overview…
        </p>
        <div className="trip-overview-grid" aria-hidden="true">
          {Array.from({ length: 7 }, (_, index) => (
            <div
              key={index}
              className={`ov-card animate-pulse bg-[var(--ov-soft)] motion-reduce:animate-none ${["ov-hero", "ov-spend", "ov-recent", "ov-departure", "ov-map", "ov-itinerary", "ov-people"][index]}`}
            />
          ))}
        </div>
      </main>
    </>
  );
}
