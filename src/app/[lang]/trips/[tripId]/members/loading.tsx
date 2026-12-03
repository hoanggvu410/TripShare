import { TripWorkspaceSkeleton } from "@/app/[lang]/trips/[tripId]/_components/workspace/trip-workspace-skeleton";

/** Giao diện đang tải của tab Thành viên. */
export default function TripMembersLoading() {
  return <TripWorkspaceSkeleton layout="members" />;
}
