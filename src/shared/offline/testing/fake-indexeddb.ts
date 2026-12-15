// A minimal in-memory IndexedDB for unit tests (the repo has no `fake-indexeddb` dependency). It
// supports exactly what offline-store.ts uses: open/upgrade, one object store with a keyPath,
// put/get/getAll/delete, close and deleteDatabase. Requests settle on a later tick like real ones.

type Handler = (() => void) | null;

class FakeRequest<T> {
  result!: T;
  error: Error | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
  onblocked: Handler = null;
}

/** Chạy một hàm ở tick sau, giống IndexedDB thật. */
function later(run: () => void) {
  setTimeout(run, 0);
}

/** Tạo một request đã có kết quả, báo thành công ở tick sau. */
function settled<T>(compute: () => T): FakeRequest<T> {
  const request = new FakeRequest<T>();
  later(() => {
    try {
      request.result = compute();
      request.onsuccess?.();
    } catch (error) {
      request.error = error as Error;
      request.onerror?.();
    }
  });
  return request;
}

class FakeStore {
  readonly rows = new Map<unknown, unknown>();
  constructor(readonly keyPath: string) {}

  put(value: Record<string, unknown>) {
    return settled(() => {
      const key = value[this.keyPath];
      this.rows.set(key, structuredClone(value));
      return key;
    });
  }
  get(key: unknown) {
    return settled(() => {
      const row = this.rows.get(key);
      return row === undefined ? undefined : structuredClone(row);
    });
  }
  getAll() {
    return settled(() => [...this.rows.values()].map((row) => structuredClone(row)));
  }
  delete(key: unknown) {
    return settled(() => {
      this.rows.delete(key);
      return undefined;
    });
  }
}

class FakeDatabase {
  closed = false;
  constructor(private readonly stores: Map<string, FakeStore>) {}

  createObjectStore(name: string, options: { keyPath: string }) {
    const store = new FakeStore(options.keyPath);
    this.stores.set(name, store);
    return store;
  }
  transaction(name: string) {
    const store = this.stores.get(name);
    if (!store) throw new Error(`No object store ${name}`);
    return { objectStore: () => store };
  }
  close() {
    this.closed = true;
  }
}

export interface FakeIndexedDb {
  open(name: string, version?: number): IDBOpenDBRequest;
  deleteDatabase(name: string): IDBOpenDBRequest;
  /** Names of the databases that currently exist. */
  names(): string[];
  /** Connections opened and not yet closed. */
  openConnections(): number;
}

/** Tạo một IndexedDB giả trong bộ nhớ. */
export function createFakeIndexedDb(): FakeIndexedDb {
  const databases = new Map<string, Map<string, FakeStore>>();
  const connections: FakeDatabase[] = [];
  return {
    open(name) {
      const request = new FakeRequest<FakeDatabase>();
      later(() => {
        let stores = databases.get(name);
        const isNew = !stores;
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
        }
        const database = new FakeDatabase(stores);
        connections.push(database);
        request.result = database;
        if (isNew) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request as unknown as IDBOpenDBRequest;
    },
    deleteDatabase(name) {
      const request = new FakeRequest<undefined>();
      later(() => {
        databases.delete(name);
        request.onsuccess?.();
      });
      return request as unknown as IDBOpenDBRequest;
    },
    names: () => [...databases.keys()],
    openConnections: () => connections.filter((connection) => !connection.closed).length,
  };
}
