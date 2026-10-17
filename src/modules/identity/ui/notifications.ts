export type AuthNotification = "email-verified" | "password-reset" | "welcome-back";

const STORAGE_KEY = "tripshare-auth-notification";
const PENDING_EMAIL_KEY = "tripshare-pending-auth-email";

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function queueAuthNotification(notification: AuthNotification): void {
  try {
    storage()?.setItem(STORAGE_KEY, notification);
  } catch {
    // Navigation must still succeed when browser storage is unavailable.
  }
}

export function consumeAuthNotification(): AuthNotification | null {
  let value: string | null = null;
  try {
    const sessionStorage = storage();
    value = sessionStorage?.getItem(STORAGE_KEY) ?? null;
    sessionStorage?.removeItem(STORAGE_KEY);
  } catch {
    return null;
  }
  return value === "email-verified" || value === "password-reset" || value === "welcome-back"
    ? value
    : null;
}

export function setPendingAuthEmail(email: string): void {
  const normalized = email.trim();
  if (!normalized.includes("@") || normalized.length > 254) return;
  try {
    storage()?.setItem(PENDING_EMAIL_KEY, normalized);
  } catch {
    // Email entry remains available as a manual fallback.
  }
}

export function getPendingAuthEmail(): string {
  try {
    const value = storage()?.getItem(PENDING_EMAIL_KEY)?.trim() ?? "";
    return value.includes("@") && value.length <= 254 ? value : "";
  } catch {
    return "";
  }
}

export function clearPendingAuthEmail(): void {
  try {
    storage()?.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // Best-effort cleanup only.
  }
}
