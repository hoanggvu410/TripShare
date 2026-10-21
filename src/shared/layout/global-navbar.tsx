"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Plus, UserRound } from "lucide-react";

import { Brand } from "@/shared/layout/brand";
import { ExpenseTripPicker } from "@/shared/layout/expense-trip-picker";
import { PageContainer } from "@/shared/layout/page-container";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/sheet";
import { cn } from "@/shared/utils";

interface GlobalNavItem {
  label: string;
  href: string;
  activeMatch?: "exact" | "prefix" | "none";
}

export interface GlobalNavbarProps extends React.HTMLAttributes<HTMLElement> {
  activeHref?: string;
  newTripHref?: string;
  profileHref?: string;
  user?: Readonly<{
    /** User id; keys the generated default avatar so it matches the person elsewhere. */
    id?: string;
    name: string;
    avatarUrl?: string;
  }>;
}

const navigation: GlobalNavItem[] = [
  { label: "Explore", href: "/discover", activeMatch: "prefix" },
  { label: "My Trips", href: "/trips", activeMatch: "prefix" },
];

const newTripClasses =
  "inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-yellow bg-surface py-1.5 pl-1.5 pr-4 text-sm font-semibold text-foreground outline-none transition-[background-color,box-shadow,transform] hover:bg-yellow-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px";

export function GlobalNavbar({
  activeHref,
  newTripHref,
  profileHref,
  user,
  className,
  ...props
}: GlobalNavbarProps) {
  const pathname = usePathname();
  // Public plan detail belongs to Explore. Every /trips/** route, including a trip's Expenses
  // tab, belongs to My Trips (UI-01 D4); the Expenses picker is only a shortcut and is never
  // shown as the current area.
  const currentPath = pathname.startsWith("/plans/") ? "/discover" : pathname;
  const resolvedNewTripHref = newTripHref === undefined ? "/trips/new" : newTripHref;
  // Some public routes do not pass user. Do not infer that the visitor is signed out.
  const accountHref = profileHref === undefined ? "/profile" : profileHref;

  const isActive = ({ href, activeMatch = "prefix" }: GlobalNavItem) => {
    if (activeMatch === "none") return false;
    const path =
      activeHref && !currentPath.startsWith("/trips") && currentPath !== "/discover"
        ? activeHref
        : currentPath;
    if (activeMatch === "exact") return path === href;
    return path === href || (href !== "/" && path.startsWith(`${href}/`));
  };

  const navLink = (item: GlobalNavItem, mobile = false) => (
    <Link
      key={item.href}
      href={item.href}
      aria-current={isActive(item) ? "page" : undefined}
      className={cn(
        mobile
          ? "inline-flex min-h-11 items-center rounded-control px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          : "inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface-muted",
        isActive(item)
          ? "bg-primary-fill text-primary-foreground shadow-xs hover:text-primary-foreground"
          : "text-secondary-foreground hover:bg-surface-raised hover:text-foreground",
      )}
    >
      {item.label}
    </Link>
  );

  const account = (mobile = false) =>
    !accountHref ? null : user ? (
      <Link
        href={accountHref}
        aria-label={`Open ${user.name}'s profile`}
        className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <Avatar
          name={user.name}
          seed={user.id}
          src={user.avatarUrl}
          size={mobile ? "sm" : undefined}
        />
      </Link>
    ) : (
      <Link
        href={accountHref}
        aria-label="Account"
        className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-surface-muted text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <UserRound size={18} aria-hidden="true" />
      </Link>
    );

  return (
    <header
      className={cn("sticky top-0 z-40 bg-background/95 py-4 backdrop-blur", className)}
      {...props}
    >
      <PageContainer>
        <div className="relative flex min-h-12 items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Brand />

          <div className="hidden items-center gap-2 lg:flex">
            <nav
              aria-label="Main navigation"
              className="flex items-center gap-1 rounded-full border border-border bg-surface-muted p-1"
            >
              {navigation.map((item) => navLink(item))}
              <ExpenseTripPicker />
            </nav>
            {resolvedNewTripHref ? (
              <Link href={resolvedNewTripHref} className={cn(newTripClasses, "min-h-10")}>
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-yellow text-[#202940]">
                  <Plus className="size-4" aria-hidden="true" />
                </span>
                New Trip
              </Link>
            ) : null}
          </div>

          <div className="hidden justify-self-end lg:flex">{account()}</div>

          <div className="flex items-center gap-2 lg:hidden">
            {account(true)}
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open navigation menu">
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right">
                <SheetHeader>
                  <SheetTitle>TripShare navigation</SheetTitle>
                  <SheetDescription className="sr-only">
                    Explore, open your trips, or review trip expenses.
                  </SheetDescription>
                </SheetHeader>
                <nav aria-label="Mobile navigation" className="flex flex-col gap-2 overflow-y-auto">
                  {navigation.map((item) => navLink(item, true))}
                  <ExpenseTripPicker variant="inline" />
                  {resolvedNewTripHref ? (
                    <Link
                      href={resolvedNewTripHref}
                      className={cn(newTripClasses, "mt-2 min-h-11 justify-start")}
                    >
                      <span className="inline-flex size-7 items-center justify-center rounded-full bg-yellow text-[#202940]">
                        <Plus className="size-4" aria-hidden="true" />
                      </span>
                      New Trip
                    </Link>
                  ) : null}
                  {accountHref ? (
                    <Button asChild variant="secondary" className="justify-start">
                      <Link href={accountHref}>Account</Link>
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
