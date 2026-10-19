import type { Metadata } from "next";
import { Mail, UserRound } from "lucide-react";

import { SignOutButton, ThemeControl } from "@/modules/identity/ui/account-controls";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { Avatar } from "@/shared/ui/avatar";
import { Card } from "@/shared/ui/card";
import { requireCurrentUser } from "@/modules/identity/session";

export const metadata: Metadata = { title: "Profile · TripShare" };

export default async function ProfilePage() {
  const user = await requireCurrentUser();
  const displayName = user.name ?? "Traveler";

  return (
    <>
      <GlobalNavbar
        activeHref="/profile"
        profileHref="/profile"
        user={{ id: user.id, name: displayName, avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-16 pt-8 sm:pt-12">
        <div className="mx-auto max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Account</p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-[1.2] tracking-[-0.015em]">
            Your profile
          </h1>
          <p className="mt-3 text-muted-foreground">
            Review your account details and choose the appearance that suits you.
          </p>

          <Card variant="elevated" className="mt-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <Avatar
                name={displayName}
                seed={user.id}
                src={user.image ?? undefined}
                size="lg"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <UserRound className="size-4" aria-hidden /> Personal details
                </div>
                <p className="mt-1 truncate text-xl font-bold">{displayName}</p>
                <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                  <Mail className="size-4" aria-hidden />
                  <span className="truncate">{user.email}</span>
                </div>
              </div>
            </div>
          </Card>

          <Card className="mt-5">
            <h2 className="text-lg font-bold">Preferences</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Your appearance preference is saved only on this device.
            </p>
            <div className="mt-5 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
              <ThemeControl />
              <SignOutButton />
            </div>
          </Card>
        </div>
      </PageContainer>
    </>
  );
}
