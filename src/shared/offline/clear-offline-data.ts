import { deleteOfflineDatabase, offlineStoreSupported } from "@/shared/offline/offline-store";
import { removeOfflineShell } from "@/shared/offline/offline-worker";

/**
 * Plan 40 K4 (K-D8): everything saved for offline reading goes when the person signs out or
 * deletes their account, so a shared computer keeps nothing. Never throws: signing out must not
 * fail because a browser refuses to clean up.
 */
/** Xóa mọi dữ liệu đã lưu để xem offline trên thiết bị này. */
export async function clearOfflineData(): Promise<void> {
  const steps: Array<Promise<unknown>> = [removeOfflineShell()];
  if (offlineStoreSupported()) steps.push(deleteOfflineDatabase());
  await Promise.allSettled(steps);
}
