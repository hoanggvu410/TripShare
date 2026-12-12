/** Account deletion (2026-12-13): what the confirmation dialog lists before the account goes. */
export interface AccountDeletionPreview {
  /** Trips owned with no other active member: deleted with everything in them. */
  deletedTrips: string[];
  /** Trips owned with other members: the member who joined first becomes the owner. */
  transferredTrips: Array<{ name: string; newOwnerName: string | null }>;
  /** Trips the user is a member of: they leave; expenses stay under "Former member". */
  leftTripCount: number;
  /** Published plans taken off Explore. */
  publishedPlanCount: number;
}
