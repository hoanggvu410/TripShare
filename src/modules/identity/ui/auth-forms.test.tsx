import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ForgotPasswordForm,
  LoginForm,
  RegisterForm,
  VerifyEmailForm,
} from "@/modules/identity/ui/auth-forms";

const { push, replace, refresh, signIn, toastSuccess, toastError, toastWarning } = vi.hoisted(
  () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    signIn: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    toastWarning: vi.fn(),
  }),
);

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh }) }));
vi.mock("next-auth/react", () => ({ signIn }));
vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: toastError, warning: toastWarning },
}));

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  push.mockReset();
  replace.mockReset();
  refresh.mockReset();
  signIn.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  toastWarning.mockReset();
  window.sessionStorage.clear();
});

describe("auth forms", () => {
  it("moves a successful registration to the masked check-email state", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({ message: "Check your email.", verificationTicket: "ticket-1" }, 201),
    );
    render(<RegisterForm redirectTo="/trips/kyoto" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Your name"), "Linh");
    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.type(screen.getByLabelText("Confirm password"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/verify-email?callbackUrl=%2Ftrips%2Fkyoto&sent=1"),
    );
    expect(window.sessionStorage.getItem("tripshare-pending-auth-email")).toBe("linh@example.com");
    // Plan 30 §7: the waiting tab keeps the ticket to ask whether the address was verified.
    expect(window.sessionStorage.getItem("tripshare-verification-ticket")).toBe("ticket-1");
    expect(toastSuccess).toHaveBeenCalled();
  });

  it("keeps safe registration fields, clears the password, and offers recovery actions", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({ error: { code: "EMAIL_UNAVAILABLE" } }, 409),
    );
    render(<RegisterForm redirectTo="/trips" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Your name"), "Linh");
    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.type(screen.getByLabelText("Confirm password"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This email can't be used to create an account.");
    expect(alert).toHaveFocus();
    expect(screen.getByLabelText("Your name")).toHaveValue("Linh");
    expect(screen.getByLabelText("Email")).toHaveValue("linh@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByLabelText("Confirm password")).toHaveValue("");
    expect(screen.getByRole("link", { name: "Sign in" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Forgot password" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Resend verification email" })).toBeVisible();
    expect(toastError).toHaveBeenCalled();
  });

  it("recovers from a committed registration whose first email delivery failed", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({ error: { code: "EMAIL_DELIVERY_FAILED" } }, 503),
    );
    render(<RegisterForm redirectTo="/trips" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Your name"), "Linh");
    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.type(screen.getByLabelText("Confirm password"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/verify-email?callbackUrl=%2Ftrips&sent=1&delivery=failed",
      ),
    );
    expect(push.mock.calls[0]?.[0]).not.toContain("linh%40example.com");
    expect(window.sessionStorage.getItem("tripshare-pending-auth-email")).toBe("linh@example.com");
    expect(toastWarning).toHaveBeenCalled();
  });

  it("sends Confirm password with the registration body", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => jsonResponse({ message: "Check your email." }, 201));
    render(<RegisterForm redirectTo="/trips" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Your name"), "Linh");
    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.type(screen.getByLabelText("Confirm password"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [path, init] = fetchMock.mock.calls[0]!;
    expect(path).toBe("/api/v1/auth/register");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "Linh",
      email: "linh@example.com",
      password: "valid-password",
      confirmPassword: "valid-password",
      callbackUrl: "/trips",
    });
  });

  it("blocks a mismatched Confirm password at the field without sending a request", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => jsonResponse({ message: "Check your email." }, 201));
    render(<RegisterForm redirectTo="/trips" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Your name"), "Linh");
    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    const confirm = screen.getByLabelText("Confirm password");
    await user.type(confirm, "valid-passwort");
    // No nagging while typing: the match error waits for blur or submit.
    expect(confirm).not.toHaveAttribute("aria-invalid");

    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(confirm).toHaveAttribute("aria-invalid", "true");
    expect(confirm).toHaveFocus();
    expect(confirm).toHaveAccessibleDescription("Passwords don't match.");
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("12–128 characters.");

    // Fixing the last character clears the error as soon as the two match.
    await user.type(confirm, "{Backspace}d");
    expect(confirm).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Passwords don't match.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("shows the match error when leaving a filled Confirm password", async () => {
    const user = userEvent.setup();
    render(<RegisterForm redirectTo="/trips" googleEnabled={false} />);

    // Tabbing through an empty field says nothing.
    await user.click(screen.getByLabelText("Confirm password"));
    await user.tab();
    expect(screen.queryByText("Passwords don't match.")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.type(screen.getByLabelText("Confirm password"), "other-password");
    await user.tab();
    expect(screen.getByText("Passwords don't match.")).toBeVisible();
  });

  it("gives each password visibility toggle its own name", async () => {
    const user = userEvent.setup();
    render(<RegisterForm redirectTo="/trips" googleEnabled={false} />);

    await user.click(screen.getByRole("button", { name: "Show password confirmation" }));
    expect(screen.getByLabelText("Confirm password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Hide password confirmation" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Show password" })).toBeVisible();
    // A loose (substring, any case) label lookup, like Playwright's getByLabel, finds only the
    // field: the toggle's name never contains "confirm password".
    expect(screen.getAllByLabelText(/confirm password/i)).toEqual([
      screen.getByLabelText("Confirm password"),
    ]);
  });

  it.each([
    [
      "sign in",
      (googleEnabled: boolean) => (
        <LoginForm redirectTo="/trips/kyoto" googleEnabled={googleEnabled} />
      ),
    ],
    [
      "create account",
      (googleEnabled: boolean) => (
        <RegisterForm redirectTo="/trips/kyoto" googleEnabled={googleEnabled} />
      ),
    ],
  ])("offers Continue with Google on %s only when it is configured", async (_, form) => {
    const user = userEvent.setup();
    signIn.mockReturnValue(new Promise(() => {}));
    const { unmount } = render(form(false));
    expect(screen.queryByRole("button", { name: "Continue with Google" })).not.toBeInTheDocument();
    unmount();

    render(form(true));
    const google = screen.getByRole("button", { name: "Continue with Google" });
    await user.click(google);
    expect(signIn).toHaveBeenCalledWith("google", { redirectTo: "/trips/kyoto" });
    // Both actions wait while Google redirects.
    expect(google).toBeDisabled();
  });

  it("reports a Google failure on the create-account form and re-enables it", async () => {
    const user = userEvent.setup();
    signIn.mockRejectedValue(new Error("network"));
    render(<RegisterForm redirectTo="/trips" googleEnabled />);

    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Google sign-in is temporarily unavailable.",
    );
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(toastError).toHaveBeenCalled();
  });

  it("never consumes a verification token until Confirm email is selected", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => jsonResponse({ message: "Verified." }));
    render(<VerifyEmailForm token={"a".repeat(43)} redirectTo="/trips/kyoto" />);

    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm email" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(replace).toHaveBeenCalledWith("/login?verified=1&callbackUrl=%2Ftrips%2Fkyoto");
  });

  it("announces a confirmed email so a waiting tab can move on", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() => jsonResponse({ message: "Verified." }));
    window.localStorage.clear();
    render(<VerifyEmailForm token={"a".repeat(43)} redirectTo="/trips" />);

    await user.click(screen.getByRole("button", { name: "Confirm email" }));

    await waitFor(() =>
      expect(window.localStorage.getItem("tripshare-email-verified-at")).not.toBeNull(),
    );
  });

  it("turns the waiting tab into a sign-in step when another tab verifies", async () => {
    render(<VerifyEmailForm redirectTo="/trips/kyoto" initialCooldown />);
    expect(screen.getByRole("button", { name: /Resend in/ })).toBeDisabled();

    window.dispatchEvent(
      new StorageEvent("storage", { key: "tripshare-email-verified-at", newValue: "1" }),
    );

    expect(await screen.findByText("Email verified. Sign in to continue.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?verified=1&callbackUrl=%2Ftrips%2Fkyoto",
    );
    expect(screen.queryByRole("button", { name: /Resend/ })).not.toBeInTheDocument();
  });

  it("notices a verification done in another browser when the person comes back to the tab", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      window.sessionStorage.setItem("tripshare-verification-ticket", "ticket/1");
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockImplementationOnce(() => jsonResponse({ verified: false }))
        .mockImplementationOnce(() => jsonResponse({ verified: true }));
      render(<VerifyEmailForm redirectTo="/trips/kyoto" initialCooldown />);

      // Back from the Gmail app: asks at once.
      window.dispatchEvent(new Event("focus"));
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith(
          "/api/v1/auth/verification-status?ticket=ticket%2F1",
          { cache: "no-store" },
        ),
      );
      expect(screen.getByText("Check your email")).toBeInTheDocument();

      // Then every 10 seconds while the tab is visible.
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await screen.findByText("Email verified. Sign in to continue.")).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(window.sessionStorage.getItem("tripshare-verification-ticket")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops asking once the ticket is no longer valid", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      window.sessionStorage.setItem("tripshare-verification-ticket", "old");
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(() => jsonResponse({ error: { code: "INVALID_TICKET" } }, 400));
      render(<VerifyEmailForm redirectTo="/trips" />);
      await vi.advanceTimersByTimeAsync(10_000);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      await vi.advanceTimersByTimeAsync(30_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(window.sessionStorage.getItem("tripshare-verification-ticket")).toBeNull();
      expect(screen.getByText("Check your email")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not ask the server without a ticket", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    render(<VerifyEmailForm redirectTo="/trips" />);
    window.dispatchEvent(new Event("focus"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores unrelated storage changes and offers a sign-in link for another device", () => {
    render(<VerifyEmailForm redirectTo="/trips" />);
    window.dispatchEvent(new StorageEvent("storage", { key: "other", newValue: "1" }));

    expect(screen.getByText("Check your email")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Verified on another device? Sign in" }),
    ).toHaveAttribute("href", "/login?verified=1&callbackUrl=%2Ftrips");
  });

  it("lays both forms out one field per row; Forgot password? shares the Password label line", () => {
    const { unmount } = render(<LoginForm redirectTo="/trips" googleEnabled />);
    const forgot = screen.getByRole("link", { name: "Forgot password?" });
    const passwordLabel = screen.getByText("Password", { selector: "label" });
    // The link sits on the label's own row, so it adds no row that register does not have.
    expect(forgot.parentElement).toBe(passwordLabel.parentElement);
    // Sign-in is two single-width rows (Email, Password), then the buttons.
    const fields = screen.getByLabelText("Email").closest("div.grid");
    expect(fields).not.toHaveClass("sm:grid-cols-2");
    expect(fields?.children).toHaveLength(2);
    unmount();

    render(<RegisterForm redirectTo="/trips" googleEnabled />);
    const registerFields = screen.getByLabelText("Your name").closest("div.grid");
    // Four fields, one per row, at every width (no two-column grid).
    expect(registerFields).not.toHaveClass("sm:grid-cols-2");
    expect(registerFields?.children).toHaveLength(4);
    expect(Array.from(registerFields?.querySelectorAll("input") ?? []).map((i) => i.name)).toEqual([
      "name",
      "email",
      "password",
      "confirmPassword",
    ]);
    expect(screen.queryByRole("link", { name: "Forgot password?" })).not.toBeInTheDocument();
  });

  it("puts the password length rule in the placeholder and the description, not in a row", () => {
    render(<RegisterForm redirectTo="/trips" googleEnabled={false} />);
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("placeholder", "12–128 characters");
    expect(password).toHaveAccessibleDescription("12–128 characters.");
    // The description text is for assistive tech only; it takes no visible row.
    expect(screen.getByText("12–128 characters.")).toHaveClass("sr-only");
  });

  it("shows the verified notice until an error takes its place", async () => {
    const user = userEvent.setup();
    signIn.mockResolvedValue({ ok: true, error: "CredentialsSignin", code: "CredentialsSignin" });
    render(<LoginForm redirectTo="/trips" googleEnabled={false} notice="email-verified" />);
    expect(screen.getByRole("status")).toHaveTextContent("Email verified. Sign in to continue.");

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    // One status line at a time, so the form still fits its fixed frame.
    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("does not call a server fault a wrong password", async () => {
    const user = userEvent.setup();
    // A thrown authorize error (database waking up) comes back as Configuration, not CredentialsSignin.
    signIn.mockResolvedValue({ ok: false, error: "Configuration", code: "configuration" });
    render(<LoginForm redirectTo="/trips" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign in is temporarily unavailable. Please try again.",
    );
    expect(screen.queryByText("Email or password is incorrect.")).not.toBeInTheDocument();
  });

  it("shows wrong-credential feedback inline and as a toast while clearing the password", async () => {
    const user = userEvent.setup();
    // Auth.js v5 may report a credentials failure with ok=true plus an error code.
    signIn.mockResolvedValue({ ok: true, error: "CredentialsSignin", code: "CredentialsSignin" });
    render(<LoginForm redirectTo="/trips" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.getByLabelText("Email")).toHaveValue("linh@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(toastError).toHaveBeenCalled();
  });

  it("offers an unverified user a generic resend path without putting email in the URL", async () => {
    const user = userEvent.setup();
    signIn.mockResolvedValue({
      ok: true,
      error: "CredentialsSignin",
      code: "email_not_verified",
    });
    render(<LoginForm redirectTo="/trips" googleEnabled={false} />);

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const link = await screen.findByRole("link", { name: "Resend verification email" });
    expect(link).toHaveAttribute("href", "/verify-email?callbackUrl=%2Ftrips");
    await user.click(link);
    expect(window.sessionStorage.getItem("tripshare-pending-auth-email")).toBe("linh@example.com");
    expect(toastWarning).toHaveBeenCalled();
  });

  it("shows a dedicated generic check-email state and UX countdown for forgot password", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({ message: "If an eligible account exists, an email will be sent." }, 202),
    );
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(screen.getByText(/li\*+@example\.com/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Send again in 60s" })).toBeDisabled();
  });

  it("says plainly when a reset email is rate limited", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse(
        { error: { code: "RATE_LIMITED", message: "Too many requests. Try again later." } },
        429,
      ),
    );
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Too many attempts. Try again later.")).toBeVisible();
    expect(toastError).toHaveBeenCalledWith("Too many attempts. Try again later.", {
      duration: 8_000,
    });
  });
});
