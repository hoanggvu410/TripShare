import "server-only";

import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { Resend } from "resend";

import { getAuthEnvironment } from "@/shared/env/server";

export interface AuthEmail {
  kind: "email-verification" | "password-reset";
  to: string;
  link: string;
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
      const heading =
        message.kind === "email-verification"
          ? "Verify your TripShare email"
          : "Reset your TripShare password";
      const result = await resend.emails.send({
        from: environment.EMAIL_FROM,
        to: message.to,
        subject: heading,
        html: `<h1>${heading}</h1><p><a href="${message.link}">Continue to TripShare</a></p><p>If you did not request this email, you can ignore it.</p>`,
        text: `${heading}\n\n${message.link}\n\nIf you did not request this email, you can ignore it.`,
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
