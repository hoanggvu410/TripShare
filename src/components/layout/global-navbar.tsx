"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Plus } from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface GlobalNavItem {
  label: string;
  href: string;
  activeMatch?: "exact" | "prefix" | "none";
}

export interface GlobalNavbarProps extends React.HTMLAttributes<HTMLElement> {
  navItems?: GlobalNavItem[];
  activeHref?: string;
  dashboardHref?: `/trips/${string}`;
  newTripHref?: string;
  profileHref?: string;
  user?: Readonly<{
    name: string;
    avatarUrl?: string;
  }>;
}

export function GlobalNavbar({
  navItems,
  activeHref,
  dashboardHref,
  newTripHref,
  profileHref,
  user,
  className,
  ...props
}: GlobalNavbarProps) {
  const pathname = usePathname();
  const currentPath = activeHref ?? pathname;
  const defaultNavItems: GlobalNavItem[] = [];

  if (dashboardHref) {
    defaultNavItems.push({ label: "Dashboard", href: dashboardHref, activeMatch: "exact" });
  }
  defaultNavItems.push({ label: "Your Trips", href: "/trips", activeMatch: "exact" });
  defaultNavItems.push({ label: "Discover", href: "/discover", activeMatch: "prefix" });

  const resolvedNavItems = navItems ?? defaultNavItems;

  const isActive = ({ href, activeMatch = "prefix" }: GlobalNavItem) => {
    if (activeMatch === "none") return false;
    if (activeMatch === "exact") return currentPath === href;
    return currentPath === href || (href !== "/" && currentPath.startsWith(`${href}/`));
  };

  return (
    <header className={cn("sticky top-0 z-40 py-3", className)} {...props}>
      <PageContainer>
        <div className="flex h-16 items-center justify-between rounded-nav border border-border bg-surface/95 px-4 shadow-card backdrop-blur sm:px-5">
          <div className="flex min-w-0 items-center gap-8">
            <Link
              href="/trips"
              className="flex items-center gap-2 rounded-control font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <span className="flex size-9 items-center justify-center rounded-control bg-primary text-primary-foreground shadow-xs">
                <Image
                  src="/brand/tripshare-mark.svg"
                  alt=""
                  width={20}
                  height={20}
                  aria-hidden="true"
                />
              </span>
              <span className="text-lg">TripShare</span>
            </Link>

            <nav aria-label="Global navigation" className="hidden items-center gap-1 md:flex">
              {resolvedNavItems.map((item) => (
                <Link
                  key={`${item.label}:${item.href}`}
                  href={item.href}
                  aria-current={isActive(item) ? "page" : undefined}
                  className={cn(
                    "rounded-full px-4 py-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                    isActive(item) &&
                      "bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground",
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          {newTripHref || user ? (
            <div className="hidden items-center gap-3 md:flex">
              {newTripHref ? (
                <Button asChild variant="accent" size="sm">
                  <Link href={newTripHref}>
                    <Plus aria-hidden="true" />
                    New Trip
                  </Link>
                </Button>
              ) : null}
              {user ? (
                profileHref ? (
                  <Link
                    href={profileHref}
                    aria-label={`Open ${user.name}'s profile`}
                    className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <Avatar name={user.name} src={user.avatarUrl} />
                  </Link>
                ) : (
                  <span aria-label={user.name} title={user.name} className="rounded-full">
                    <Avatar name={user.name} src={user.avatarUrl} />
                  </span>
                )
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center gap-2 md:hidden">
            {user ? (
              profileHref ? (
                <Link
                  href={profileHref}
                  aria-label={`Open ${user.name}'s profile`}
                  className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                </Link>
              ) : (
                <span aria-label={user.name} title={user.name} className="rounded-full">
                  <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                </span>
              )
            ) : null}
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open navigation menu">
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right">
                <SheetHeader>
                  <SheetTitle>Navigate TripShare</SheetTitle>
                  <SheetDescription>
                    Open public plans, your private trips or the current Trip dashboard.
                  </SheetDescription>
                </SheetHeader>
                <nav aria-label="Mobile navigation" className="flex flex-col gap-2">
                  {resolvedNavItems.map((item) => (
                    <Button
                      key={`${item.label}:${item.href}`}
                      asChild
                      variant={isActive(item) ? "primary" : "ghost"}
                      className="justify-start"
                    >
                      <Link href={item.href} aria-current={isActive(item) ? "page" : undefined}>
                        {item.label}
                      </Link>
                    </Button>
                  ))}
                  {newTripHref ? (
                    <Button asChild variant="accent" className="mt-2 justify-start">
                      <Link href={newTripHref}>
                        <Plus aria-hidden="true" />
                        New Trip
                      </Link>
                    </Button>
                  ) : null}
                  {profileHref ? (
                    <Button asChild variant="secondary" className="justify-start">
                      <Link href={profileHref}>Profile</Link>
                    </Button>
                  ) : null}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </PageContainer>
    </header>
  );
}
