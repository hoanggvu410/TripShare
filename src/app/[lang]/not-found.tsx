import Link from "next/link";

import { OffTheMap } from "@/app/[lang]/_components/off-the-map";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { buttonVariants } from "@/shared/ui/button";

export default function NotFound() {
  return (
    <>
      <GlobalNavbar />
      <PageContainer as="main">
        <OffTheMap
          title="Off the map."
          description="This page moved, or the link is old. Your trips are still where you left them."
        >
          <Link href="/trips" className={buttonVariants({ size: "lg" })}>
            Go to My Trips
          </Link>
          <Link href="/discover" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            Explore plans
          </Link>
        </OffTheMap>
      </PageContainer>
    </>
  );
}
