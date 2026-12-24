export interface PublicPlanSnapshotPlaceV1 {
  key: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  category: string | null;
}

export interface PublicPlanSnapshotItemV1 {
  placeKey: string;
  order: number;
  startTime: string | null;
  notes: string | null;
}

export interface PublicPlanSnapshotDayV1 {
  dayIndex: number;
  notes: string | null;
  items: PublicPlanSnapshotItemV1[];
}

export interface PublicPlanSnapshotV1 {
  schemaVersion: 1;
  /** Trip-wide notes, present only when the owner wrote some before publishing. */
  notes?: string;
  places: PublicPlanSnapshotPlaceV1[];
  days: PublicPlanSnapshotDayV1[];
}

import type { PhotoViewDto } from "@/modules/trips/domain/photos";

/** Wave I (plan 38 I-D1): per-person-per-day spend in VND; LOW < 800,000 <= MEDIUM <= 2,500,000 < HIGH. */
export type PublicPlanSpendTier = "LOW" | "MEDIUM" | "HIGH";

export interface PublicPlanSpendDto {
  /** null: the currency has no rate in the static table (I-D2). */
  tier: PublicPlanSpendTier | null;
  /** Trip currency at publish time. */
  currency: string;
  /** Canonical decimal string of the sum of the Trip's Expenses. */
  total: string;
  /** Canonical decimal string, rounded down. */
  perPersonPerDay: string;
}

export interface PublicPlanManagementDto {
  id: string;
  title: string;
  description: string | null;
  destination: string;
  durationDays: number;
  author: { name: string };
  status: "PUBLISHED" | "UNPUBLISHED";
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
  snapshot: PublicPlanSnapshotV1;
  /** Catalog key copied from the Trip at the last publish/republish (M9-F5). */
  coverKey: string | null;
  /** Wave D: ids of the Trip photos made public at the last publish/republish, in public order. */
  publishedPhotoIds: string[];
  /** Wave I: Trip member count at the last publish; null only for rows without a source Trip. */
  groupSize: number | null;
  /** Wave I: the owner chose "Show total cost" at the last publish (I-D3). */
  showSpend: boolean;
  /** Wave I: null when hidden, when the Trip had no Expense, or published before Wave I. */
  spend: PublicPlanSpendDto | null;
  /** Plan 41 L14c: an admin removed the plan; publishing again is refused until reinstated. */
  removed: boolean;
}

export interface PublicPlanListItemDto {
  id: string;
  title: string;
  description: string | null;
  destination: string;
  durationDays: number;
  author: { name: string };
  publishedAt: string;
  /** Catalog key; the UI falls back to the marble cover when it is unknown (M9-F5). */
  coverKey: string | null;
  /** Wave D: the first public photo of the plan (D-D7); wins over `coverKey` when present. */
  coverPhoto: PhotoViewDto | null;
  engagement: PublicPlanEngagementDto;
  /** Wave I: Trip member count at the last publish (I-D3: always public, a number only). */
  groupSize: number | null;
  /** Wave I: null when hidden, when the Trip had no Expense, or published before Wave I. */
  spend: PublicPlanSpendDto | null;
}

export interface PublicPlanEngagementDto {
  likeCount: number;
  viewCount: number;
  /** Visible comments only: not deleted, author not BANNED (plan 31 B-D8). */
  commentCount: number;
  /** Trips that still exist and were cloned from this plan. */
  cloneCount: number;
}

export interface PublicPlanLikeDto {
  liked: boolean;
  likeCount: number;
}

export interface PublicCommentAuthorDto {
  name: string;
  /** True for DELETED accounts; the name is then "Deleted user". */
  deleted: boolean;
  /** 16 hex chars of sha256("comment-author:" + userId); seeds the generated avatar. */
  avatarSeed: string;
}

export interface PublicCommentDto {
  id: string;
  content: string;
  createdAt: string;
  author: PublicCommentAuthorDto;
  /** Viewer wrote this comment. */
  isMine: boolean;
  /** Viewer wrote it or authored the plan. */
  canDelete: boolean;
}

export interface PublicCommentListDto {
  items: PublicCommentDto[];
  nextCursor: string | null;
}

export interface CreatePublicCommentRequest {
  content: string;
}

export interface PublicPlanListDto {
  items: PublicPlanListItemDto[];
  nextCursor: string | null;
}

export interface PublicPlanDetailDto extends PublicPlanListItemDto {
  snapshot: PublicPlanSnapshotV1;
  /** Wave D: every public photo, in public order (first = cover). */
  photos: PhotoViewDto[];
  /** null for signed-out viewers. */
  likedByMe: boolean | null;
}

export interface ClonePublicPlanRequest {
  startDate: string;
  name?: string;
  currency?: string;
}

export interface CloneTripDto {
  id: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  currency: string;
  planMode: "EDIT";
  currentUserRole: "OWNER";
  attribution: {
    publicPlanId: string;
    authorName: string;
    publicLinkAvailable: true;
  };
}
