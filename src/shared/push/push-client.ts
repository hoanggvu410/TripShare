// Plan 41 L16: web push in the browser. The same /sw.js that keeps the offline page receives the
// pushes. Browser only; every function is safe to call where push does not exist.
import { SERVICE_WORKER_URL, serviceWorkerSupported } from "@/shared/offline/offline-worker";

const SUBSCRIPTIONS_URL = "/api/v1/push/subscriptions";

export type PushState = "unsupported" | "denied" | "off" | "on";

/** Kiểm tra trình duyệt hỗ trợ web push (iPhone chỉ khi đã thêm vào màn hình chính). */
export function pushSupported(): boolean {
  return (
    serviceWorkerSupported() &&
    typeof window !== "undefined" &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** Đổi khóa công khai VAPID dạng base64url thành mảng byte. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + "=".repeat((4 - (value.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Đăng ký service worker (một lần) và lấy registration đang hoạt động. */
async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/" });
  return navigator.serviceWorker.ready;
}

/** Trạng thái push của thiết bị này. */
export async function devicePushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const existing = await navigator.serviceWorker.getRegistration("/");
  const subscription = existing ? await existing.pushManager.getSubscription() : null;
  return subscription && Notification.permission === "granted" ? "on" : "off";
}

/** Xin quyền, đăng ký push với trình duyệt và gửi đăng ký lên server. */
export async function turnPushOn(publicKey: string, locale: "en" | "vi"): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "denied";
  if (permission !== "granted") return "off";
  const worker = await registration();
  const subscription =
    (await worker.pushManager.getSubscription()) ??
    (await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(publicKey),
    }));
  // Gọi API POST /api/v1/push/subscriptions: lưu đăng ký push của thiết bị.
  const response = await fetch(SUBSCRIPTIONS_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...subscription.toJSON(), locale }),
  });
  if (!response.ok) {
    await subscription.unsubscribe().catch(() => false);
    throw new Error(String(response.status));
  }
  return "on";
}

/** Tắt push trên thiết bị này: báo server xóa đăng ký rồi hủy với trình duyệt. Không ném lỗi. */
export async function turnPushOff(): Promise<void> {
  if (!pushSupported()) return;
  const existing = await navigator.serviceWorker.getRegistration("/");
  const subscription = existing ? await existing.pushManager.getSubscription() : null;
  if (!subscription) return;
  try {
    // Gọi API DELETE /api/v1/push/subscriptions: xóa đăng ký push của thiết bị.
    await fetch(SUBSCRIPTIONS_URL, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
      keepalive: true,
    });
  } finally {
    await subscription.unsubscribe().catch(() => false);
  }
}
