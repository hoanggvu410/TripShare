// Plan 40 K4: the browser-side store for trips saved for offline reading. A thin layer over
// IndexedDB (no library): one object store of `{ key, savedAt, value }`, opened per operation so a
// delete never waits on a connection that is still open. Browser only.

export const OFFLINE_DB_NAME = "tripshare-offline";
const STORE = "records";
const DB_VERSION = 1;

export interface OfflineRecord<T> {
  key: string;
  /** ISO timestamp of the moment the copy was taken. */
  savedAt: string;
  value: T;
}

/** Kiểm tra trình duyệt có IndexedDB. */
export function offlineStoreSupported(): boolean {
  return typeof indexedDB !== "undefined";
}

/** Đổi một request của IndexedDB thành Promise. */
function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

/** Mở kho dữ liệu offline, tạo mới nếu chưa có. */
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open IndexedDB."));
    request.onblocked = () => reject(new Error("IndexedDB is blocked by another tab."));
  });
}

/** Chạy một thao tác trên kho rồi đóng kết nối, kể cả khi lỗi. */
async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE, mode);
    const result = await promisify(run(transaction.objectStore(STORE)));
    return result;
  } finally {
    database.close();
  }
}

/** Lưu (hoặc ghi đè) một bản sao theo khóa. */
export async function putOfflineRecord<T>(
  key: string,
  value: T,
  savedAt: string = new Date().toISOString(),
): Promise<OfflineRecord<T>> {
  const record: OfflineRecord<T> = { key, savedAt, value };
  await withStore("readwrite", (store) => store.put(record));
  return record;
}

/** Đọc một bản sao theo khóa; không có thì trả null. */
export async function getOfflineRecord<T>(key: string): Promise<OfflineRecord<T> | null> {
  const record = await withStore<OfflineRecord<T> | undefined>("readonly", (store) =>
    store.get(key),
  );
  return record ?? null;
}

/** Liệt kê mọi bản sao, mới lưu nhất trước. */
export async function listOfflineRecords<T>(): Promise<OfflineRecord<T>[]> {
  const records = await withStore<OfflineRecord<T>[]>("readonly", (store) => store.getAll());
  return records.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Xóa một bản sao theo khóa. */
export async function deleteOfflineRecord(key: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(key));
}

/** Xóa toàn bộ cơ sở dữ liệu offline. */
export function deleteOfflineDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(OFFLINE_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("Could not delete IndexedDB."));
    // Another tab still holds a connection: the delete completes when it closes.
    request.onblocked = () => resolve();
  });
}
