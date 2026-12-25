import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/db", () => ({ prisma: {} }));

import {
  createVerificationTicket,
  readVerificationTicket,
} from "@/modules/identity/server/verification-ticket";

const SECRET = "test-secret-with-enough-length-0123456789";
const NOW = new Date("2026-12-25T00:00:00.000Z");

describe("verification ticket", () => {
  it("names the account it was issued for until it expires a day later", () => {
    const ticket = createVerificationTicket("user_1", NOW, SECRET);
    expect(readVerificationTicket(ticket, NOW, SECRET)).toBe("user_1");
    const almostDay = new Date(NOW.getTime() + 24 * 60 * 60 * 1000 - 1000);
    expect(readVerificationTicket(ticket, almostDay, SECRET)).toBe("user_1");
    const day = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    expect(readVerificationTicket(ticket, day, SECRET)).toBeNull();
  });

  it("refuses a ticket signed with another key or changed in any part", () => {
    const ticket = createVerificationTicket("user_1", NOW, SECRET);
    expect(readVerificationTicket(ticket, NOW, `${SECRET}x`)).toBeNull();
    const [payload, signature] = ticket.split(".");
    const otherUser = Buffer.from(
      Buffer.from(payload, "base64url").toString("utf8").replace("user_1", "user_2"),
    ).toString("base64url");
    expect(readVerificationTicket(`${otherUser}.${signature}`, NOW, SECRET)).toBeNull();
    expect(readVerificationTicket(`${payload}.${signature.slice(1)}`, NOW, SECRET)).toBeNull();
    for (const broken of ["", "abc", "a.b.c", ".", `${payload}.`]) {
      expect(readVerificationTicket(broken, NOW, SECRET)).toBeNull();
    }
  });
});
