"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { NotificationBell } from "@/modules/identity/ui/notification-bell";
import { useViewer } from "@/modules/identity/ui/viewer";
import { Menu, Plus, UserRound } from "lucide-react";

import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import { stripLocalePrefix } from "@/shared/i18n/locales";
import { Brand } from "@/shared/layout/brand";
import { ExpenseTripPicker } from "@/shared/layout/expense-trip-picker";
import { LocaleSelect } from "@/shared/layout/locale-select";
import { layoutMessages } from "@/shared/layout/messages";
import { PageContainer } from "@/shared/layout/page-container";
import { Avatar } from "@/shared/ui/avatar";
import { Button, buttonVariants } from "@/shared/ui/button";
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
  label: "explore" | "myTrips";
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
  { label: "explore", href: "/discover", activeMatch: "prefix" },
  { label: "myTrips", href: "/trips", activeMatch: "prefix" },
];

// Ticket theme (UI-02): a plain bar of text links and one primary action.
const newTripClasses = buttonVariants({ variant: "primary" });

/**
 * The account control for a visitor whose name the page did not supply. Some routes (error and
 * loading pages) never pass `user`, so "no user" does not mean signed out: the browser decides
 * (hint cookie first, then the session). Signed out gets a labelled "Sign in" button, not just an
 * anonymous icon; a signed-in visitor keeps the neutral account icon.
 */
/** Khu vực tài khoản cho khách chưa đăng nhập. */
function GuestAccount({ accountHref, signInHref }: { accountHref: string; signInHref: string }) {
  const t = useMessages(layoutMessages).nav;
  const viewer = useViewer();
  if (viewer.signedIn) {
    return (
      /* Link tài khoản */
      <Link
        href={accountHref}
        aria-label={t.account}
        className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-surface-muted text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <UserRound size={18} aria-hidden="true" />
      </Link>
    );
  }
  return (
    /* Link Đăng nhập */
    <Link href={signInHref} className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
      {t.signIn}
    </Link>
  );
}

/** The mobile menu's account row: "Sign in" for a visitor who is not signed in. */
/** Link tài khoản trong menu di động. */
function SheetAccountLink({
  accountHref,
  signInHref,
  signedIn,
}: {
  accountHref: string;
  signInHref: string;
  signedIn: boolean;
}) {
  const t = useMessages(layoutMessages).nav;
  const viewer = useViewer();
  const known = signedIn || viewer.signedIn;
  return (
    /* Nút Đăng nhập hoặc tài khoản */
    <Button asChild variant="secondary" className="justify-start">
      <Link href={known ? accountHref : signInHref}>{known ? t.account : t.signIn}</Link>
    </Button>
  );
}

/** Thanh điều hướng chính của ứng dụng. */
export function GlobalNavbar({
  activeHref,
  newTripHref,
  profileHref,
  user,
  className,
  ...props
}: GlobalNavbarProps) {
  const locale = useLocale();
  const viewer = useViewer();
  const t = useMessages(layoutMessages).nav;
  // Prerendered pages see the rewritten path (/en/...); the address bar never shows it (J-D3).
  const pathname = stripLocalePrefix(usePathname() ?? "/");
  // Public plan detail belongs to Explore. A trip's Expenses tab belongs to Expenses (changed
  // 2026-11-05 at the user's request; it was My Trips under UI-01 D4); every other /trips/** route
  // belongs to My Trips.
  const currentPath = pathname.startsWith("/plans/") ? "/discover" : pathname;
  const onExpenses = /^\/trips\/[^/]+\/expenses(\/|$)/.test(currentPath);
  const resolvedNewTripHref = newTripHref === undefined ? "/trips/new" : newTripHref;
  // Some public routes do not pass user. Do not infer that the visitor is signed out.
  const accountHref = profileHref === undefined ? "/profile" : profileHref;
  // A visitor who signs in from here comes back to the page they were on.
  const signInHref =
    currentPath === "/" || currentPath.startsWith("/login") || currentPath.startsWith("/register")
      ? "/login"
      : `/login?callbackUrl=${encodeURIComponent(currentPath)}`;

  // Language lives in Settings (profile) for signed-in people; a visitor has no profile page.
  const showLanguage = !user && !viewer.signedIn;
  // Plan 40 K3: the bell only for someone signed in (static pages learn it after hydration).
  const showBell = Boolean(user) || viewer.signedIn;

  /** Kiểm tra mục menu đang được chọn. */
  const isActive = ({ href, activeMatch = "prefix" }: GlobalNavItem) => {
    if (activeMatch === "none" || onExpenses) return false;
    const path =
      activeHref && !currentPath.startsWith("/trips") && currentPath !== "/discover"
        ? activeHref
        : currentPath;
    if (activeMatch === "exact") return path === href;
    return path === href || (href !== "/" && path.startsWith(`${href}/`));
  };

  /** Một link trong menu. */
  const navLink = (item: GlobalNavItem, mobile = false) => (
    /* Link trong menu chính */
    <Link
      key={item.href}
      href={item.href}
      aria-current={isActive(item) ? "page" : undefined}
      className={cn(
        mobile
          ? "inline-flex min-h-11 items-center rounded-control px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          : "inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        isActive(item)
          ? mobile
            ? "bg-surface-raised text-foreground"
            : "text-foreground underline decoration-stamp decoration-[3px] underline-offset-[10px]"
          : "text-secondary-foreground hover:bg-surface-raised hover:text-foreground",
      )}
    >
      {t[item.label]}
    </Link>
  );

  /** Khu vực tài khoản trên thanh điều hướng. */
  const account = (mobile = false) =>
    !accountHref ? null : user ? (
      /* Link mở hồ sơ */
      <Link
        href={accountHref}
        aria-label={t.openProfile({ name: user.name })}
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
      <GuestAccount accountHref={accountHref} signInHref={signInHref} />
    );

  return (
    /* Thanh điều hướng trên cùng */
    <header className={cn("sticky top-0 z-40 bg-background py-4", className)} {...props}>
      <PageContainer>
        <div className="relative flex min-h-12 items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Brand locale={locale} />

          <div className="hidden items-center gap-2 lg:flex">
            {/* Menu chính (máy tính) */}
            <nav aria-label={t.main} className="flex items-center gap-1">
              {navigation.map((item) => navLink(item))}
              {/* Nút Chi phí */}
              <ExpenseTripPicker current={onExpenses} />
            </nav>
            {resolvedNewTripHref ? (
              /* Link Tạo chuyến đi mới */
              <Link href={resolvedNewTripHref} className={cn(newTripClasses, "ml-3")}>
                <Plus aria-hidden="true" />
                {t.newTrip}
              </Link>
            ) : null}
          </div>

          <div className="hidden items-center gap-3 justify-self-end lg:flex">
            {showLanguage ? <LocaleSelect size="compact" /> : null}
            {showBell ? <NotificationBell /> : null}
            {account()}
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            {showBell ? <NotificationBell /> : null}
            {account(true)}
            {/* Menu trượt trên điện thoại */}
            <Sheet>
              <SheetTrigger asChild>
                {/* Nút mở menu */}
                <Button variant="ghost" size="icon" aria-label={t.openMenu}>
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right">
                <SheetHeader>
                  <SheetTitle>{t.sheetTitle}</SheetTitle>
                  <SheetDescription className="sr-only">{t.sheetDescription}</SheetDescription>
                </SheetHeader>
                {/* Menu trên điện thoại */}
                <nav aria-label={t.mobile} className="flex flex-col gap-2 overflow-y-auto">
                  {navigation.map((item) => navLink(item, true))}
                  {/* Mục Chi phí */}
                  <ExpenseTripPicker variant="inline" current={onExpenses} />
                  {resolvedNewTripHref ? (
                    /* Link Tạo chuyến đi mới */
                    <Link
                      href={resolvedNewTripHref}
                      className={cn(newTripClasses, "mt-2 justify-start")}
                    >
                      <Plus aria-hidden="true" />
                      {t.newTrip}
                    </Link>
                  ) : null}
                  {accountHref ? (
                    /* Link tài khoản */
                    <SheetAccountLink
                      accountHref={accountHref}
                      signInHref={signInHref}
                      signedIn={Boolean(user)}
                    />
                  ) : null}
                </nav>
                {showLanguage ? (
                  <div className="mt-auto flex items-center justify-between gap-3 border-t border-dashed border-border-strong pt-4">
                    {/* Both names, so a visitor who cannot read the current language still finds it. */}
                    <span
                      aria-hidden="true"
                      className="text-sm font-semibold text-secondary-foreground"
                    >
                      <span lang="en">Language</span> / <span lang="vi">Ngôn ngữ</span>
                    </span>
                    {/* Ô chọn ngôn ngữ */}
                    <LocaleSelect size="compact" />
                  </div>
                ) : null}
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </PageContainer>
    </header>
  );
}

/**
 * Plan 36 G2: the navbar of a static page, which cannot read the session on the server. The
 * account button shows the generic icon until the browser knows who is viewing, then the avatar.
 */
/** Thanh điều hướng cho trang tĩnh, đọc người dùng ở trình duyệt. */
export function StaticPageNavbar(props: Omit<GlobalNavbarProps, "user">) {
  const viewer = useViewer();
  const user = viewer.user
    ? { id: viewer.user.id, name: viewer.user.name, avatarUrl: viewer.user.image ?? undefined }
    : undefined;
  return <GlobalNavbar {...props} user={user} />;
}
