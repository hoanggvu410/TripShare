// @vitest-environment node
import { describe, expect, it } from "vitest";

import { authEmailContent } from "@/modules/identity/server/email-content";

const link = "https://www.tripshare.tech/verify-email?token=abc";

describe("authEmailContent", () => {
  it("keeps the English email", () => {
    expect(authEmailContent({ kind: "email-verification", link, locale: "en" })).toEqual({
      subject: "Verify your TripShare email",
      html: `<html lang="en"><body><h1>Verify your TripShare email</h1><p><a href="${link}">Continue to TripShare</a></p><p>If you did not request this email, you can ignore it.</p></body></html>`,
      text: `Verify your TripShare email\n\n${link}\n\nIf you did not request this email, you can ignore it.`,
    });
  });

  it("writes both kinds in Vietnamese with the same link", () => {
    const verify = authEmailContent({ kind: "email-verification", link, locale: "vi" });
    const reset = authEmailContent({ kind: "password-reset", link, locale: "vi" });

    expect(verify.subject).toBe("Xác minh email TripShare của bạn");
    expect(reset.subject).toBe("Đặt lại mật khẩu TripShare");
    for (const email of [verify, reset]) {
      expect(email.html).toContain(`<a href="${link}">Tiếp tục đến TripShare</a>`);
      expect(email.html).toContain('lang="vi"');
      expect(email.text).toContain(link);
      expect(email.text).not.toContain("If you did not");
    }
  });
});
