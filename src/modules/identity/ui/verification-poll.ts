"use client";

import { useEffect, useRef } from "react";

import {
  clearVerificationTicket,
  getVerificationTicket,
} from "@/modules/identity/ui/notifications";

/** Ask again this often while the waiting tab is visible. */
export const VERIFICATION_POLL_MS = 10_000;
/** Stop the timer after this long; returning to the tab still checks once. */
export const VERIFICATION_POLL_FOR_MS = 30 * 60 * 1000;
/** Focus and visibility events closer together than this share one request. */
const MIN_GAP_MS = 3_000;

/** Hỏi server tài khoản trong vé đã xác minh chưa: true, false, hoặc null khi vé không còn dùng được. */
async function checkTicket(ticket: string): Promise<boolean | null> {
  try {
    // Gọi API GET /api/v1/auth/verification-status?ticket=: đã xác minh email chưa.
    const response = await fetch(
      `/api/v1/auth/verification-status?ticket=${encodeURIComponent(ticket)}`,
      { cache: "no-store" },
    );
    if (response.status === 400) return null;
    if (!response.ok) return false;
    const body = (await response.json()) as { verified?: unknown };
    return body.verified === true;
  } catch {
    return false;
  }
}

/**
 * Plan 30 §7: tab "Kiểm tra email" tự biết email đã được xác minh ở trình duyệt khác (app Gmail,
 * máy khác). Hỏi ngay khi quay lại tab và mỗi 10 giây khi tab đang hiện, tối đa 30 phút.
 */
export function useVerificationPolling(enabled: boolean, onVerified: () => void): void {
  // The latest callback, so a new function on each render does not restart the polling.
  const callback = useRef(onVerified);
  useEffect(() => {
    callback.current = onVerified;
  });
  useEffect(() => {
    if (!enabled) return;
    const ticket = getVerificationTicket();
    if (!ticket) return;
    const startedAt = Date.now();
    let stopped = false;
    let lastCheck = 0;
    let timer: number | undefined;

    /** Hỏi một lần (bỏ qua nếu vừa hỏi), rồi hẹn lần sau. */
    const check = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastCheck < MIN_GAP_MS) return;
      lastCheck = now;
      const verified = await checkTicket(ticket);
      if (stopped) return;
      if (verified === null) {
        clearVerificationTicket();
        stop();
        return;
      }
      if (verified) {
        clearVerificationTicket();
        stop();
        callback.current();
      }
    };
    /** Hẹn lần hỏi tiếp theo khi còn trong thời gian hỏi định kỳ. */
    const schedule = () => {
      if (stopped || Date.now() - startedAt >= VERIFICATION_POLL_FOR_MS) return;
      timer = window.setTimeout(async () => {
        await check();
        schedule();
      }, VERIFICATION_POLL_MS);
    };
    /** Quay lại tab (ví dụ từ app Gmail): hỏi ngay. */
    const onReturn = () => void check();
    /** Dừng mọi lần hỏi và bỏ lắng nghe. */
    function stop() {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    }

    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    schedule();
    return stop;
  }, [enabled]);
}
