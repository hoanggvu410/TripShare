import Image from "next/image";
import Link from "next/link";

import { Brand } from "@/shared/layout/brand";
import { cn } from "@/shared/utils";

interface AuthTicketProps {
  /** The heading, already wrapped: an `h1` on a page, `DialogTitle` in the sign-in popup. */
  heading: React.ReactNode;
  /** Plain text, or an element already wrapped (`DialogDescription` in the popup). */
  description: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Shows the brand link above the form (the full pages only; the popup sits on the landing). */
  showBrand?: boolean;
  /** Sign in / Create account links above the heading (the full pages). */
  switcher?: React.ReactNode;
  /** "recovery" swaps the stub for the lost-ticket desk (forgot and reset password). */
  stub?: AuthStub;
  /**
   * "account" is the Sign in / Create account pair (A-D11, WA-F1): one fixed frame for both, so
   * switching between them never resizes the popup or the photo.
   */
  size?: "default" | "account";
  className?: string;
}

/**
 * The pair's one fixed frame (WA-F1): an explicit height, not a minimum, so the photo column can
 * never follow the form's height. Create account is the taller form: one field per row (four
 * rows, measured 2026-11-02 at about 715px of content with the paddings), plus room for one inline
 * status or error line; its buttons sit at the bottom of the frame. The frame is never taller than
 * the popup's room (`100dvh - 2rem`); on a screen shorter than the form (under about 830px) only
 * the form column scrolls, never the photo.
 */
const ACCOUNT_FRAME = "h-[min(50rem,calc(100dvh-2rem))] grid-rows-[minmax(0,1fr)]";

type AuthStub = "boarding" | "recovery";

const STUBS: Record<
  AuthStub,
  {
    image: string;
    alt: string;
    position: string;
    eyebrow: string;
    line: string;
    passLabel?: string;
    pass?: string;
    credit: string;
  }
> = {
  boarding: {
    image: "/landing/hoian.jpg",
    alt: "Lantern workshops lit up at night in Hội An",
    position: "object-[35%_60%]",
    eyebrow: "Boarding pass",
    line: "Your group saved you a seat.",
    passLabel: "Pass for",
    pass: "1 friend",
    credit: "Hội An at night · photo by dronepicr, CC BY 2.0",
  },
  recovery: {
    image: "/landing/hagiang.jpg",
    alt: "A road winding below the peaks of Mã Pí Lèng Pass",
    position: "object-center",
    eyebrow: "Lost ticket desk",
    line: "Happens to every traveler.",
    credit: "Mã Pí Lèng Pass · photo by Khánh Hmoong, CC BY 2.0",
  },
};

/**
 * The sign-in "boarding pass" (UI-02): a blue stub with the brand on the left, the form on the
 * right. Used by the full auth pages and by the landing page's sign-in popup.
 */
export function AuthTicket({
  heading,
  description,
  children,
  footer,
  showBrand = false,
  switcher,
  stub = "boarding",
  size = "default",
  className,
}: AuthTicketProps) {
  const art = STUBS[stub];
  const account = size === "account";
  return (
    <div
      className={cn(
        "grid w-full overflow-hidden rounded-[1.75rem] bg-surface shadow-elevated lg:grid-cols-[26.25rem_minmax(0,1fr)]",
        account && ACCOUNT_FRAME,
        className,
      )}
    >
      {/* The stub: Hội An at night under a neutral scrim, so the white copy always reads. */}
      <aside
        className={cn(
          "relative hidden flex-col justify-between gap-10 overflow-hidden bg-board p-9 text-board-foreground lg:flex",
          // The pair's photo fills the fixed frame; the other pages keep their own minimum.
          account ? "min-h-0" : "min-h-[40rem]",
        )}
      >
        <Image
          src={art.image}
          alt={art.alt}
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
          {art.eyebrow}
        </p>
        {/* The headline sits on the dark lower part of the photo, never over the busy middle. */}
        <div className="relative [text-shadow:0_2px_14px_rgb(0_0_0/0.45)]">
          <p className="mb-6 font-display text-[2.5rem] font-extrabold leading-[1.02] tracking-tight">
            {art.line}
          </p>
          {art.pass ? (
            <>
              <p className="text-sm opacity-90">{art.passLabel}</p>
              <p className="font-condensed text-[3.5rem] font-extrabold leading-none">{art.pass}</p>
            </>
          ) : null}
          <p className="mt-2 text-xs opacity-80 [text-shadow:none]">{art.credit}</p>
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
      {/* Content stays top-aligned, so the tabs and heading do not move between the pair. In the
          fixed frame this column is the only thing that may scroll (a screen too short for it). */}
      <div
        className={cn(
          "p-6 sm:px-12",
          account ? "flex min-h-0 flex-col overflow-y-auto sm:py-8" : "sm:py-11",
        )}
      >
        {showBrand ? <Brand href="/" className="mb-8" /> : null}
        {switcher}
        <header className="pr-10">
          {heading}
          {typeof description === "string" ? (
            <p className={authDescriptionClassName}>{description}</p>
          ) : (
            description
          )}
        </header>
        <div className={account ? "mt-6 flex flex-1 flex-col" : "mt-8"}>{children}</div>
        {footer ? <footer className="mt-7 border-t border-border pt-6">{footer}</footer> : null}
      </div>
    </div>
  );
}

export const authHeadingClassName =
  "font-display text-3xl font-extrabold leading-[1.05] tracking-tight sm:text-[2.75rem]";
export const authDescriptionClassName = "mt-3 text-sm leading-6 text-muted-foreground";

interface AuthShellProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Shows the Sign in / Create account switcher with this one current. */
  mode?: "login" | "register";
  /** Carried to the other mode's link. */
  callbackUrl?: string;
  stub?: AuthStub;
}

/** "Sign in / Create account" tabs. In the popup they `replace`, so Back still closes it. */
export function AuthSwitcher({
  mode,
  callbackUrl,
  replace = false,
}: {
  mode: "login" | "register";
  callbackUrl?: string;
  replace?: boolean;
}) {
  const query = callbackUrl ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : "";
  const item = (value: "login" | "register", label: string) => (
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
    <nav
      aria-label="Account"
      className="mb-5 inline-flex gap-1 self-start rounded-control bg-surface-muted p-1"
    >
      {item("login", "Sign in")}
      {item("register", "Create account")}
    </nav>
  );
}

export function AuthShell({
  title,
  description,
  children,
  footer,
  mode,
  callbackUrl,
  stub,
}: AuthShellProps) {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-screen w-full max-w-[66rem] items-center px-4 py-8 sm:px-6 sm:py-12"
    >
      <AuthTicket
        showBrand
        stub={stub}
        switcher={mode ? <AuthSwitcher mode={mode} callbackUrl={callbackUrl} /> : null}
        heading={<h1 className={authHeadingClassName}>{title}</h1>}
        description={description}
        footer={footer}
      >
        {children}
      </AuthTicket>
    </main>
  );
}
