// Types for the integration test that imports the sample data.
export interface SamplePlace {
  name: string;
  address: string;
  category: string;
  latitude: number;
  longitude: number;
}

export interface SamplePlan {
  slug: string;
  title: string;
  description: string;
  destination: string;
  coverKey: string | null;
  notes: string;
  places: Record<string, SamplePlace>;
  days: Array<{
    notes: string;
    items: Array<[placeKey: string, startTime: string, notes: string]>;
  }>;
}

export declare const SAMPLE_PLANS: SamplePlan[];
