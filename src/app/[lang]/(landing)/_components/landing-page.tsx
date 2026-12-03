import Image from "next/image";
import Link from "next/link";

import {
  LANDING_CREDITS,
  LANDING_POSTCARDS,
  LANDING_RECEIPT,
} from "@/app/[lang]/(landing)/_components/landing-data";
import { landingAlt, landingMessages } from "@/app/[lang]/(landing)/_components/messages";
import { TicketExperience } from "@/app/[lang]/(landing)/_components/ticket-experience";
import { ViewerSwitch } from "@/modules/identity/ui/viewer";
import type { Locale } from "@/shared/i18n/locales";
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
type Text = (typeof landingMessages)["en"];

/** Thanh điều hướng của landing page. */
function LandingNav({ t, locale }: { t: Text; locale: Locale }) {
  return (
    /* Phần đầu landing page */
    <header className={cn(wrap, "flex items-center justify-between gap-4 py-[1.125rem]")}>
      <Brand href="/" locale={locale} />
      {/* Menu điều hướng landing page */}
      <nav aria-label={t.nav.label} className="hidden items-center gap-1 md:flex">
        {[
          ["#board", t.nav.plan],
          ["#receipt", t.nav.expenses],
          ["#postcards", t.nav.community],
        ].map(([href, label]) => (
          /* Link tới một phần trong trang */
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
            /* Link Chuyến đi của tôi */
            <Link href="/trips" className={cn(buttonVariants(), navButton)}>
              {t.nav.myTrips}
            </Link>
          }
          signedOut={
            <>
              {/* Link Đăng nhập */}
              <Link
                href="/login"
                className={cn(buttonVariants({ variant: "secondary" }), navButton)}
              >
                {t.nav.signIn}
              </Link>
              {/* Nút Bắt đầu (đăng ký) */}
              <Link href="/register" className={cn(buttonVariants(), navButton, "max-sm:hidden")}>
                {t.nav.start}
              </Link>
            </>
          }
        />
      </div>
    </header>
  );
}

/** Các nút kêu gọi hành động (bắt đầu, đăng nhập). */
function CallsToAction({ signInLabel, t }: { signInLabel: string; t: Text }) {
  const primary = cn(buttonVariants({ size: "lg" }), "max-sm:flex-1");
  const secondary = cn(buttonVariants({ variant: "secondary", size: "lg" }), "max-sm:flex-1");
  return (
    <ViewerSwitch
      signedIn={
        <>
          {/* Nút vào Chuyến đi của tôi */}
          <Link href="/trips" className={primary}>
            {t.cta.myTrips}
          </Link>
          {/* Nút Khám phá */}
          <Link href="/discover" className={secondary}>
            {t.cta.explore}
          </Link>
        </>
      }
      signedOut={
        <>
          {/* Nút Bắt đầu (đăng ký) */}
          <Link href="/register" className={primary}>
            {t.cta.start}
          </Link>
          {/* Nút Đăng nhập */}
          <Link href="/login" className={secondary}>
            {signInLabel}
          </Link>
        </>
      }
    />
  );
}

/** Phần tiêu đề mở đầu landing page. */
function HeroIntro({ t }: { t: Text }) {
  return (
    <div className="min-w-0">
      <h1 className="font-display text-[3.375rem] font-extrabold leading-[0.95] tracking-[-0.03em] motion-safe:animate-[rise_.7s_both] sm:text-[6rem]">
        {t.hero.title}
      </h1>
      <p className={cn(lede, "mt-6 motion-safe:animate-[rise_.7s_.1s_both]")}>{t.hero.lead}</p>
      <div className="mt-8 flex flex-wrap gap-3 motion-safe:animate-[rise_.7s_.18s_both]">
        <CallsToAction signInLabel={t.cta.haveAccount} t={t} />
      </div>
    </div>
  );
}

/** Một dòng trong hóa đơn minh họa. */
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

/** Phần giới thiệu chia tiền (hóa đơn mẫu). */
function ReceiptSection({ t }: { t: Text }) {
  const receipt = LANDING_RECEIPT;
  const counts = { transfers: receipt.transfers.length, direct: receipt.directCount };
  return (
    /* Khối giới thiệu chia tiền */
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
          {t.receipt.title}
        </h2>
        <p className={lede}>{t.receipt.lead}</p>
      </div>
      <div className="relative mb-3.5 rounded-t-card-lg bg-surface px-6 pb-9 pt-6 shadow-card lg:rotate-1">
        <div className="flex items-start justify-between gap-3.5">
          <div>
            <p className="font-display text-[1.75rem] font-extrabold tracking-tight">
              {receipt.title}
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {t.receipt.summary({ people: receipt.people, expenses: receipt.expenses.length })}
            </p>
          </div>
          <p
            aria-label={t.receipt.stampLabel(counts)}
            className="grid size-22 shrink-0 -rotate-12 place-items-center rounded-full border-4 border-stamp p-3 text-center font-condensed text-[0.9375rem] font-extrabold leading-tight text-stamp motion-safe:animate-[stamp_.5s_.2s_both] sm:size-24 sm:text-base"
          >
            {t.receipt.stamp(counts)}
          </p>
        </div>
        <dl className="mt-4">
          {receipt.expenses.map((line) => (
            <ReceiptLine key={line.label} label={line.label} amount={line.amount} />
          ))}
          <div className="flex justify-between gap-4 border-t-[3px] border-foreground py-3.5">
            <dt className="font-display text-[1.375rem] font-extrabold">
              {t.receipt.total(receipt.each)}
            </dt>
            <dd className="whitespace-nowrap font-condensed text-[1.875rem] font-extrabold">
              {receipt.total}
            </dd>
          </div>
          {receipt.transfers.map((line) => (
            <ReceiptLine
              key={line.from}
              label={t.receipt.pays({ from: line.from, to: line.to })}
              amount={line.amount}
            />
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

/** Phần bưu thiếp giới thiệu các chuyến đi. */
function PostcardsSection({ t }: { t: Text }) {
  return (
    /* Khối giới thiệu các chuyến đi (bưu thiếp) */
    <section
      id="postcards"
      aria-labelledby="postcards-heading"
      className="bg-surface-muted py-[4.5rem] lg:py-[7.5rem]"
    >
      <div className={wrap}>
        <h2 id="postcards-heading" className={sectionHeading}>
          {t.postcards.title}
        </h2>
        <p className={lede}>{t.postcards.lead}</p>
        <ul className="mt-14 grid items-start gap-7 md:grid-cols-[5fr_4fr_4fr] lg:gap-10">
          {LANDING_POSTCARDS.map((card, index) => (
            <li key={card.title}>
              {/* Thẻ bưu thiếp dẫn tới trang Khám phá */}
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
                    alt={landingAlt(t, card.image, card.alt)}
                    fill
                    sizes="(min-width: 768px) 33vw, 100vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transform-none"
                  />
                </span>
                <span className="font-display text-2xl font-extrabold leading-tight tracking-tight">
                  {card.title}
                </span>
                <span className="text-sm text-muted-foreground">{t.postcards.meta(card.meta)}</span>
                <span className="text-sm font-bold text-primary">{t.postcards.copy}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Phần kết landing page kèm nút hành động. */
function EndSection({ t }: { t: Text }) {
  return (
    /* Khối kết trang */
    <section aria-labelledby="end-heading" className={cn(wrap, "py-20 lg:pb-24 lg:pt-36")}>
      <h2
        id="end-heading"
        className="font-display text-[4.75rem] font-extrabold leading-[0.88] tracking-[-0.05em] sm:text-[12.5rem]"
      >
        {t.end.title}
      </h2>
      <div className="mt-8 flex flex-wrap gap-3">
        <CallsToAction signInLabel={t.cta.signIn} t={t} />
      </div>
    </section>
  );
}

const footerLink =
  "inline-flex min-h-9 items-center text-[0.9375rem] font-medium text-secondary-foreground hover:text-foreground hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type FooterLinks = Array<[string, string]>;

/** Danh sách link sản phẩm ở chân trang cho khách và người đã đăng nhập. */
function productLinks(t: Text["footer"]): Record<"signedIn" | "signedOut", FooterLinks> {
  return {
    signedIn: [
      ["/discover", t.explore],
      ["/trips", t.myTrips],
    ],
    signedOut: [
      ["/discover", t.explore],
      ["/register", t.createAccount],
      ["/login", t.signIn],
    ],
  };
}

/** Khai báo các cột link ở chân trang. */
function footerColumns(
  t: Text["footer"],
): Array<{ title: string; links: FooterLinks | "product" }> {
  return [
    { title: t.product, links: "product" },
    {
      title: t.features,
      links: [
        ["#board", t.planTogether],
        ["#receipt", t.splitExpenses],
        ["#receipt", t.settleUp],
        ["#postcards", t.communityPlans],
      ],
    },
    { title: t.help, links: [["#board", t.howItWorks]] },
  ];
}

/** Hiển thị một danh sách link ở chân trang. */
function FooterLinkList({ links }: { links: FooterLinks }) {
  return (
    <>
      {links.map(([href, label]) =>
        href.startsWith("#") ? (
          /* Link trong chân trang (cùng trang) */
          <a key={label} href={href} className={footerLink}>
            {label}
          </a>
        ) : (
          /* Link trong chân trang */
          <Link key={label} href={href} className={footerLink}>
            {label}
          </Link>
        ),
      )}
    </>
  );
}

/** Chân trang của landing page. */
function LandingFooter({ t, locale }: { t: Text; locale: Locale }) {
  const product = productLinks(t.footer);
  return (
    /* Chân trang */
    <footer className="bg-surface-muted pb-7 pt-12 lg:pt-[4.5rem]">
      <div className={cn(wrap, "grid gap-9 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12")}>
        <div>
          <Brand href="/" locale={locale} />
          <p className="mt-3.5 max-w-[32ch] text-secondary-foreground">{t.footer.tagline}</p>
        </div>
        {/* Menu link ở chân trang */}
        <nav
          aria-label={t.footer.label}
          className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3"
        >
          {footerColumns(t.footer).map((column) => (
            <div key={column.title} className="flex flex-col items-start gap-0.5">
              <h3 className="mb-2.5 font-display text-[1.0625rem] font-extrabold tracking-tight">
                {column.title}
              </h3>
              {column.links === "product" ? (
                <ViewerSwitch
                  signedIn={<FooterLinkList links={product.signedIn} />}
                  signedOut={<FooterLinkList links={product.signedOut} />}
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
          <p>{t.footer.copyright}</p>
          {/* Link về đầu trang */}
          <a href="#top" className={footerLink}>
            {t.footer.backToTop}
          </a>
        </div>
        <p className="mt-3.5 text-xs leading-relaxed text-muted-foreground">
          {t.footer.photos}{" "}
          {LANDING_CREDITS.map((credit, index) => (
            <span key={credit.source}>
              {/* Link nguồn ảnh */}
              <a
                className="underline underline-offset-2 hover:text-foreground"
                href={credit.source}
              >
                “{credit.title}”
              </a>
              , {credit.author}, {/* Link giấy phép ảnh */}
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

/** Wave J: the page passes its `[lang]` (static per locale); English when omitted. */
/** Trang landing (trang chủ) theo ngôn ngữ. */
export function LandingPage({ locale = "en" }: { locale?: Locale }) {
  const t = landingMessages[locale];
  return (
    // overflow-x-clip: the ticket slides in from the right on load; without it the page briefly
    // scrolls sideways on phones.
    <div id="top" className="overflow-x-clip">
      <LandingNav t={t} locale={locale} />
      <main id="main-content">
        <TicketExperience intro={<HeroIntro t={t} />} />
        {/* Khối chia tiền */}
        <ReceiptSection t={t} />
        {/* Khối bưu thiếp */}
        <PostcardsSection t={t} />
        {/* Khối kết trang */}
        <EndSection t={t} />
      </main>
      <LandingFooter t={t} locale={locale} />
    </div>
  );
}
