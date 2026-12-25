import type { AuthEmail } from "@/modules/identity/server/email-service";
import type { Locale } from "@/shared/i18n/locales";

interface EmailCopy {
  headings: Record<AuthEmail["kind"], string>;
  action: string;
  ignore: string;
}

const COPY: Record<Locale, EmailCopy> = {
  en: {
    headings: {
      "email-verification": "Verify your TripShare email",
      "password-reset": "Reset your TripShare password",
    },
    action: "Continue to TripShare",
    ignore: "If you did not request this email, you can ignore it.",
  },
  vi: {
    headings: {
      "email-verification": "Xác minh email TripShare của bạn",
      "password-reset": "Đặt lại mật khẩu TripShare",
    },
    action: "Tiếp tục đến TripShare",
    ignore: "Nếu bạn không yêu cầu email này, bạn có thể bỏ qua.",
  },
};

/** Soạn tiêu đề và nội dung email xác thực theo ngôn ngữ của người nhận. */
export function authEmailContent({ kind, link, locale }: Omit<AuthEmail, "to">): {
  subject: string;
  html: string;
  text: string;
} {
  const copy = COPY[locale];
  const heading = copy.headings[kind];
  return {
    subject: heading,
    html: `<html lang="${locale}"><body><h1>${heading}</h1><p><a href="${link}">${copy.action}</a></p><p>${copy.ignore}</p></body></html>`,
    text: `${heading}\n\n${link}\n\n${copy.ignore}`,
  };
}
