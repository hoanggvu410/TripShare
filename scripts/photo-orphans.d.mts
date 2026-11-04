// Types for the unit test that imports the orphan script.
export declare const PHOTO_PREFIX: string;
export declare const DEFAULT_GRACE_MINUTES: number;

export interface BlobEntry {
  pathname: string;
  url?: string;
  uploadedAt: Date | string;
}

export declare function findOrphans(
  blobs: BlobEntry[],
  rowKeys: Iterable<string>,
  options?: { now?: Date; graceMinutes?: number },
): BlobEntry[];

export declare function listAllPhotoBlobs(
  listBlobs?: (options: { prefix: string; cursor?: string; limit: number }) => Promise<{
    blobs: BlobEntry[];
    hasMore: boolean;
    cursor?: string;
  }>,
): Promise<BlobEntry[]>;
