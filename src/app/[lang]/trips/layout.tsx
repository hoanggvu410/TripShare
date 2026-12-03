import type { Metadata } from "next";

import { requireCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

/** Bắt buộc đăng nhập trước khi vào khu vực chuyến đi. */
export default async function TripsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireCurrentUser();
  return children;
}
