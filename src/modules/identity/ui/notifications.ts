export type AuthNotification = "email-verified" | "password-reset" | "welcome-back";

const STORAGE_KEY = "tripshare-auth-notification";
const PENDING_EMAIL_KEY = "tripshare-pending-auth-email";

/** Lấy sessionStorage nếu dùng được. */
function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Xếp một thông báo để hiện ở trang sau. */
export function queueAuthNotification(notification: AuthNotification): void {
  try {
    storage()?.setItem(STORAGE_KEY, notification);
  } catch {
    // Navigation must still succeed when browser storage is unavailable.
  }
}

/** Lấy và xóa thông báo đang chờ. */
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

/** Nhớ tạm email đang chờ xác minh. */
export function setPendingAuthEmail(email: string): void {
  const normalized = email.trim();
  if (!normalized.includes("@") || normalized.length > 254) return;
  try {
    storage()?.setItem(PENDING_EMAIL_KEY, normalized);
  } catch {
    // Email entry remains available as a manual fallback.
  }
}

/** Đọc email đang chờ xác minh. */
export function getPendingAuthEmail(): string {
  try {
    const value = storage()?.getItem(PENDING_EMAIL_KEY)?.trim() ?? "";
    return value.includes("@") && value.length <= 254 ? value : "";
  } catch {
    return "";
  }
}

/** Xóa email đang chờ xác minh. */
export function clearPendingAuthEmail(): void {
  try {
    storage()?.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // Best-effort cleanup only.
  }
}

const VERIFICATION_TICKET_KEY = "tripshare-verification-ticket";

/** Nhớ vé chờ xác minh do API đăng ký trả về (chỉ trong tab này). */
export function setVerificationTicket(ticket: unknown): void {
  if (typeof ticket !== "string" || ticket.length === 0 || ticket.length > 300) return;
  try {
    storage()?.setItem(VERIFICATION_TICKET_KEY, ticket);
  } catch {
    // Without storage the tab still has the same-browser signal and the manual link.
  }
}

/** Đọc vé chờ xác minh; không có thì trả chuỗi rỗng. */
export function getVerificationTicket(): string {
  try {
    return storage()?.getItem(VERIFICATION_TICKET_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Xóa vé chờ xác minh. */
export function clearVerificationTicket(): void {
  try {
    storage()?.removeItem(VERIFICATION_TICKET_KEY);
  } catch {
    // Best-effort cleanup only.
  }
}
