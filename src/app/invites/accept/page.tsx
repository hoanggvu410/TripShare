import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { GlobalNavbar } from "@/components/layout/global-navbar";
import { PageContainer } from "@/components/layout/page-container";
import { InviteAccept } from "@/components/members/invite-accept";
import { Card } from "@/components/ui/card";
import { resolveCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Join Trip · TripShare" };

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
        user={{ name: user.name ?? "Traveler", avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="py-12">
        <Card className="mx-auto max-w-lg" padding="lg">
          {token ? (
            <InviteAccept token={token} />
          ) : (
            <div className="text-center">
              <h1 className="text-2xl font-bold">Invite link is incomplete</h1>
              <p className="mt-3 text-sm text-muted-foreground">
                Ask the Trip owner for the complete invite link.
              </p>
              <Link
                className="mt-5 inline-flex font-semibold text-primary hover:underline"
                href="/trips"
              >
                Return to Your Trips
              </Link>
            </div>
          )}
        </Card>
      </PageContainer>
    </>
  );
}
