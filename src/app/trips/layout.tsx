import type { Metadata } from "next";

import { requireCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function TripsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireCurrentUser();
  return children;
}
