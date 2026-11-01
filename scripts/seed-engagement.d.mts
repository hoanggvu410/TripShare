// Types for the integration test that imports the seed script.
import type { Client } from "pg";

export declare const SEED_USER_PREFIX: string;
export declare const SEED_TRAVELERS: string[];
export declare const SEED_COMMENTS: string[];

export declare function seededRandom(seed: string): () => number;
export declare function engagementFor(publicPlanId: string): {
  likes: number;
  views: number;
  comments: number;
};

export type SeedEngagementRow =
  | { id: string; skipped: true }
  | { id: string; skipped: false; likes: number; views: number; comments: number };

export declare function seedEngagement(
  client: Client,
  options?: { authorEmail?: string; dryRun?: boolean; now?: Date },
): Promise<SeedEngagementRow[]>;

export declare function removeSeededEngagement(client: Client): Promise<{ plans: number }>;
