import Image from "next/image";
import Link from "next/link";

import {
  LANDING_CREDITS,
  LANDING_POSTCARDS,
  LANDING_RECEIPT,
} from "@/app/[lang]/(landing)/_components/landing-data";
import { TicketExperience } from "@/app/[lang]/(landing)/_components/ticket-experience";
import { ViewerSwitch } from "@/modules/identity/ui/viewer";
import { Brand } from "@/shared/layout/brand";
import { buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/utils";

const wrap = "mx-auto w-full max-w-screen-xl px-4 sm:px-6 xl:px-10";
const sectionHeading =
  "font-display text-[2.5rem] font-extrabold leading-[0.98] tracking-[-0.03em] sm:text-[4rem]";
const lede = "mt-5 max-w-[36ch] text-lg leading-relaxed text-secondary-foreground sm:text-xl";
const navButton = "min-h-[2.875rem] px-5 text-[0.9375rem] font-extrabold";

// "Sign in" and "Start a trip" are soft links: from this page the (landing) @modal slot opens
// them as a popup. Typed, reloaded or redirected, /login and /register render this landing page
// with the same popup open. Signed-in visitors get "My Trips" instead. Plan 36 G-D5: the page is
// static, so the browser picks the signed-in or signed-out buttons (ViewerSwitch) before paint.
function LandingNav() {
  return (
    <header className={cn(wrap, "flex items-center justify-between gap-4 py-[1.125rem]")}>
      <Brand href="/" />
      <nav aria-label="Landing" className="hidden items-center gap-1 md:flex">
        {[
          ["#board", "The plan"],
          ["#receipt", "Expenses"],
          ["#postcards", "Community"],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="inline-flex min-h-11 items-center rounded-control px-3.5 text-[0.9375rem] font-semibold text-secondary-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </a>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        <ViewerSwitch
          signedIn={
            <Link href="/trips" className={cn(buttonVariants(), navButton)}>
              My Trips
            </Link>
          }
          signedOut={
            <>
              <Link
                href="/login"
                className={cn(buttonVariants({ variant: "secondary" }), navButton)}
              >
                Sign in
              </Link>
              <Link href="/register" className={cn(buttonVariants(), navButton, "max-sm:hidden")}>
                Start a trip
              </Link>
            </>
          }
        />
      </div>
    </header>
  );
}

function CallsToAction({ signInLabel }: { signInLabel: string }) {
  const primary = cn(buttonVariants({ size: "lg" }), "max-sm:flex-1");
  const secondary = cn(buttonVariants({ variant: "secondary", size: "lg" }), "max-sm:flex-1");
  return (
    <ViewerSwitch
      signedIn={
        <>
          <Link href="/trips" className={primary}>
            Go to My Trips
          </Link>
          <Link href="/discover" className={secondary}>
            Explore plans
          </Link>
        </>
      }
      signedOut={
        <>
          <Link href="/register" className={primary}>
            Start a trip
          </Link>
          <Link href="/login" className={secondary}>
            {signInLabel}
          </Link>
        </>
      }
    />
  );
}

function HeroIntro() {
  return (
    <div className="min-w-0">
      <h1 className="font-display text-[3.375rem] font-extrabold leading-[0.95] tracking-[-0.03em] motion-safe:animate-[rise_.7s_both] sm:text-[6rem]">
        Where to next, together?
      </h1>
      <p className={cn(lede, "mt-6 motion-safe:animate-[rise_.7s_.1s_both]")}>
        Pick a place, bring your friends. TripShare keeps the plan, the bills and the settle-up in
        one trip you all share.
      </p>
      <div className="mt-8 flex flex-wrap gap-3 motion-safe:animate-[rise_.7s_.18s_both]">
        <CallsToAction signInLabel="I have an account" />
      </div>
    </div>
  );
}

function ReceiptLine({ label, amount }: { label: React.ReactNode; amount: string }) {
  return (
    <div className="flex justify-between gap-4 border-t-2 border-dashed border-border py-3.5">
      <dt>{label}</dt>
      <dd className="whitespace-nowrap font-condensed text-[1.375rem] font-extrabold sm:text-2xl">
        {amount}
      </dd>
    </div>
  );
}

function ReceiptSection() {
  const receipt = LANDING_RECEIPT;
  return (
    <section
      id="receipt"
      aria-labelledby="receipt-heading"
      className={cn(
        wrap,
        "grid items-center gap-9 pb-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-[4.5rem] lg:pb-36",
      )}
    >
      <div>
        <h2 id="receipt-heading" className={sectionHeading}>
          One receipt for the whole trip.
        </h2>
        <p className={lede}>
          Whoever pays logs it in seconds. At the end, each friend gets exactly one line: who to
          pay, and how much.
        </p>
      </div>
      <div className="relative mb-3.5 rounded-t-card-lg bg-surface px-6 pb-9 pt-6 shadow-card lg:rotate-1">
        <div className="flex items-start justify-between gap-3.5">
          <div>
            <p className="font-display text-[1.75rem] font-extrabold tracking-tight">
              {receipt.title}
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {receipt.people} friends · {receipt.expenses.length} expenses
            </p>
          </div>
          <p
            aria-label={`Settled in ${receipt.transfers.length} transfers instead of ${receipt.directCount}`}
            className="grid size-[5.5rem] shrink-0 -rotate-12 place-items-center rounded-full border-4 border-stamp p-3 text-center font-condensed text-[0.9375rem] font-extrabold leading-tight text-stamp motion-safe:animate-[stamp_.5s_.2s_both] sm:size-24 sm:text-base"
          >
            {receipt.transfers.length} transfers, not {receipt.directCount}
          </p>
        </div>
        <dl className="mt-4">
          {receipt.expenses.map((line) => (
            <ReceiptLine key={line.label} label={line.label} amount={line.amount} />
          ))}
          <div className="flex justify-between gap-4 border-t-[3px] border-foreground py-3.5">
            <dt className="font-display text-[1.375rem] font-extrabold">
              Total · {receipt.each} each
            </dt>
            <dd className="whitespace-nowrap font-condensed text-[1.875rem] font-extrabold">
              {receipt.total}
            </dd>
          </div>
          {receipt.transfers.map((line) => (
            <ReceiptLine key={line.label} label={line.label} amount={line.amount} />
          ))}
        </dl>
        <svg
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-3 h-3 w-full fill-surface"
          viewBox="0 0 240 12"
          preserveAspectRatio="none"
        >
          <path d="M0 0H240L234 12 228 0 222 12 216 0 210 12 204 0 198 12 192 0 186 12 180 0 174 12 168 0 162 12 156 0 150 12 144 0 138 12 132 0 126 12 120 0 114 12 108 0 102 12 96 0 90 12 84 0 78 12 72 0 66 12 60 0 54 12 48 0 42 12 36 0 30 12 24 0 18 12 12 0 6 12 0 0Z" />
        </svg>
      </div>
    </section>
  );
}

const postcardTilt = ["lg:-rotate-2", "lg:mt-12 lg:rotate-[1.5deg]", "lg:mt-4 lg:-rotate-1"];

function PostcardsSection() {
  return (
    <section
      id="postcards"
      aria-labelledby="postcards-heading"
      className="bg-surface-muted py-[4.5rem] lg:py-[7.5rem]"
    >
      <div className={wrap}>
        <h2 id="postcards-heading" className={sectionHeading}>
          Postcards from other groups.
        </h2>
        <p className={lede}>
          Every published trip is a plan you can copy into yours, stops and all.
        </p>
        <ul className="mt-14 grid items-start gap-7 md:grid-cols-[5fr_4fr_4fr] lg:gap-10">
          {LANDING_POSTCARDS.map((card, index) => (
            <li key={card.title}>
              <Link
                href="/discover"
                className={cn(
                  "group flex flex-col gap-1.5 bg-surface p-3.5 pb-5 shadow-card transition-transform duration-300 hover:-translate-y-1.5 hover:rotate-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transform-none",
                  postcardTilt[index],
                )}
              >
                <span className={cn("relative mb-2.5 block overflow-hidden", card.aspect)}>
                  <Image
                    src={card.image}
                    alt={card.alt}
                    fill
                    sizes="(min-width: 768px) 33vw, 100vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transform-none"
                  />
                </span>
                <span className="font-display text-2xl font-extrabold leading-tight tracking-tight">
                  {card.title}
                </span>
                <span className="text-sm text-muted-foreground">{card.meta}</span>
                <span className="text-sm font-bold text-primary">Copy this plan</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function EndSection() {
  return (
    <section aria-labelledby="end-heading" className={cn(wrap, "py-20 lg:pb-24 lg:pt-36")}>
      <h2
        id="end-heading"
        className="font-display text-[4.75rem] font-extrabold leading-[0.88] tracking-[-0.05em] sm:text-[12.5rem]"
      >
        Boarding now.
      </h2>
      <div className="mt-8 flex flex-wrap gap-3">
        <CallsToAction signInLabel="Sign in" />
      </div>
    </section>
  );
}

const footerLink =
  "inline-flex min-h-9 items-center text-[0.9375rem] font-medium text-secondary-foreground hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type FooterLinks = Array<[string, string]>;

const productLinks: Record<"signedIn" | "signedOut", FooterLinks> = {
  signedIn: [
    ["/discover", "Explore plans"],
    ["/trips", "My Trips"],
  ],
  signedOut: [
    ["/discover", "Explore plans"],
    ["/register", "Create an account"],
    ["/login", "Sign in"],
  ],
};

const footerColumns: Array<{ title: string; links: FooterLinks | "product" }> = [
  { title: "Product", links: "product" },
  {
    title: "Features",
    links: [
      ["#board", "Plan together"],
      ["#receipt", "Split expenses"],
      ["#receipt", "Settle up"],
      ["#postcards", "Community plans"],
    ],
  },
  { title: "Help", links: [["#board", "How it works"]] },
];

function FooterLinkList({ links }: { links: FooterLinks }) {
  return (
    <>
      {links.map(([href, label]) =>
        href.startsWith("#") ? (
          <a key={label} href={href} className={footerLink}>
            {label}
          </a>
        ) : (
          <Link key={label} href={href} className={footerLink}>
            {label}
          </Link>
        ),
      )}
    </>
  );
}

function LandingFooter() {
  return (
    <footer className="bg-surface-muted pb-7 pt-12 lg:pt-[4.5rem]">
      <div className={cn(wrap, "grid gap-9 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12")}>
        <div>
          <Brand href="/" />
          <p className="mt-3.5 max-w-[32ch] text-secondary-foreground">
            Plan the route together, log every bill, and settle up in the fewest transfers.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3">
          {footerColumns.map((column) => (
            <div key={column.title} className="flex flex-col items-start gap-0.5">
              <h3 className="mb-2.5 font-display text-[1.0625rem] font-extrabold tracking-tight">
                {column.title}
              </h3>
              {column.links === "product" ? (
                <ViewerSwitch
                  signedIn={<FooterLinkList links={productLinks.signedIn} />}
                  signedOut={<FooterLinkList links={productLinks.signedOut} />}
                />
              ) : (
                <FooterLinkList links={column.links} />
              )}
            </div>
          ))}
        </nav>
      </div>
      <div className={cn(wrap, "mt-9 lg:mt-14")}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-strong pt-5 text-sm text-secondary-foreground">
          <p>© 2026 TripShare. Made for friends who travel together.</p>
          <a href="#top" className={footerLink}>
            Back to top ↑
          </a>
        </div>
        <p className="mt-3.5 text-xs leading-relaxed text-muted-foreground">
          Photos via Wikimedia Commons:{" "}
          {LANDING_CREDITS.map((credit, index) => (
            <span key={credit.source}>
              <a
                className="underline underline-offset-2 hover:text-foreground"
                href={credit.source}
              >
                “{credit.title}”
              </a>
              , {credit.author},{" "}
              <a
                className="underline underline-offset-2 hover:text-foreground"
                href={credit.licenseUrl}
              >
                {credit.license}
              </a>
              {index < LANDING_CREDITS.length - 1 ? " · " : ""}
            </span>
          ))}
        </p>
      </div>
    </footer>
  );
}

export function LandingPage() {
  return (
    // overflow-x-clip: the ticket slides in from the right on load; without it the page briefly
    // scrolls sideways on phones.
    <div id="top" className="overflow-x-clip">
      <LandingNav />
      <main id="main-content">
        <TicketExperience intro={<HeroIntro />} />
        <ReceiptSection />
        <PostcardsSection />
        <EndSection />
      </main>
      <LandingFooter />
    </div>
  );
}
