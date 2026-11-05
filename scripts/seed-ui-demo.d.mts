// Types for the integration test that imports the demo seed.
import type { Client } from "pg";

export interface DemoPerson {
  id: string;
  name: string | null;
  email: string;
}

export interface DemoBuiltTrip {
  tripId: string;
  startDate: string;
  endDate: string;
  places: Array<{ id: string; key: string; name: string }>;
  days: Array<{ id: string; dayIndex: number; date: string; items: unknown[] }>;
}

export declare function seedDemoTrips(
  client: Client,
  options: {
    ownerEmail: string;
    memberList: Array<{ email: string; name: string | null }>;
    createMembers?: boolean;
    start: string;
    local: boolean;
    dryRun?: boolean;
  },
): Promise<{
  people: DemoPerson[];
  missing: DemoPerson[];
  built: DemoBuiltTrip[];
  coversAdded: number;
}>;
