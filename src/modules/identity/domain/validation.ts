import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .max(254)
  .email()
  .transform((email) => email.toLowerCase());
const passwordSchema = z.string().min(12).max(128);
const callbackUrlSchema = z.string().max(2048).optional();
const rawAuthTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

/**
 * `confirmPassword` (A-D12) must equal `password` exactly; a mismatch is a `VALIDATION_ERROR` on
 * `confirmPassword`. The parsed value drops it, so the service never sees the second copy.
 */
export const registerSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().max(128),
    callbackUrl: callbackUrlSchema,
  })
  .strict()
  .refine((input) => input.confirmPassword === input.password, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })
  .transform(({ name, email, password, callbackUrl }) => ({
    name,
    email,
    password,
    ...(callbackUrl === undefined ? {} : { callbackUrl }),
  }));

export const emailOnlySchema = z.object({ email: emailSchema }).strict();
export const resendVerificationSchema = z
  .object({ email: emailSchema, callbackUrl: callbackUrlSchema })
  .strict();
export const tokenOnlySchema = z.object({ token: rawAuthTokenSchema }).strict();
export const resetPasswordSchema = z
  .object({ token: rawAuthTokenSchema, password: passwordSchema })
  .strict();
export const credentialsSchema = z
  .object({ email: emailSchema, password: z.string().max(128) })
  .strict();

/** Chuẩn hóa email (bỏ khoảng trắng, chữ thường). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type RegisterInput = z.infer<typeof registerSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** DELETE /api/v1/profile: the account's email, typed again to confirm. */
export const deleteAccountSchema = z
  .object({ confirmEmail: z.string().trim().min(1).max(254) })
  .strict();
