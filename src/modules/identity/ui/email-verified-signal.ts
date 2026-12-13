"use client";

const CHANNEL_NAME = "tripshare-auth";
const STORAGE_KEY = "tripshare-email-verified-at";
const MESSAGE_TYPE = "email-verified";

/** Báo cho các tab khác cùng trình duyệt biết email vừa được xác minh. */
export function announceEmailVerified(): void {
  if (typeof window === "undefined") return;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage({ type: MESSAGE_TYPE });
      channel.close();
    }
  } catch {
    // Trình duyệt chặn BroadcastChannel: vẫn còn sự kiện storage bên dưới.
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    // localStorage bị tắt: tab chờ vẫn còn nút "đã xác minh ở máy khác".
  }
}

/** Lắng nghe tín hiệu email đã xác minh từ tab khác; trả về hàm hủy lắng nghe. */
export function onEmailVerified(callback: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  let channel: BroadcastChannel | undefined;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        const data = event.data as { type?: unknown } | null;
        if (data?.type === MESSAGE_TYPE) callback();
      };
    }
  } catch {
    channel = undefined;
  }
  /** Nhận sự kiện storage do tab xác minh ghi. */
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && event.newValue) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    channel?.close();
    window.removeEventListener("storage", onStorage);
  };
}
