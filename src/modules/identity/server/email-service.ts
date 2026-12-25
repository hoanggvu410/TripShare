import "server-only";

import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { Resend } from "resend";

import { authEmailContent } from "@/modules/identity/server/email-content";
import { getAuthEnvironment } from "@/shared/env/server";
import type { Locale } from "@/shared/i18n/locales";

export interface AuthEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
  /** The language the person was using when they asked for the email. */
  locale: Locale;
}

export interface EmailDelivery {
  send(message: AuthEmail): Promise<void>;
}

/** Lưu email ra file khi phát triển và test. */
async function captureEmail(fileName: string, message: AuthEmail): Promise<void> {
  const absoluteFileName = path.join(process.cwd(), ".tripshare", path.basename(fileName));
  await mkdir(path.dirname(absoluteFileName), { recursive: true });
  await appendFile(
    absoluteFileName,
    `${JSON.stringify({ ...message, capturedAt: new Date().toISOString() })}\n`,
    { encoding: "utf8", mode: 0o600 },
  );
}

export const emailDelivery: EmailDelivery = {
  async send(message) {
    const environment = getAuthEnvironment();

    if (environment.RESEND_API_KEY && environment.EMAIL_FROM) {
      const resend = new Resend(environment.RESEND_API_KEY);
      const result = await resend.emails.send({
        from: environment.EMAIL_FROM,
        to: message.to,
        ...authEmailContent(message),
      });

      if (result.error) throw new Error("Email provider rejected the message.");
      return;
    }

    if (environment.NODE_ENV !== "production" && environment.AUTH_EMAIL_CAPTURE_FILE) {
      await captureEmail(environment.AUTH_EMAIL_CAPTURE_FILE, message);
      return;
    }

    throw new Error("Email delivery is not configured.");
  },
};
