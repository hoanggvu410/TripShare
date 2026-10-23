// Types for the integration test that imports the seed script.
import type { Client } from "pg";

export declare const SAMPLE_AUTHOR: { id: string; name: string; email: string };

export declare function sampleTripId(slug: string): string;
export declare function samplePublicPlanId(slug: string): string;

export declare function seedSamplePlans(
  client: Client,
  options?: { now?: Date },
): Promise<{ plans: number; updatedTrips: number }>;
