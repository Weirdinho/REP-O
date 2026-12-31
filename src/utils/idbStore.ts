/** A key-value store in IndexedDB for data that is too large for localStorage. */
import type { SnapshotStore } from './offlineSnapshot.ts';

const open = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const r = indexedDB.open('repwise', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.onblocked = () => reject(new Error('blocked'));
});
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('kv', mode), req = f(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export const idbStore: SnapshotStore = {
  get: async (k) => ((await run('readonly', (s) => s.get(k))) as string | undefined) ?? null,
  set: async (k, v) => void (await run('readwrite', (s) => s.put(v, k))),
  remove: async (k) => void (await run('readwrite', (s) => s.delete(k))),
};
