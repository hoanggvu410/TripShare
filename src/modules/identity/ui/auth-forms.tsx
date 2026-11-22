"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Eye, EyeOff, LoaderCircle, MailCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  clearPendingAuthEmail,
  getPendingAuthEmail,
  queueAuthNotification,
  setPendingAuthEmail,
} from "@/modules/identity/ui/notifications";
import { writeSignedInHint } from "@/modules/identity/ui/viewer";

interface ApiErrorBody {
  error?: { code?: string };
  message?: string;
}

const TOO_MANY_ATTEMPTS = "Too many attempts. Try again later.";

class AuthRequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

async function submitJson(path: string, body: unknown): Promise<string> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthRequestError("NETWORK_ERROR");
  }
  const payload = (await response.json().catch(() => ({}))) as ApiErrorBody;
  if (!response.ok) throw new AuthRequestError(payload.error?.code ?? "UNKNOWN_ERROR");
  return payload.message ?? "Request sent.";
}

/** True when the API answered 429 RATE_LIMITED (M9-B2); those forms say so plainly. */
function isRateLimited(caught: unknown): boolean {
  return caught instanceof AuthRequestError && caught.code === "RATE_LIMITED";
}

function errorToast(message: string) {
  toast.error(message, { duration: 8_000 });
}

function LoadingLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      {children}
    </span>
  );
}

function Field({
  label,
  error,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const generatedId = useId();
  const id = props.id ?? generatedId;
  const errorId = `${id}-error`;
  return (
    // content-start: in a two-column row a neighbour's error line must not stretch this field.
    <label htmlFor={id} className="grid content-start gap-2 text-sm font-semibold">
      <span>{label}</span>
      <Input
        {...props}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : props["aria-describedby"]}
      />
      {error ? (
        <span id={errorId} className="text-xs font-medium text-coral">
          {error}
        </span>
      ) : null}
    </label>
  );
}

function PasswordField({
  label,
  error,
  hint,
  labelAction,
  toggleName = "password",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  /** Read by assistive tech through aria-describedby; it takes no row of its own. */
  hint?: string;
  /** Sits at the end of the label line (sign-in's "Forgot password?"), so it adds no row. */
  labelAction?: React.ReactNode;
  /** Completes "Show …" / "Hide …" on the visibility toggle. */
  toggleName?: string;
}) {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const id = props.id ?? generatedId;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy =
    [hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(" ") ||
    props["aria-describedby"];
  return (
    <div className="grid content-start gap-2 text-sm font-semibold">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id}>{label}</label>
        {labelAction}
      </div>
      <span className="relative block">
        <Input
          {...props}
          id={id}
          type={visible ? "text" : "password"}
          className="pr-11"
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-control text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          aria-label={visible ? `Hide ${toggleName}` : `Show ${toggleName}`}
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
        </button>
      </span>
      {hint ? (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className="text-xs font-medium text-coral">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function FormStatus({ message, error }: { message?: string; error?: string }) {
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  if (!message && !error) return null;
  return (
    <div
      ref={errorRef}
      role={error ? "alert" : "status"}
      aria-live={error ? "assertive" : "polite"}
      tabIndex={error ? -1 : undefined}
      className={`rounded-control border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${error ? "border-coral/40 bg-coral-soft text-foreground" : "border-primary/25 bg-primary-soft text-foreground"}`}
    >
      {error ?? message}
    </div>
  );
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "your email address";
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

/** Google's four-colour "G" (brand mark; colours fixed by Google's guidelines). */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
      <path
        fill="#4285F4"
        d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#FBBC05"
        d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z"
      />
      <path
        fill="#EA4335"
        d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.8 9.4 6 12 6Z"
      />
    </svg>
  );
}

/** "or" + "Continue with Google": the same block under the sign-in and create-account forms. */
function GoogleOption({
  redirectTo,
  disabled,
  onPendingChange,
  onError,
}: {
  redirectTo: string;
  disabled: boolean;
  onPendingChange: (pending: boolean) => void;
  onError: (message: string) => void;
}) {
  return (
    <>
      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button
        type="button"
        variant="secondary"
        size="lg"
        disabled={disabled}
        onClick={async () => {
          onPendingChange(true);
          try {
            // Google creates or links the account under the existing rules (docs/04 §5).
            await signIn("google", { redirectTo });
          } catch {
            const message = "Google sign-in is temporarily unavailable.";
            onError(message);
            errorToast(message);
            onPendingChange(false);
          }
        }}
      >
        <GoogleLogo />
        Continue with Google
      </Button>
    </>
  );
}

export function LoginForm({
  redirectTo,
  googleEnabled,
  notice,
  providerError,
}: {
  redirectTo: string;
  googleEnabled: boolean;
  notice?: "email-verified" | "password-reset";
  providerError?: boolean;
}) {
  const providerErrorMessage = "Google sign-in was cancelled or could not be completed.";
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>(
    providerError ? providerErrorMessage : undefined,
  );
  const [unverified, setUnverified] = useState(false);

  useEffect(() => {
    if (!providerError) return;
    errorToast(providerErrorMessage);
  }, [providerError, providerErrorMessage]);

  const noticeMessage =
    notice === "email-verified"
      ? "Email verified. Sign in to continue."
      : notice === "password-reset"
        ? "Password reset. Sign in with your new password."
        : undefined;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    setUnverified(false);
    try {
      const result = await signIn("credentials", { email, password, redirect: false, redirectTo });
      if (!result.ok || result.error) {
        setPassword("");
        const isUnverified = result.code === "email_not_verified";
        const message = isUnverified
          ? "Verify your email before signing in."
          : result.code === "rate_limited"
            ? TOO_MANY_ATTEMPTS
            : "Email or password is incorrect.";
        setUnverified(isUnverified);
        setError(message);
        if (isUnverified) toast.warning(message);
        else errorToast(message);
        return;
      }
      // Plan 36 G-D5: static pages show the signed-in buttons from the first paint.
      writeSignedInHint(true);
      queueAuthNotification("welcome-back");
      router.push(redirectTo);
      router.refresh();
    } catch {
      setPassword("");
      const message = "Sign in is temporarily unavailable. Please try again.";
      setError(message);
      errorToast(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5">
      <form className="grid gap-5" onSubmit={onSubmit}>
        {/* The form flows naturally; the popup frame keeps its size (auth-shell), not the buttons
            their position. */}
        <div className="grid gap-5">
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <PasswordField
            label="Password"
            name="password"
            autoComplete="current-password"
            maxLength={128}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            labelAction={
              <Link
                href="/forgot-password"
                className="rounded-sm text-sm font-semibold text-primary hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Forgot password?
              </Link>
            }
          />
        </div>
        {/* One status line at a time: an error replaces the notice, so the form fits its frame. */}
        {noticeMessage && !error ? <FormStatus message={noticeMessage} /> : null}
        <FormStatus error={error} />
        {unverified ? (
          <Button asChild variant="secondary">
            <Link
              href={`/verify-email?callbackUrl=${encodeURIComponent(redirectTo)}`}
              onClick={() => setPendingAuthEmail(email)}
            >
              Resend verification email
            </Link>
          </Button>
        ) : null}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <LoadingLabel>Signing in…</LoadingLabel> : "Sign in"}
        </Button>
      </form>
      {googleEnabled ? (
        <GoogleOption
          redirectTo={redirectTo}
          disabled={pending}
          onPendingChange={setPending}
          onError={setError}
        />
      ) : null}
      <p className="text-center text-sm text-muted-foreground">
        Need a new verification link?{" "}
        <Link className="font-semibold text-primary hover:underline" href="/verify-email">
          Resend it
        </Link>
      </p>
    </div>
  );
}

const PASSWORD_MISMATCH = "Passwords don't match.";

export function RegisterForm({
  redirectTo,
  googleEnabled,
}: {
  redirectTo: string;
  googleEnabled: boolean;
}) {
  const router = useRouter();
  const confirmId = useId();
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  // Set once the person leaves a filled Confirm password or submits; the match error then
  // follows every keystroke (A-D12).
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [error, setError] = useState<string>();
  const [duplicate, setDuplicate] = useState(false);
  const confirmError =
    confirmChecked && confirmPassword !== password ? PASSWORD_MISMATCH : undefined;
  function goToCheckEmail(deliveryFailed: boolean) {
    setPendingAuthEmail(email);
    const query = new URLSearchParams({ callbackUrl: redirectTo, sent: "1" });
    if (deliveryFailed) query.set("delivery", "failed");
    router.push(`/verify-email?${query.toString()}`);
  }
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirmChecked(true);
    if (confirmPassword !== password) {
      // No request until the two match; the error sits on the field, which takes focus.
      document.getElementById(confirmId)?.focus();
      return;
    }
    setPending(true);
    setError(undefined);
    setDuplicate(false);
    try {
      await submitJson("/api/v1/auth/register", {
        name,
        email,
        password,
        confirmPassword,
        callbackUrl: redirectTo,
      });
      toast.success("Account created. Check your email to continue.");
      goToCheckEmail(false);
    } catch (caught) {
      const code = caught instanceof AuthRequestError ? caught.code : "UNKNOWN_ERROR";
      setPassword("");
      setConfirmPassword("");
      setConfirmChecked(false);
      if (code === "EMAIL_DELIVERY_FAILED") {
        toast.warning(
          "Your account was created, but the email could not be delivered. Try resending shortly.",
        );
        goToCheckEmail(true);
        return;
      }
      const message =
        code === "RATE_LIMITED"
          ? TOO_MANY_ATTEMPTS
          : code === "EMAIL_UNAVAILABLE"
            ? "This email can't be used to create an account."
            : code === "VALIDATION_ERROR"
              ? "Check your details and try again."
              : "Registration is temporarily unavailable. Please try again.";
      setDuplicate(code === "EMAIL_UNAVAILABLE");
      setError(message);
      errorToast(message);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-1 flex-col gap-5">
      <form className="flex flex-1 flex-col gap-5" onSubmit={onSubmit}>
        {/* One field per row. The fields stay at the top; the buttons below sit at the bottom of
            the frame (the form fills the room the fields leave). */}
        <div className="grid gap-5">
          <Field
            label="Your name"
            name="name"
            autoComplete="name"
            maxLength={80}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <PasswordField
            label="Password"
            name="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            // The length rule is the placeholder and the described-by text, not a row of its own.
            placeholder="12–128 characters"
            hint="12–128 characters."
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <PasswordField
            id={confirmId}
            label="Confirm password"
            // Distinct from "Show password", and not containing "Confirm password", so a label
            // lookup for the field never also finds its toggle.
            toggleName="password confirmation"
            name="confirmPassword"
            autoComplete="new-password"
            maxLength={128}
            required
            error={confirmError}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            onBlur={() => {
              if (confirmPassword) setConfirmChecked(true);
            }}
          />
        </div>
        <FormStatus error={error} />
        {duplicate ? (
          <div className="grid gap-2 sm:grid-cols-3">
            <Button asChild variant="secondary" size="sm">
              <Link href={`/login?callbackUrl=${encodeURIComponent(redirectTo)}`}>Sign in</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/forgot-password">Forgot password</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link
                href={`/verify-email?callbackUrl=${encodeURIComponent(redirectTo)}`}
                onClick={() => setPendingAuthEmail(email)}
              >
                Resend verification email
              </Link>
            </Button>
          </div>
        ) : null}
        <Button type="submit" size="lg" disabled={pending} className="mt-auto">
          {pending ? <LoadingLabel>Creating account…</LoadingLabel> : "Create account"}
        </Button>
      </form>
      {googleEnabled ? (
        <GoogleOption
          redirectTo={redirectTo}
          disabled={pending}
          onPendingChange={setPending}
          onError={setError}
        />
      ) : null}
    </div>
  );
}

export function VerifyEmailForm({
  token,
  redirectTo,
  deliveryWarning = false,
  initialCooldown = false,
}: {
  token?: string;
  redirectTo: string;
  deliveryWarning?: boolean;
  initialCooldown?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [seconds, setSeconds] = useState(initialCooldown ? 60 : 0);
  useEffect(() => {
    const timer = window.setTimeout(() => setEmail(getPendingAuthEmail()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1_000);
    return () => window.clearTimeout(timer);
  }, [seconds]);
  async function verify() {
    if (!token) return;
    setPending(true);
    setError(undefined);
    try {
      await submitJson("/api/v1/auth/verify-email", { token });
      queueAuthNotification("email-verified");
      clearPendingAuthEmail();
      router.replace(`/login?verified=1&callbackUrl=${encodeURIComponent(redirectTo)}`);
    } catch (caught) {
      const explanation = isRateLimited(caught)
        ? TOO_MANY_ATTEMPTS
        : "This verification link is invalid or expired. Request a new link.";
      setError(explanation);
      errorToast(explanation);
    } finally {
      setPending(false);
    }
  }
  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    try {
      await submitJson("/api/v1/auth/resend-verification", {
        email,
        callbackUrl: redirectTo,
      });
      setMessage("If the account is eligible, a verification email will be sent.");
      setSeconds(60);
      toast.success("If the account is eligible, a verification email will be sent.");
    } catch (caught) {
      const explanation = isRateLimited(caught)
        ? TOO_MANY_ATTEMPTS
        : "We couldn't request another email right now. Please try again.";
      setError(explanation);
      errorToast(explanation);
    } finally {
      setPending(false);
    }
  }
  if (token)
    return (
      <div className="grid gap-4">
        <Button type="button" size="lg" disabled={pending} onClick={verify}>
          {pending ? <LoadingLabel>Confirming…</LoadingLabel> : "Confirm email"}
        </Button>
        <FormStatus error={error} />
        {error ? (
          <Button asChild variant="secondary">
            <Link href={`/verify-email?callbackUrl=${encodeURIComponent(redirectTo)}`}>
              Request a new link
            </Link>
          </Button>
        ) : null}
      </div>
    );
  return (
    <div className="grid gap-6">
      <div className="text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <MailCheck className="size-6" aria-hidden />
        </span>
        <h2 className="mt-4 font-display text-xl font-bold">Check your email</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Instructions were sent to <strong className="text-foreground">{maskEmail(email)}</strong>.
          Check your inbox and spam folder.
        </p>
      </div>
      {deliveryWarning ? (
        <FormStatus error="Your account was created, but the first email could not be delivered. You can resend when the timer ends." />
      ) : null}
      <FormStatus message={message} error={error} />
      <form className="grid gap-3 border-t border-border pt-5" onSubmit={resend}>
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setPendingAuthEmail(event.target.value);
          }}
        />
        <Button type="submit" variant="secondary" disabled={pending || seconds > 0}>
          {pending ? (
            <LoadingLabel>Sending…</LoadingLabel>
          ) : seconds > 0 ? (
            `Resend in ${seconds}s`
          ) : (
            "Resend verification email"
          )}
        </Button>
      </form>
      <Link
        className="text-center text-sm font-semibold text-primary hover:underline"
        href={`/register?callbackUrl=${encodeURIComponent(redirectTo)}`}
        onClick={clearPendingAuthEmail}
      >
        Use a different email
      </Link>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState<string>();
  const [error, setError] = useState<string>();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1_000);
    return () => window.clearTimeout(timer);
  }, [seconds]);
  async function requestReset() {
    setPending(true);
    setError(undefined);
    try {
      await submitJson("/api/v1/auth/forgot-password", { email });
      setSubmittedEmail(email);
      setSeconds(60);
      toast.success("If an eligible account exists, a password reset email will be sent.");
    } catch (caught) {
      const message = isRateLimited(caught)
        ? TOO_MANY_ATTEMPTS
        : "We couldn't request a reset email right now. Please try again.";
      setError(message);
      errorToast(message);
    } finally {
      setPending(false);
    }
  }
  if (submittedEmail)
    return (
      <div className="grid gap-5">
        <div className="rounded-control bg-surface-muted p-5">
          <h2 className="flex items-center gap-2.5 font-display text-2xl font-extrabold tracking-[-0.02em]">
            <MailCheck className="size-6 text-stamp" aria-hidden />
            Check your email
          </h2>
          <p className="mt-2 text-[0.9375rem] leading-6 text-secondary-foreground">
            If an eligible account exists for{" "}
            <strong className="text-foreground">{maskEmail(submittedEmail)}</strong>, reset
            instructions will arrive shortly. The link works for 30 minutes.
          </p>
        </div>
        <FormStatus error={error} />
        <Button
          type="button"
          variant="secondary"
          disabled={pending || seconds > 0}
          onClick={requestReset}
        >
          {pending ? (
            <LoadingLabel>Sending…</LoadingLabel>
          ) : seconds > 0 ? (
            `Send again in ${seconds}s`
          ) : (
            "Send again"
          )}
        </Button>
        <button
          type="button"
          className="text-sm font-semibold text-primary hover:underline"
          onClick={() => {
            setSubmittedEmail(undefined);
            setSeconds(0);
          }}
        >
          Use a different email
        </button>
      </div>
    );
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void requestReset();
      }}
    >
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        maxLength={254}
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <FormStatus error={error} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <LoadingLabel>Sending…</LoadingLabel> : "Send reset link"}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setPending(true);
    setError(undefined);
    try {
      await submitJson("/api/v1/auth/reset-password", { token, password });
      queueAuthNotification("password-reset");
      router.replace("/login?passwordReset=1");
    } catch (caught) {
      setPassword("");
      const code = caught instanceof AuthRequestError ? caught.code : "UNKNOWN_ERROR";
      const message =
        code === "RATE_LIMITED"
          ? TOO_MANY_ATTEMPTS
          : code === "INVALID_AUTH_TOKEN"
            ? "This reset link is invalid or expired."
            : "Password reset is temporarily unavailable. Please try again.";
      setError(message);
      errorToast(message);
    } finally {
      setPending(false);
    }
  }
  if (!token)
    return (
      <div className="grid gap-4">
        <FormStatus error="This reset link is invalid or missing." />
        <Button asChild variant="secondary">
          <Link href="/forgot-password">Request another link</Link>
        </Button>
      </div>
    );
  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <PasswordField
        label="New password"
        name="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <FormStatus error={error} />
      {error ? (
        <Button asChild variant="secondary">
          <Link href="/forgot-password">Request another link</Link>
        </Button>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <LoadingLabel>Resetting…</LoadingLabel> : "Reset password"}
      </Button>
    </form>
  );
}
