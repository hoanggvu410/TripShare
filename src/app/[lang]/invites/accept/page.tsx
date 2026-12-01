import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { InviteAccept } from "@/modules/trips/ui/members/invite-accept";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils";
import { resolveCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = { title: "Join a trip · TripShare" };

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const returnTo = token ? `/invites/accept?token=${encodeURIComponent(token)}` : "/invites/accept";
  const user = await resolveCurrentUser();
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent(returnTo)}`);
  return (
    <>
      <GlobalNavbar
        activeHref="/trips"
        profileHref="/profile"
        user={{ id: user.id, name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="py-10 sm:py-16">
        <div className="mx-auto w-full max-w-[51rem]">
          {token ? (
            <InviteAccept token={token} email={user.email} />
          ) : (
            <div>
              <h1 className="font-display text-[2.75rem] font-extrabold leading-[0.95] tracking-[-0.04em] sm:text-[3.5rem]">
                This invitation link is incomplete
              </h1>
              <p className="mt-3 text-lg text-secondary-foreground">
                Ask the owner for the full link.
              </p>
              <Link
                className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "mt-7")}
                href="/trips"
              >
                Back to your trips
              </Link>
            </div>
          )}
        </div>
      </PageContainer>
    </>
  );
}
