import type { Metadata } from "next";
import Link from "next/link";

import { SignOutButton, ThemeControl } from "@/modules/identity/ui/account-controls";
import { GlobalNavbar } from "@/shared/layout/global-navbar";
import { PageContainer } from "@/shared/layout/page-container";
import { Avatar } from "@/shared/ui/avatar";
import { requireCurrentUser } from "@/modules/identity/session";
import { listTripsForUser } from "@/modules/trips/server";

export const metadata: Metadata = { title: "Profile · TripShare" };

const panel = "mt-5 rounded-card-lg bg-surface p-6 shadow-[inset_0_0_0_1px_var(--border)]";
const panelHeading = "font-display text-2xl font-extrabold tracking-[-0.02em]";

export default async function ProfilePage() {
  const user = await requireCurrentUser();
  const displayName = user.name ?? "Traveler";
  const trips = await listTripsForUser(user.id);

  return (
    <>
      <GlobalNavbar
        activeHref="/profile"
        profileHref="/profile"
        user={{ id: user.id, name: displayName, avatarUrl: user.image ?? undefined }}
      />
      <PageContainer as="main" className="pb-24 pt-6 sm:pt-8">
        <div className="mx-auto max-w-[47.5rem]">
          <h1 className="font-display text-[2.625rem] font-extrabold leading-none tracking-[-0.035em] sm:text-[4rem]">
            Your profile
          </h1>

          {/* The passenger card: who you are on the main part, your trips on the stub. */}
          <section
            aria-label="Personal details"
            className="mt-7 grid rounded-card-lg bg-surface shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_13.75rem]"
          >
            <div className="flex min-w-0 items-center gap-5 p-5 sm:p-7">
              <Avatar
                name={displayName}
                seed={user.id}
                src={user.image ?? undefined}
                size="lg"
                className="size-[5.25rem] text-xl"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[0.8125rem] font-semibold text-muted-foreground">Passenger</p>
                <p className="mt-0.5 truncate font-display text-[2rem] font-extrabold leading-tight tracking-[-0.02em]">
                  {displayName}
                </p>
                <p className="mt-1 truncate text-secondary-foreground">{user.email}</p>
              </div>
            </div>
            <div className="ticket-stub relative flex flex-col justify-center gap-1 rounded-b-card-lg px-6 py-5 pr-12 sm:rounded-bl-none sm:rounded-r-card-lg sm:pl-7">
              <span
                aria-hidden="true"
                className="absolute -left-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-left-3.5 sm:-top-[13px]"
              />
              <span
                aria-hidden="true"
                className="absolute -right-[13px] -top-3.5 size-[26px] rounded-full bg-background sm:-bottom-[13px] sm:-left-3.5 sm:right-auto sm:top-auto"
              />
              <span className="font-condensed text-5xl font-extrabold leading-none">
                {trips.length}
              </span>
              <span className="font-bold">
                {trips.length === 1 ? "trip planned" : "trips planned"}
              </span>
              <Link
                href="/trips"
                className="mt-1.5 text-sm font-bold text-primary hover:underline hover:underline-offset-4"
              >
                Open My Trips →
              </Link>
            </div>
          </section>

          <section className={panel} aria-labelledby="appearance-heading">
            <h2 id="appearance-heading" className={panelHeading}>
              Appearance
            </h2>
            <p className="mb-3.5 mt-1 text-sm text-muted-foreground">Saved on this device only.</p>
            <ThemeControl />
          </section>

          <section className={panel} aria-labelledby="account-heading">
            <h2 id="account-heading" className={panelHeading}>
              Account
            </h2>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-4 pt-2">
              <div>
                <p className="font-bold">Sign out on this device</p>
                <p className="text-sm text-muted-foreground">Your trips stay saved.</p>
              </div>
              <SignOutButton />
            </div>
          </section>
        </div>
      </PageContainer>
    </>
  );
}
