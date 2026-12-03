"use client";

import Image from "next/image";
import Link from "next/link";

import { identityMessages } from "@/modules/identity/ui/messages";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import { Brand } from "@/shared/layout/brand";
import { cn } from "@/shared/utils";

// The parts of the auth ticket that carry text. Client leaves, so they read the locale from the
// root LocaleProvider both on the full auth pages (Server Components) and in the landing page's
// sign-in popup (a Client Component that passes no locale).

export type AuthStub = "boarding" | "recovery";

const STUB_ART: Record<AuthStub, { image: string; position: string }> = {
  boarding: { image: "/landing/hoian.jpg", position: "object-[35%_60%]" },
  recovery: { image: "/landing/hagiang.jpg", position: "object-center" },
};

/** The stub: the photo, its scrim and copy, and the perforation next to the form. */
/** Hình minh họa trên cuống vé. */
export function AuthStubArt({ stub, account }: { stub: AuthStub; account: boolean }) {
  const shell = useMessages(identityMessages).shell;
  const art = STUB_ART[stub];
  const copy = shell[stub];
  const pass = "pass" in copy ? copy : null;
  return (
    /* Cột hình minh họa trên cuống vé */
    <aside
      className={cn(
        "relative hidden flex-col justify-between gap-10 overflow-hidden bg-board p-9 text-board-foreground lg:flex",
        // The pair's photo fills the fixed frame; the other pages keep their own minimum.
        account ? "min-h-0" : "min-h-[40rem]",
      )}
    >
      <Image
        src={art.image}
        alt={copy.alt}
        fill
        // The stub is 420px wide but the photo covers its full height (640px or more), so a
        // landscape photo renders about 1,000–1,300px wide. A smaller hint made it blurry.
        sizes="1300px"
        // The photo is the largest thing on screen when sign-in opens; do not lazy-load it.
        loading="eager"
        className={cn("object-cover", art.position)}
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(180deg,rgb(10_14_26/0.6)_0%,rgb(10_14_26/0.08)_22%,rgb(10_14_26/0.1)_40%,rgb(10_14_26/0.78)_62%,rgb(10_14_26/0.94)_100%)]"
      />
      <p className="relative text-sm font-semibold opacity-90 [text-shadow:0_2px_14px_rgb(0_0_0/0.45)]">
        {copy.eyebrow}
      </p>
      {/* The headline sits on the dark lower part of the photo, never over the busy middle. */}
      <div className="relative [text-shadow:0_2px_14px_rgb(0_0_0/0.45)]">
        <p className="mb-6 font-display text-[2.5rem] font-extrabold leading-[1.02] tracking-tight">
          {copy.line}
        </p>
        {pass ? (
          <>
            <p className="text-sm opacity-90">{pass.passLabel}</p>
            <p className="font-condensed text-[3.5rem] font-extrabold leading-none">{pass.pass}</p>
          </>
        ) : null}
        <p className="mt-2 text-xs opacity-80 [text-shadow:none]">{copy.credit}</p>
      </div>
      {/* Perforation between the stub and the form. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-5 right-0 z-10 flex translate-x-1/2 flex-col justify-between"
      >
        {Array.from({ length: 16 }, (_, index) => (
          <span key={index} className="size-2.5 rounded-full bg-surface" />
        ))}
      </span>
    </aside>
  );
}

/** The brand link above the form on the full auth pages. */
/** Logo dẫn về trang chủ trên trang xác thực. */
export function AuthBrand() {
  return <Brand href="/" className="mb-8" locale={useLocale()} />;
}

/** "Sign in / Create account" tabs. In the popup they `replace`, so Back still closes it. */
/** Thanh chuyển giữa Đăng nhập và Đăng ký. */
export function AuthSwitcher({
  mode,
  callbackUrl,
  replace = false,
}: {
  mode: "login" | "register";
  callbackUrl?: string;
  replace?: boolean;
}) {
  const t = useMessages(identityMessages).shell;
  const query = callbackUrl ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : "";
  /** Một mục trong thanh chuyển. */
  const item = (value: "login" | "register", label: string) => (
    /* Link chuyển giữa đăng nhập và đăng ký */
    <Link
      href={`/${value}${query}`}
      replace={replace}
      aria-current={mode === value ? "page" : undefined}
      className={cn(
        "inline-flex min-h-10 items-center rounded-[0.625rem] px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
        mode === value
          ? "bg-surface text-foreground shadow-xs inset-ring inset-ring-control-selected-edge"
          : "text-secondary-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    /* Thanh chuyển Đăng nhập, Đăng ký */
    <nav
      aria-label={t.switcherLabel}
      className="mb-5 inline-flex gap-1 self-start rounded-control bg-surface-muted p-1"
    >
      {item("login", t.signIn)}
      {item("register", t.createAccount)}
    </nav>
  );
}
