import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

const PURPOSE = "trip-invite";
const VERSION = 1;
export const DEFAULT_INVITE_TTL_SECONDS = 7 * 24 * 60 * 60;

interface InvitePayload {
  v: number;
  purpose: string;
  tripId: string;
  iat: number;
  exp: number;
}

export class InviteTokenError extends Error {
  constructor(readonly reason: "invalid" | "expired") {
    super(reason === "expired" ? "Invite token has expired." : "Invite token is invalid.");
  }
}

/** Ký nội dung lời mời bằng HMAC. */
function sign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

/** Tạo token lời mời có hạn. */
export function createInviteToken(
  tripId: string,
  secret: string,
  now = new Date(),
  ttlSeconds = DEFAULT_INVITE_TTL_SECONDS,
) {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const payload: InvitePayload = {
    v: VERSION,
    purpose: PURPOSE,
    tripId,
    iat: issuedAt,
    exp: issuedAt + ttlSeconds,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return {
    token: `${encodedPayload}.${sign(encodedPayload, secret)}`,
    expiresAt: new Date(payload.exp * 1000),
  };
}

/** Kiểm tra token lời mời. */
export function verifyInviteToken(token: string, secret: string, now = new Date()): InvitePayload {
  const [encodedPayload, signature, extra] = token.split(".");
  if (!encodedPayload || !signature || extra) throw new InviteTokenError("invalid");

  const expected = Buffer.from(sign(encodedPayload, secret));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new InviteTokenError("invalid");
  }

  let payload: InvitePayload;
  try {
    payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as InvitePayload;
  } catch {
    throw new InviteTokenError("invalid");
  }

  if (
    payload.v !== VERSION ||
    payload.purpose !== PURPOSE ||
    typeof payload.tripId !== "string" ||
    !payload.tripId ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.exp)
  ) {
    throw new InviteTokenError("invalid");
  }
  if (payload.exp <= Math.floor(now.getTime() / 1000)) throw new InviteTokenError("expired");
  return payload;
}
