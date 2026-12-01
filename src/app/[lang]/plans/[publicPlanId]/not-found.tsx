import Link from "next/link";

import { OffTheMap } from "@/app/[lang]/_components/off-the-map";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { buttonVariants } from "@/shared/ui/button";

export default function PublicPlanNotFound() {
  return (
    <>
      <GlobalNavbar activeHref="/discover" />
      <PageContainer as="main">
        <OffTheMap
          title="Itinerary not found"
          description="It may no longer be shared, or the link is wrong."
        >
          <Link href="/discover" className={buttonVariants({ size: "lg" })}>
            Explore itineraries
          </Link>
        </OffTheMap>
      </PageContainer>
    </>
  );
}
