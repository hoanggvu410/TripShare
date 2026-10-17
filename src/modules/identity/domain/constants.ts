export const AUTH_TOKEN_BYTES = 32;
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
export const AUTH_TOKEN_ISSUE_COOLDOWN_MS = 60 * 1000;
export const JWT_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export const AUTH_MESSAGES = {
  register: "Check your email to verify your TripShare account.",
  verify: "Your email has been verified. You can now sign in.",
  resend: "If the account is eligible, a new verification email has been sent.",
  forgot: "If the account is eligible, a password reset email has been sent.",
  reset: "Your password has been reset. You can now sign in.",
} as const;
