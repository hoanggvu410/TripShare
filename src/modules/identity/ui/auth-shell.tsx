import {
  AuthBrand,
  AuthStubArt,
  AuthSwitcher,
  type AuthStub,
} from "@/modules/identity/ui/auth-ticket-parts";
import { cn } from "@/shared/utils";

export { AuthSwitcher };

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

/**
 * The sign-in "boarding pass" (UI-02): a blue stub with the brand on the left, the form on the
 * right. Used by the full auth pages and by the landing page's sign-in popup.
 */
/** Khung vé chứa form đăng nhập, đăng ký. */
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
  const account = size === "account";
  return (
    <div
      className={cn(
        "grid w-full overflow-hidden rounded-[1.75rem] bg-surface shadow-elevated lg:grid-cols-[26.25rem_minmax(0,1fr)]",
        account && ACCOUNT_FRAME,
        className,
      )}
    >
      {/* The stub: the photo under a neutral scrim, so the white copy always reads. */}
      <AuthStubArt stub={stub} account={account} />
      {/* Content stays top-aligned, so the tabs and heading do not move between the pair. In the
          fixed frame this column is the only thing that may scroll (a screen too short for it). */}
      <div
        className={cn(
          "p-6 sm:px-12",
          account ? "flex min-h-0 flex-col overflow-y-auto sm:py-8" : "sm:py-11",
        )}
      >
        {showBrand ? <AuthBrand /> : null}
        {switcher}
        {/* Phần đầu vé đăng nhập */}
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

/** Bố cục trang xác thực. */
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
