import { deleteOfflineDatabase, offlineStoreSupported } from "@/shared/offline/offline-store";
import { removeOfflineShell } from "@/shared/offline/offline-worker";
import { turnPushOff } from "@/shared/push/push-client";

/**
 * Plan 40 K4 (K-D8): everything saved for offline reading goes when the person signs out or
 * deletes their account, so a shared computer keeps nothing. Never throws: signing out must not
 * fail because a browser refuses to clean up.
 */
/** Xóa mọi dữ liệu đã lưu để xem offline trên thiết bị này. */
export async function clearOfflineData(): Promise<void> {
  // Plan 41 L16: stop pushes to this device first; unregistering the worker below ends the browser
  // side too, but the server must forget the endpoint so the next person here gets nothing.
  await turnPushOff().catch(() => undefined);
  const steps: Array<Promise<unknown>> = [removeOfflineShell()];
  if (offlineStoreSupported()) steps.push(deleteOfflineDatabase());
  await Promise.allSettled(steps);
}
