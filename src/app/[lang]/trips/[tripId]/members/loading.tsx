import { TripWorkspaceSkeleton } from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-skeleton";

export default function TripMembersLoading() {
  return <TripWorkspaceSkeleton label="Loading members…" layout="members" />;
}
