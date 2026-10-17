import { TripWorkspaceSkeleton } from "@/app/trips/[tripId]/_components/workspace/trip-workspace-skeleton";

export default function TripExpensesLoading() {
  return <TripWorkspaceSkeleton label="Loading expenses…" layout="expenses" />;
}
