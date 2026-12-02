import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SignOutButton, ThemeControl } from "@/modules/identity/ui/account-controls";
import {
  ForgotPasswordForm,
  LoginForm,
  RegisterForm,
  ResetPasswordForm,
  VerifyEmailForm,
} from "@/modules/identity/ui/auth-forms";
import { AuthShell, AuthTicket } from "@/modules/identity/ui/auth-shell";
import { AuthToastBridge } from "@/modules/identity/ui/auth-toast-bridge";
import { identityMessages } from "@/modules/identity/ui/messages";
import { queueAuthNotification } from "@/modules/identity/ui/notifications";
import { resetViewerSession, useViewer } from "@/modules/identity/ui/viewer";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const { push, replace, refresh, signIn, signOut, toastSuccess, toastError, toastWarning } =
  vi.hoisted(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    toastWarning: vi.fn(),
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
  usePathname: () => "/trips",
}));
vi.mock("next-auth/react", () => ({ signIn, signOut }));
vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: toastError, warning: toastWarning },
}));

// English words that must not be left in the Vietnamese UI ("Email", "Google" and "TripShare"
// are the same in both languages).
const ENGLISH =
  /\b(the|your|you|and|or|in|to|is|Sign|Password|password|Create|Send|Resend|Check|Forgot|Show|Hide|Confirm|Request|Back|Light|Dark|Appearance|Account|Welcome|Continue|Lantern|Boarding|Pass|friend|photo|Lost|Traveler|Verify|Use|Need)\b/;

/** Visible text plus the names and hints assistive tech reads. */
function allText(container: HTMLElement = document.body): string {
  const attributes = Array.from(
    container.querySelectorAll("[aria-label], [placeholder], [alt], [title]"),
  ).flatMap((element) =>
    ["aria-label", "placeholder", "alt", "title"].map((name) => element.getAttribute(name) ?? ""),
  );
  return [container.textContent ?? "", ...attributes].join(" | ");
}

function vi_(children: ReactNode) {
  return render(<LocaleProvider locale="vi">{children}</LocaleProvider>);
}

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
  for (const mock of [push, replace, refresh, signIn, signOut]) mock.mockReset();
  for (const mock of [toastSuccess, toastError, toastWarning]) mock.mockReset();
  window.sessionStorage.clear();
});

describe("identity UI in Vietnamese (plan 39 §4.4, WJ-J2)", () => {
  it("translates the sign-in form, its Google option and a wrong-password error", async () => {
    const user = userEvent.setup();
    signIn.mockResolvedValue({ ok: false, error: "CredentialsSignin", code: "credentials" });
    vi_(<LoginForm redirectTo="/trips" googleEnabled notice="email-verified" />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Đã xác minh email. Đăng nhập để tiếp tục.",
    );
    expect(screen.getByRole("link", { name: "Quên mật khẩu?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hiện mật khẩu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tiếp tục với Google" })).toBeInTheDocument();
    expect(screen.getByText("hoặc")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gửi lại" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Mật khẩu"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email hoặc mật khẩu không đúng.");
    expect(toastError).toHaveBeenCalledWith("Email hoặc mật khẩu không đúng.", { duration: 8_000 });
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("maps the sign-in rate limit and unverified email to Vietnamese", async () => {
    const user = userEvent.setup();
    signIn.mockResolvedValueOnce({ ok: false, error: "x", code: "email_not_verified" });
    vi_(<LoginForm redirectTo="/trips" googleEnabled={false} />);
    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Mật khẩu"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bạn cần xác minh email trước khi đăng nhập.",
    );
    expect(screen.getByRole("link", { name: "Gửi lại email xác minh" })).toBeInTheDocument();

    signIn.mockResolvedValueOnce({ ok: false, error: "x", code: "rate_limited" });
    await user.type(screen.getByLabelText("Mật khẩu"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Bạn đã thử quá nhiều lần."),
    );
  });

  it("translates the create-account form, its mismatch error and the duplicate-email actions", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({ error: { code: "EMAIL_UNAVAILABLE", message: "Email unavailable." } }, 409),
    );
    vi_(<RegisterForm redirectTo="/trips" googleEnabled />);

    expect(screen.getByLabelText("Mật khẩu")).toHaveAttribute("placeholder", "12–128 ký tự");
    expect(screen.getByRole("button", { name: "Hiện mật khẩu xác nhận" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);

    await user.type(screen.getByLabelText("Tên của bạn"), "Linh");
    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.type(screen.getByLabelText("Mật khẩu"), "valid-password");
    await user.type(screen.getByLabelText("Xác nhận mật khẩu"), "other-password");
    await user.click(screen.getByRole("button", { name: "Tạo tài khoản" }));
    expect(screen.getByText("Mật khẩu không khớp.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Xác nhận mật khẩu"));
    await user.type(screen.getByLabelText("Xác nhận mật khẩu"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Tạo tài khoản" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Không thể dùng email này để tạo tài khoản.",
    );
    expect(screen.getByRole("link", { name: "Đăng nhập" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Quên mật khẩu" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gửi lại email xác minh" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates the check-email screen, its delivery warning and countdown", () => {
    vi_(<VerifyEmailForm redirectTo="/trips" deliveryWarning initialCooldown />);

    expect(screen.getByRole("heading", { name: "Kiểm tra email của bạn" })).toBeInTheDocument();
    expect(screen.getByText("địa chỉ email của bạn")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("email đầu tiên chưa gửi được");
    expect(screen.getByRole("button", { name: "Gửi lại sau 60 giây" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Dùng email khác" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates the email confirmation link and its expired-link error", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({ error: { code: "INVALID_AUTH_TOKEN" } }, 400),
    );
    vi_(<VerifyEmailForm token="token" redirectTo="/trips" />);
    await user.click(screen.getByRole("button", { name: "Xác nhận email" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Link xác minh không hợp lệ hoặc đã hết hạn. Hãy yêu cầu link mới.",
    );
    expect(screen.getByRole("link", { name: "Yêu cầu link mới" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates the forgot-password form and its sent state", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(() => jsonResponse({ message: "ok" }));
    vi_(<ForgotPasswordForm />);
    expect(allText()).not.toMatch(ENGLISH);

    await user.type(screen.getByLabelText("Email"), "linh@example.com");
    await user.click(screen.getByRole("button", { name: "Gửi link đặt lại" }));

    expect(
      await screen.findByRole("heading", { name: "Kiểm tra email của bạn" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Link có hiệu lực trong 30 phút\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gửi lại sau 60 giây" })).toBeDisabled();
    expect(toastSuccess).toHaveBeenCalledWith(identityMessages.vi.forgot.sent);
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates the reset-password form, its missing link and its expired-link error", async () => {
    const user = userEvent.setup();
    const missing = vi_(<ResetPasswordForm />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Link đặt lại mật khẩu không hợp lệ hoặc bị thiếu.",
    );
    expect(screen.getByRole("link", { name: "Yêu cầu link khác" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
    missing.unmount();

    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({ error: { code: "INVALID_AUTH_TOKEN" } }, 400),
    );
    vi_(<ResetPasswordForm token="token" />);
    await user.type(screen.getByLabelText("Mật khẩu mới"), "valid-password-1");
    await user.click(screen.getByRole("button", { name: "Đặt lại mật khẩu" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Link đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.",
    );
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates the auth shell: brand, tabs and both stubs", () => {
    const shell = vi_(
      <AuthShell title="Tiêu đề" description="Mô tả" mode="login" callbackUrl="/trips">
        <p>Biểu mẫu</p>
      </AuthShell>,
    );
    const tabs = screen.getByRole("navigation", { name: "Tài khoản" });
    expect(tabs).toHaveTextContent("Đăng nhập");
    expect(tabs).toHaveTextContent("Đăng ký");
    expect(screen.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByAltText("Các xưởng đèn lồng sáng đèn về đêm ở Hội An")).toBeInTheDocument();
    expect(screen.getByText("Cả nhóm đã giữ chỗ cho bạn.")).toBeInTheDocument();
    expect(screen.getByText("1 bạn")).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
    shell.unmount();

    vi_(
      <AuthTicket stub="recovery" heading={<h2>Tiêu đề</h2>} description="Mô tả">
        <p>Biểu mẫu</p>
      </AuthTicket>,
    );
    expect(screen.getByText("Quầy tìm vé thất lạc")).toBeInTheDocument();
    expect(
      screen.getByText("Đèo Mã Pí Lèng · ảnh của Khánh Hmoong, CC BY 2.0"),
    ).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates the appearance control and sign out", async () => {
    const user = userEvent.setup();
    signOut.mockReturnValue(new Promise(() => {}));
    vi_(
      <>
        <ThemeControl />
        <SignOutButton />
      </>,
    );
    const group = screen.getByRole("radiogroup", { name: "Giao diện" });
    expect(group).toHaveTextContent("Sáng");
    expect(group).toHaveTextContent("Tối");
    expect(allText()).not.toMatch(ENGLISH);
    await user.click(screen.getByRole("button", { name: "Đăng xuất" }));
    expect(screen.getByRole("button", { name: "Đang đăng xuất…" })).toBeDisabled();
  });

  it("shows the queued sign-in toast in Vietnamese", async () => {
    queueAuthNotification("welcome-back");
    vi_(<AuthToastBridge />);
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Chào mừng bạn quay lại."));
  });

  it("keeps English without a provider", () => {
    render(<LoginForm redirectTo="/trips" googleEnabled />);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show password" })).toBeInTheDocument();
    // The scan used above does catch English.
    expect(allText()).toMatch(ENGLISH);
  });
});

describe("viewer fallback name", () => {
  function Probe() {
    return <p>{useViewer().user?.name ?? "-"}</p>;
  }

  beforeEach(() => resetViewerSession());
  afterEach(() => {
    document.documentElement.lang = "";
    vi.unstubAllGlobals();
  });

  it("names a signed-in account without a name in the page's language", async () => {
    document.documentElement.lang = "vi";
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ user: { id: "user-1", name: " ", image: null } })),
    );
    render(<Probe />);
    expect(await screen.findByText("Lữ khách")).toBeInTheDocument();
  });
});
