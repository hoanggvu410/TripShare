"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";

import { AuthModal } from "@/app/[lang]/(landing)/_components/auth-modal";
import { getSafeAuthRedirect } from "@/modules/identity/domain/redirect";
import { landingMessages } from "@/app/[lang]/(landing)/_components/messages";
import { LoginForm, RegisterForm } from "@/modules/identity/ui/auth-forms";
import { useMessages } from "@/shared/i18n/locale-provider";

export interface AuthRouteModalProps {
  mode: "login" | "register";
  /** Google shows only when its OAuth client is configured (A-D11); read on the server. */
  googleEnabled: boolean;
  /** Set for the full /login and /register pages: closing goes here. */
  closeHref?: string;
}

/** What the query string asks for; never renders a provider error's value. */
/** Đọc tham số trên URL (trang quay lại, thông báo) cho hộp thoại đăng nhập. */
function readQuery(params: Pick<URLSearchParams, "get" | "has">) {
  const callbackUrl = getSafeAuthRedirect(params.get("callbackUrl"));
  const notice =
    params.get("verified") === "1"
      ? ("email-verified" as const)
      : params.get("passwordReset") === "1"
        ? ("password-reset" as const)
        : undefined;
  return { callbackUrl, notice, providerError: params.has("error") };
}

/** Nội dung hộp thoại đăng nhập hoặc đăng ký theo chế độ. */
function Modal({
  mode,
  googleEnabled,
  closeHref,
  query,
}: AuthRouteModalProps & { query: ReturnType<typeof readQuery> }) {
  const t = useMessages(landingMessages).modal;
  const copy =
    mode === "login"
      ? { title: t.loginTitle, description: t.loginDescription }
      : { title: t.registerTitle, description: t.registerDescription };
  return (
    <AuthModal
      mode={mode}
      callbackUrl={query.callbackUrl}
      closeHref={closeHref}
      title={copy.title}
      description={copy.description}
    >
      {mode === "login" ? (
        /* Form đăng nhập */
        <LoginForm
          redirectTo={query.callbackUrl}
          googleEnabled={googleEnabled}
          notice={query.notice}
          providerError={query.providerError}
        />
      ) : (
        /* Form đăng ký */
        <RegisterForm redirectTo={query.callbackUrl} googleEnabled={googleEnabled} />
      )}
    </AuthModal>
  );
}

/** Hộp thoại lấy tham số từ URL hiện tại. */
function ModalFromQuery(props: AuthRouteModalProps) {
  return <Modal {...props} query={readQuery(useSearchParams())} />;
}

const EMPTY_QUERY = readQuery(new URLSearchParams());

/**
 * The sign-in or sign-up popup for /login and /register (UI-02 §4.8). Plan 36 G2: the pages are
 * static, so the query string (callbackUrl, verified, passwordReset, error) is read in the
 * browser. The static HTML already holds the popup with the defaults; the browser fills in the
 * query before anyone can submit.
 */
/** Hộp thoại cho /login và /register, có bản dự phòng khi chờ tham số. */
export function AuthRouteModal(props: AuthRouteModalProps) {
  return (
    <React.Suspense fallback={<Modal {...props} query={EMPTY_QUERY} />}>
      <ModalFromQuery {...props} />
    </React.Suspense>
  );
}
