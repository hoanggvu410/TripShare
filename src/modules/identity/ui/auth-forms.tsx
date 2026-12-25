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
import { useMessages } from "@/shared/i18n/locale-provider";
import { identityMessages } from "@/modules/identity/ui/messages";
import {
  clearPendingAuthEmail,
  clearVerificationTicket,
  getPendingAuthEmail,
  queueAuthNotification,
  setPendingAuthEmail,
  setVerificationTicket,
} from "@/modules/identity/ui/notifications";
import { useVerificationPolling } from "@/modules/identity/ui/verification-poll";
import { writeSignedInHint } from "@/modules/identity/ui/viewer";
import {
  announceEmailVerified,
  onEmailVerified,
} from "@/modules/identity/ui/email-verified-signal";

interface ApiErrorBody {
  error?: { code?: string };
  message?: string;
  /** POST /api/v1/auth/register only (plan 30 §7). */
  verificationTicket?: string;
}

class AuthRequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** Gửi dữ liệu form tới API xác thực. */
async function submitJson(path: string, body: unknown): Promise<string> {
  return (await submitJsonBody(path, body)).message ?? "Request sent.";
}

/** Gửi dữ liệu form tới API xác thực và trả về cả nội dung phản hồi. */
async function submitJsonBody(path: string, body: unknown): Promise<ApiErrorBody> {
  let response: Response;
  try {
    // Gọi API POST chung cho các form xác thực.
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
  return payload;
}

/** True when the API answered 429 RATE_LIMITED (M9-B2); those forms say so plainly. */
/** Kiểm tra lỗi do gửi quá nhiều lần. */
function isRateLimited(caught: unknown): boolean {
  return caught instanceof AuthRequestError && caught.code === "RATE_LIMITED";
}

/** Hiện thông báo lỗi nổi. */
function errorToast(message: string) {
  toast.error(message, { duration: 8_000 });
}

/** Chữ kèm vòng xoay khi đang xử lý. */
function LoadingLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
      {children}
    </span>
  );
}

/** Ô nhập có nhãn và báo lỗi. */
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
      {/* Ô nhập liệu */}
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

/** Ô nhập mật khẩu có nút ẩn hiện. */
function PasswordField({
  label,
  error,
  hint,
  labelAction,
  toggleName,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  /** Read by assistive tech through aria-describedby; it takes no row of its own. */
  hint?: string;
  /** Sits at the end of the label line (sign-in's "Forgot password?"), so it adds no row. */
  labelAction?: React.ReactNode;
  /** Completes "Show …" / "Hide …" on the visibility toggle; "password" by default. */
  toggleName?: string;
}) {
  const t = useMessages(identityMessages).fields;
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
        {/* Ô nhập mật khẩu */}
        <Input
          {...props}
          id={id}
          type={visible ? "text" : "password"}
          className="pr-11"
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
        />
        {/* Nút ẩn hiện mật khẩu */}
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-control text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          aria-label={(visible ? t.hide : t.show)(toggleName ?? t.passwordToggleName)}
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

/** Khu vực thông báo thành công hoặc lỗi của form. */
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

/** Che bớt email khi hiển thị. */
function maskEmail(email: string, fallback: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return fallback;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

/** Google's four-colour "G" (brand mark; colours fixed by Google's guidelines). */
/** Logo Google. */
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
/** Nút đăng nhập bằng Google. */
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
  const t = useMessages(identityMessages).common;
  return (
    <>
      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {t.or}
        <span className="h-px flex-1 bg-border" />
      </div>
      {/* Nút đăng nhập bằng Google */}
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
            const message = t.googleUnavailable;
            onError(message);
            errorToast(message);
            onPendingChange(false);
          }
        }}
      >
        <GoogleLogo />
        {t.continueWithGoogle}
      </Button>
    </>
  );
}

/** Form đăng nhập. */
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
  const messages = useMessages(identityMessages);
  const t = messages.login;
  const providerErrorMessage = t.providerError;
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
      ? t.noticeEmailVerified
      : notice === "password-reset"
        ? t.noticePasswordReset
        : undefined;

  /** Gửi form đăng nhập. */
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
        // Only a real credentials failure may say "incorrect". Any other error (a database
        // that is waking up, a provider fault) is not the person's mistake: say it is unavailable.
        const message = isUnverified
          ? t.unverified
          : result.code === "rate_limited"
            ? messages.common.tooManyAttempts
            : result.error === "CredentialsSignin"
              ? t.invalidCredentials
              : t.unavailable;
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
      const message = t.unavailable;
      setError(message);
      errorToast(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5">
      {/* Form đăng nhập */}
      <form className="grid gap-5" onSubmit={onSubmit}>
        {/* The form flows naturally; the popup frame keeps its size (auth-shell), not the buttons
            their position. */}
        <div className="grid gap-5">
          {/* Ô nhập email */}
          <Field
            label={messages.fields.email}
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {/* Ô nhập mật khẩu */}
          <PasswordField
            label={messages.fields.password}
            name="password"
            autoComplete="current-password"
            maxLength={128}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            labelAction={
              /* Link Quên mật khẩu */
              <Link
                href="/forgot-password"
                className="rounded-sm text-sm font-semibold text-primary hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t.forgotPassword}
              </Link>
            }
          />
        </div>
        {/* One status line at a time: an error replaces the notice, so the form fits its frame. */}
        {noticeMessage && !error ? <FormStatus message={noticeMessage} /> : null}
        <FormStatus error={error} />
        {unverified ? (
          /* Nút gửi lại email xác minh */
          <Button asChild variant="secondary">
            <Link
              href={`/verify-email?callbackUrl=${encodeURIComponent(redirectTo)}`}
              onClick={() => setPendingAuthEmail(email)}
            >
              {messages.common.resendVerification}
            </Link>
          </Button>
        ) : null}
        {/* Nút Đăng nhập */}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <LoadingLabel>{t.pending}</LoadingLabel> : t.submit}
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
        {t.needNewLink} {/* Link gửi lại email xác minh */}
        <Link className="font-semibold text-primary hover:underline" href="/verify-email">
          {t.resendIt}
        </Link>
      </p>
    </div>
  );
}

/** Form đăng ký. */
export function RegisterForm({
  redirectTo,
  googleEnabled,
}: {
  redirectTo: string;
  googleEnabled: boolean;
}) {
  const messages = useMessages(identityMessages);
  const t = messages.register;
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
    confirmChecked && confirmPassword !== password ? t.passwordMismatch : undefined;
  /** Chuyển sang màn hình kiểm tra email. */
  function goToCheckEmail(deliveryFailed: boolean) {
    setPendingAuthEmail(email);
    const query = new URLSearchParams({ callbackUrl: redirectTo, sent: "1" });
    if (deliveryFailed) query.set("delivery", "failed");
    router.push(`/verify-email?${query.toString()}`);
  }
  /** Gửi form đăng ký. */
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
      // Gọi API POST /api/v1/auth/register: đăng ký.
      const created = await submitJsonBody("/api/v1/auth/register", {
        name,
        email,
        password,
        confirmPassword,
        callbackUrl: redirectTo,
      });
      setVerificationTicket(created.verificationTicket);
      toast.success(t.created);
      goToCheckEmail(false);
    } catch (caught) {
      const code = caught instanceof AuthRequestError ? caught.code : "UNKNOWN_ERROR";
      setPassword("");
      setConfirmPassword("");
      setConfirmChecked(false);
      if (code === "EMAIL_DELIVERY_FAILED") {
        toast.warning(t.deliveryFailed);
        goToCheckEmail(true);
        return;
      }
      const message =
        code === "RATE_LIMITED"
          ? messages.common.tooManyAttempts
          : code === "EMAIL_UNAVAILABLE"
            ? t.emailUnavailable
            : code === "VALIDATION_ERROR"
              ? t.validation
              : t.unavailable;
      setDuplicate(code === "EMAIL_UNAVAILABLE");
      setError(message);
      errorToast(message);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-1 flex-col gap-5">
      {/* Form đăng ký */}
      <form className="flex flex-1 flex-col gap-5" onSubmit={onSubmit}>
        {/* One field per row. The fields stay at the top; the buttons below sit at the bottom of
            the frame (the form fills the room the fields leave). */}
        <div className="grid gap-5">
          {/* Ô nhập họ tên */}
          <Field
            label={messages.fields.name}
            name="name"
            autoComplete="name"
            maxLength={80}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {/* Ô nhập email */}
          <Field
            label={messages.fields.email}
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {/* Ô nhập mật khẩu */}
          <PasswordField
            label={messages.fields.password}
            name="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            // The length rule is the placeholder and the described-by text, not a row of its own.
            placeholder={messages.fields.passwordRule}
            hint={messages.fields.passwordHint}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {/* Ô nhập lại mật khẩu */}
          <PasswordField
            id={confirmId}
            label={messages.fields.confirmPassword}
            toggleName={messages.fields.confirmToggleName}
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
            {/* Nút đi tới đăng nhập */}
            <Button asChild variant="secondary" size="sm">
              <Link href={`/login?callbackUrl=${encodeURIComponent(redirectTo)}`}>{t.signIn}</Link>
            </Button>
            {/* Nút Quên mật khẩu */}
            <Button asChild variant="ghost" size="sm">
              <Link href="/forgot-password">{t.forgotPassword}</Link>
            </Button>
            {/* Nút gửi lại email xác minh */}
            <Button asChild variant="ghost" size="sm">
              <Link
                href={`/verify-email?callbackUrl=${encodeURIComponent(redirectTo)}`}
                onClick={() => setPendingAuthEmail(email)}
              >
                {messages.common.resendVerification}
              </Link>
            </Button>
          </div>
        ) : null}
        {/* Nút Đăng ký */}
        <Button type="submit" size="lg" disabled={pending} className="mt-auto">
          {pending ? <LoadingLabel>{t.pending}</LoadingLabel> : t.submit}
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

/** Form xác minh email và gửi lại. */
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
  const messages = useMessages(identityMessages);
  const t = messages.verify;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [seconds, setSeconds] = useState(initialCooldown ? 60 : 0);
  const [verifiedElsewhere, setVerifiedElsewhere] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setEmail(getPendingAuthEmail()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (token) return;
    return onEmailVerified(() => {
      setVerifiedElsewhere(true);
      setSeconds(0);
    });
  }, [token]);
  // Plan 30 §7: also when the link was opened in another browser (Gmail app, another device).
  useVerificationPolling(!token && !verifiedElsewhere, () => {
    setVerifiedElsewhere(true);
    setSeconds(0);
  });
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1_000);
    return () => window.clearTimeout(timer);
  }, [seconds]);
  /** Gọi API xác minh email. */
  async function verify() {
    if (!token) return;
    setPending(true);
    setError(undefined);
    try {
      // Gọi API POST /api/v1/auth/verify-email: xác minh email.
      await submitJson("/api/v1/auth/verify-email", { token });
      queueAuthNotification("email-verified");
      announceEmailVerified();
      clearPendingAuthEmail();
      clearVerificationTicket();
      router.replace(`/login?verified=1&callbackUrl=${encodeURIComponent(redirectTo)}`);
    } catch (caught) {
      const explanation = isRateLimited(caught) ? messages.common.tooManyAttempts : t.invalidLink;
      setError(explanation);
      errorToast(explanation);
    } finally {
      setPending(false);
    }
  }
  /** Gọi API gửi lại email xác minh. */
  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    try {
      // Gọi API POST /api/v1/auth/resend-verification: gửi lại email xác minh.
      await submitJson("/api/v1/auth/resend-verification", {
        email,
        callbackUrl: redirectTo,
      });
      setMessage(t.resent);
      setSeconds(60);
      toast.success(t.resent);
    } catch (caught) {
      const explanation = isRateLimited(caught) ? messages.common.tooManyAttempts : t.resendFailed;
      setError(explanation);
      errorToast(explanation);
    } finally {
      setPending(false);
    }
  }
  if (token)
    return (
      <div className="grid gap-4">
        {/* Nút Xác nhận email */}
        <Button type="button" size="lg" disabled={pending} onClick={verify}>
          {pending ? <LoadingLabel>{t.confirming}</LoadingLabel> : t.confirm}
        </Button>
        <FormStatus error={error} />
        {error ? (
          /* Nút xin link xác minh mới */
          <Button asChild variant="secondary">
            <Link href={`/verify-email?callbackUrl=${encodeURIComponent(redirectTo)}`}>
              {t.requestNewLink}
            </Link>
          </Button>
        ) : null}
      </div>
    );
  const signInHref = `/login?verified=1&callbackUrl=${encodeURIComponent(redirectTo)}`;
  if (verifiedElsewhere)
    return (
      <div className="grid gap-6 text-center" role="status">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <MailCheck className="size-6" aria-hidden />
        </span>
        <p className="font-display text-xl font-bold">{messages.login.noticeEmailVerified}</p>
        {/* Nút Đăng nhập sau khi đã xác minh */}
        <Button asChild size="lg">
          <Link href={signInHref} onClick={clearPendingAuthEmail}>
            {t.signIn}
          </Link>
        </Button>
      </div>
    );
  return (
    <div className="grid gap-6">
      <div className="text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <MailCheck className="size-6" aria-hidden />
        </span>
        <h2 className="mt-4 font-display text-xl font-bold">{messages.common.checkYourEmail}</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {t.sentToBefore}
          <strong className="text-foreground">
            {maskEmail(email, messages.fields.yourEmailAddress)}
          </strong>
          {t.sentToAfter}
        </p>
      </div>
      {deliveryWarning ? <FormStatus error={t.deliveryWarning} /> : null}
      <FormStatus message={message} error={error} />
      {/* Form gửi lại email xác minh */}
      <form className="grid gap-3 border-t border-border pt-5" onSubmit={resend}>
        {/* Ô nhập email */}
        <Field
          label={messages.fields.email}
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
        {/* Nút Gửi lại email */}
        <Button type="submit" variant="secondary" disabled={pending || seconds > 0}>
          {pending ? (
            <LoadingLabel>{messages.common.sending}</LoadingLabel>
          ) : seconds > 0 ? (
            t.resendIn(seconds)
          ) : (
            messages.common.resendVerification
          )}
        </Button>
      </form>
      {/* Link đăng nhập khi đã xác minh trên máy khác */}
      <Link
        className="text-center text-sm font-semibold text-primary hover:underline"
        href={signInHref}
      >
        {t.verifiedOnAnotherDevice}
      </Link>
      {/* Link tạo tài khoản */}
      <Link
        className="text-center text-sm font-semibold text-primary hover:underline"
        href={`/register?callbackUrl=${encodeURIComponent(redirectTo)}`}
        onClick={clearPendingAuthEmail}
      >
        {messages.common.useDifferentEmail}
      </Link>
    </div>
  );
}

/** Form quên mật khẩu. */
export function ForgotPasswordForm() {
  const messages = useMessages(identityMessages);
  const t = messages.forgot;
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
  /** Gọi API gửi email đặt lại mật khẩu. */
  async function requestReset() {
    setPending(true);
    setError(undefined);
    try {
      // Gọi API POST /api/v1/auth/forgot-password: gửi email đặt lại mật khẩu.
      await submitJson("/api/v1/auth/forgot-password", { email });
      setSubmittedEmail(email);
      setSeconds(60);
      toast.success(t.sent);
    } catch (caught) {
      const message = isRateLimited(caught) ? messages.common.tooManyAttempts : t.failed;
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
            {messages.common.checkYourEmail}
          </h2>
          <p className="mt-2 text-[0.9375rem] leading-6 text-secondary-foreground">
            {t.sentBefore}{" "}
            <strong className="text-foreground">
              {maskEmail(submittedEmail, messages.fields.yourEmailAddress)}
            </strong>
            {t.sentAfter}
          </p>
        </div>
        <FormStatus error={error} />
        {/* Nút gửi lại email đặt lại mật khẩu */}
        <Button
          type="button"
          variant="secondary"
          disabled={pending || seconds > 0}
          onClick={requestReset}
        >
          {pending ? (
            <LoadingLabel>{messages.common.sending}</LoadingLabel>
          ) : seconds > 0 ? (
            t.sendAgainIn(seconds)
          ) : (
            t.sendAgain
          )}
        </Button>
        {/* Nút dùng email khác */}
        <button
          type="button"
          className="text-sm font-semibold text-primary hover:underline"
          onClick={() => {
            setSubmittedEmail(undefined);
            setSeconds(0);
          }}
        >
          {messages.common.useDifferentEmail}
        </button>
      </div>
    );
  return (
    /* Form quên mật khẩu */
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void requestReset();
      }}
    >
      {/* Ô nhập email */}
      <Field
        label={messages.fields.email}
        name="email"
        type="email"
        autoComplete="email"
        maxLength={254}
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <FormStatus error={error} />
      {/* Nút Gửi link đặt lại */}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <LoadingLabel>{messages.common.sending}</LoadingLabel> : t.submit}
      </Button>
    </form>
  );
}

/** Form đặt lại mật khẩu. */
export function ResetPasswordForm({ token }: { token?: string }) {
  const messages = useMessages(identityMessages);
  const t = messages.reset;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  /** Gửi mật khẩu mới. */
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setPending(true);
    setError(undefined);
    try {
      // Gọi API POST /api/v1/auth/reset-password: đặt lại mật khẩu.
      await submitJson("/api/v1/auth/reset-password", { token, password });
      queueAuthNotification("password-reset");
      router.replace("/login?passwordReset=1");
    } catch (caught) {
      setPassword("");
      const code = caught instanceof AuthRequestError ? caught.code : "UNKNOWN_ERROR";
      const message =
        code === "RATE_LIMITED"
          ? messages.common.tooManyAttempts
          : code === "INVALID_AUTH_TOKEN"
            ? t.invalidToken
            : t.unavailable;
      setError(message);
      errorToast(message);
    } finally {
      setPending(false);
    }
  }
  if (!token)
    return (
      <div className="grid gap-4">
        <FormStatus error={t.missing} />
        {/* Nút xin link đặt lại mới */}
        <Button asChild variant="secondary">
          <Link href="/forgot-password">{messages.common.requestAnotherLink}</Link>
        </Button>
      </div>
    );
  return (
    /* Form đặt lại mật khẩu */
    <form className="grid gap-4" onSubmit={onSubmit}>
      {/* Ô nhập mật khẩu mới */}
      <PasswordField
        label={messages.fields.newPassword}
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
        /* Nút xin link đặt lại mới */
        <Button asChild variant="secondary">
          <Link href="/forgot-password">{messages.common.requestAnotherLink}</Link>
        </Button>
      ) : null}
      {/* Nút Đặt lại mật khẩu */}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <LoadingLabel>{t.pending}</LoadingLabel> : t.submit}
      </Button>
    </form>
  );
}
