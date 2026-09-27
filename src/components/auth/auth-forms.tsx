"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

async function submitJson(path: string, body: unknown): Promise<string> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as ApiErrorBody & { message?: string };
  if (!response.ok) throw new Error(payload.error?.message ?? "Something went wrong.");
  return payload.message ?? "Done.";
}

function Field({
  label,
  name,
  type = "text",
  autoComplete,
  minLength,
  maxLength,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
}) {
  return (
    <label className="grid gap-2 text-sm font-semibold">
      <span>{label}</span>
      <Input
        name={name}
        type={type}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={maxLength}
        required
      />
    </label>
  );
}

function FormStatus({ message, error }: { message?: string; error?: string }) {
  if (!message && !error) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`rounded-control border px-3 py-2 text-sm ${
        error
          ? "border-coral/40 bg-coral-soft text-foreground"
          : "border-primary/25 bg-primary-soft text-foreground"
      }`}
    >
      {error ?? message}
    </p>
  );
}

export function LoginForm({
  redirectTo,
  googleEnabled,
}: {
  redirectTo: string;
  googleEnabled: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setPending(true);
    setError(undefined);
    const form = new FormData(formElement);

    try {
      const result = await signIn("credentials", {
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
        redirect: false,
        redirectTo,
      });
      if (!result.ok) {
        setError(
          result.code === "email_not_verified"
            ? "Verify your email before signing in. You can request a new link below."
            : "Email or password is incorrect.",
        );
        return;
      }
      router.push(redirectTo);
      router.refresh();
    } catch {
      setError("Sign in is temporarily unavailable.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5">
      <form className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={128}
        />
        <div className="flex justify-end">
          <Link
            href="/forgot-password"
            className="text-sm font-semibold text-primary hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Forgot password?
          </Link>
        </div>
        <FormStatus error={error} />
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      {googleEnabled ? (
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
            onClick={() => signIn("google", { redirectTo })}
          >
            Continue with Google
          </Button>
        </>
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

export function RegisterForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    const form = new FormData(formElement);
    try {
      setMessage(
        await submitJson("/api/v1/auth/register", {
          name: String(form.get("name") ?? ""),
          email: String(form.get("email") ?? ""),
          password: String(form.get("password") ?? ""),
        }),
      );
      formElement.reset();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Registration failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <Field label="Name" name="name" autoComplete="name" maxLength={80} />
      <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
      />
      <p className="text-xs leading-5 text-muted-foreground">
        Use 12–128 characters. Your password is preserved exactly as entered.
      </p>
      <FormStatus message={message} error={error} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}

export function VerifyEmailForm({ token }: { token?: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function verify() {
    if (!token) return;
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    try {
      setMessage(await submitJson("/api/v1/auth/verify-email", { token }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Verification failed.");
    } finally {
      setPending(false);
    }
  }

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    const form = new FormData(event.currentTarget);
    try {
      setMessage(
        await submitJson("/api/v1/auth/resend-verification", {
          email: String(form.get("email") ?? ""),
        }),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-6">
      {token ? (
        <Button type="button" size="lg" disabled={pending} onClick={verify}>
          {pending ? "Verifying…" : "Verify email"}
        </Button>
      ) : (
        <p className="rounded-control bg-surface-muted p-3 text-sm text-muted-foreground">
          Open the link from your verification email, or request a fresh link below.
        </p>
      )}
      <FormStatus message={message} error={error} />
      <form className="grid gap-3 border-t border-border pt-5" onSubmit={resend}>
        <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
        <Button type="submit" variant="secondary" disabled={pending}>
          Resend verification email
        </Button>
      </form>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    const form = new FormData(event.currentTarget);
    try {
      setMessage(
        await submitJson("/api/v1/auth/forgot-password", {
          email: String(form.get("email") ?? ""),
        }),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <Field label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
      <FormStatus message={message} error={error} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token?: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const formElement = event.currentTarget;
    setPending(true);
    setMessage(undefined);
    setError(undefined);
    const form = new FormData(formElement);
    try {
      setMessage(
        await submitJson("/api/v1/auth/reset-password", {
          token,
          password: String(form.get("password") ?? ""),
        }),
      );
      formElement.reset();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Reset failed.");
    } finally {
      setPending(false);
    }
  }

  if (!token) {
    return (
      <div className="grid gap-4">
        <FormStatus error="This reset link is missing its token." />
        <Button asChild variant="secondary">
          <Link href="/forgot-password">Request another link</Link>
        </Button>
      </div>
    );
  }

  return (
    <form className="grid gap-4" onSubmit={onSubmit}>
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
      />
      <FormStatus message={message} error={error} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Resetting…" : "Reset password"}
      </Button>
    </form>
  );
}
