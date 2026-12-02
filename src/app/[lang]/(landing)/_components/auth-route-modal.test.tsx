import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { search } = vi.hoisted(() => ({ search: { current: new URLSearchParams() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => search.current,
  usePathname: () => "/login",
}));
// The forms are tested on their own; here only what the popup hands them matters.
vi.mock("@/modules/identity/ui/auth-forms", () => ({
  LoginForm: (props: Record<string, unknown>) => (
    <pre data-testid="login-props">{JSON.stringify(props)}</pre>
  ),
  RegisterForm: (props: Record<string, unknown>) => (
    <pre data-testid="register-props">{JSON.stringify(props)}</pre>
  ),
}));

import { AuthRouteModal } from "@/app/[lang]/(landing)/_components/auth-route-modal";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { landingMessages } from "@/app/[lang]/(landing)/_components/messages";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

function props(testId: "login-props" | "register-props"): Record<string, unknown> {
  return JSON.parse(screen.getByTestId(testId).textContent ?? "{}") as Record<string, unknown>;
}

beforeEach(() => {
  search.current = new URLSearchParams();
});

describe("AuthRouteModal (plan 36 G2: the query string is read in the browser)", () => {
  it("opens the sign-in popup with the default redirect and the Google flag", () => {
    render(<AuthRouteModal mode="login" googleEnabled closeHref="/" />);
    expect(screen.getByRole("dialog", { name: "Welcome back" })).toBeInTheDocument();
    expect(props("login-props")).toEqual({
      redirectTo: "/discover",
      googleEnabled: true,
      providerError: false,
    });
  });

  it("keeps a safe callbackUrl and drops an outside one", () => {
    search.current = new URLSearchParams({ callbackUrl: "/trips/abc/plan" });
    const { unmount } = render(<AuthRouteModal mode="register" googleEnabled={false} />);
    expect(screen.getByRole("dialog", { name: "Create account" })).toBeInTheDocument();
    expect(props("register-props")).toEqual({
      redirectTo: "/trips/abc/plan",
      googleEnabled: false,
    });
    unmount();

    search.current = new URLSearchParams({ callbackUrl: "//evil.example/" });
    render(<AuthRouteModal mode="register" googleEnabled={false} />);
    expect(props("register-props").redirectTo).toBe("/discover");
  });

  it("passes the notices and only the presence of a provider error, never its value", () => {
    search.current = new URLSearchParams({ verified: "1", error: "<script>x</script>" });
    const { unmount } = render(<AuthRouteModal mode="login" googleEnabled={false} />);
    expect(props("login-props")).toMatchObject({ notice: "email-verified", providerError: true });
    expect(document.body.textContent).not.toContain("<script>");
    unmount();

    search.current = new URLSearchParams({ passwordReset: "1" });
    render(<AuthRouteModal mode="login" googleEnabled={false} />);
    expect(props("login-props")).toMatchObject({ notice: "password-reset", providerError: false });
  });
});

describe("AuthRouteModal in Vietnamese (Wave J)", () => {
  it("titles the sign-in and sign-up popups in Vietnamese", () => {
    const { unmount } = render(
      <LocaleProvider locale="vi">
        <AuthRouteModal mode="login" googleEnabled closeHref="/" />
      </LocaleProvider>,
    );
    const dialog = screen.getByRole("dialog", { name: "Chào mừng bạn trở lại" });
    expect(dialog).toHaveAccessibleDescription("Đăng nhập vào tài khoản TripShare của bạn.");
    // The forms and the ticket frame belong to identity (J2): only the popup's own words here.
    const modalText = { en: landingMessages.en.modal, vi: landingMessages.vi.modal };
    expect(findEnglishLeft(dialog, [modalText])).toEqual([]);
    unmount();

    render(
      <LocaleProvider locale="vi">
        <AuthRouteModal mode="register" googleEnabled={false} closeHref="/" />
      </LocaleProvider>,
    );
    expect(screen.getByRole("dialog", { name: "Tạo tài khoản" })).toHaveAccessibleDescription(
      "Tạo một tài khoản TripShare.",
    );
  });
});
