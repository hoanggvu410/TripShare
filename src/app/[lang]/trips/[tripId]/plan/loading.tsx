import { TripWorkspaceSkeleton } from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-skeleton";

export default function TripPlanLoading() {
  return <TripWorkspaceSkeleton label="Loading plan…" layout="plan" />;
}
