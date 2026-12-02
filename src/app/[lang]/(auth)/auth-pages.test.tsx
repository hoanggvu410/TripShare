import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/shared/i18n/locale-provider";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/shared/env/server", () => ({ getAuthEnvironment: () => ({}) }));
vi.mock("@/app/[lang]/(landing)/_components/landing-page", () => ({ LandingPage: () => null }));
vi.mock("@/app/[lang]/(landing)/_components/auth-route-modal", () => ({
  AuthRouteModal: () => null,
}));

import ForgotPasswordPage, {
  generateMetadata as forgotMetadata,
} from "@/app/[lang]/(auth)/forgot-password/page";
import { generateMetadata as loginMetadata } from "@/app/[lang]/(auth)/login/page";
import { generateMetadata as registerMetadata } from "@/app/[lang]/(auth)/register/page";
import ResetPasswordPage, {
  generateMetadata as resetMetadata,
} from "@/app/[lang]/(auth)/reset-password/page";
import VerifyEmailPage, {
  generateMetadata as verifyMetadata,
} from "@/app/[lang]/(auth)/verify-email/page";

const ENGLISH =
  /\b(the|your|you|and|or|to|Sign|sign|Password|password|Reset|Send|Back|Verify|Confirm|Almost|Check|Choose|devices|Lantern|Lost|photo)\b/;

const lang = (value: string) => ({ params: Promise.resolve({ lang: value }) });
const noQuery = { searchParams: Promise.resolve({}) };

function allText(): string {
  const attributes = Array.from(
    document.body.querySelectorAll("[aria-label], [placeholder], [alt]"),
  ).flatMap((element) =>
    ["aria-label", "placeholder", "alt"].map((name) => element.getAttribute(name) ?? ""),
  );
  return [document.body.textContent ?? "", ...attributes].join(" | ");
}

describe("auth pages in Vietnamese (plan 39 §4.4, WJ-J2)", () => {
  it("titles every auth page per locale, English unchanged", async () => {
    expect((await loginMetadata(lang("vi"))).title).toBe("Đăng nhập · TripShare");
    expect((await registerMetadata(lang("vi"))).title).toBe("Tạo tài khoản · TripShare");
    expect((await forgotMetadata(lang("vi"))).title).toBe("Quên mật khẩu · TripShare");
    expect((await resetMetadata(lang("vi"))).title).toBe("Mật khẩu mới · TripShare");
    expect((await verifyMetadata(lang("vi"))).title).toBe("Xác minh email · TripShare");

    expect((await loginMetadata(lang("en"))).title).toBe("Sign in · TripShare");
    expect((await registerMetadata(lang("en"))).title).toBe("Create account · TripShare");
    expect((await forgotMetadata(lang("en"))).title).toBe("Forgot password · TripShare");
    expect((await resetMetadata(lang("en"))).title).toBe("New password · TripShare");
    expect((await verifyMetadata(lang("en"))).title).toBe("Verify email · TripShare");
  });

  it("translates the forgot-password page", async () => {
    render(<LocaleProvider locale="vi">{await ForgotPasswordPage(lang("vi"))}</LocaleProvider>);
    expect(screen.getByRole("heading", { level: 1, name: "Đặt lại mật khẩu" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Quay lại đăng nhập" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByRole("link", { name: "TripShare, trang chủ" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates the reset-password page without a token", async () => {
    render(
      <LocaleProvider locale="vi">
        {await ResetPasswordPage({ ...lang("vi"), ...noQuery })}
      </LocaleProvider>,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Chọn mật khẩu mới" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Các thiết bị khác vẫn giữ đăng nhập.")).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("translates both verify-email headings", async () => {
    const waiting = render(
      <LocaleProvider locale="vi">
        {await VerifyEmailPage({ ...lang("vi"), ...noQuery })}
      </LocaleProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Sắp xong rồi" })).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
    waiting.unmount();

    render(
      <LocaleProvider locale="vi">
        {await VerifyEmailPage({
          ...lang("vi"),
          searchParams: Promise.resolve({ token: "token" }),
        })}
      </LocaleProvider>,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Xác minh email của bạn" }),
    ).toBeInTheDocument();
    expect(allText()).not.toMatch(ENGLISH);
  });

  it("keeps the English page text", async () => {
    render(await ForgotPasswordPage(lang("en")));
    expect(
      screen.getByRole("heading", { level: 1, name: "Reset your password" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toBeInTheDocument();
  });
});
