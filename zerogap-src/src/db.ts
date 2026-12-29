// Small IndexedDB wrapper. No library: one database, one object store per record type, keyPath "id".
import { STORES, type StoreName } from './types';

const DB_NAME = 'zerogap';
const DB_VERSION = 1;
let dbp: Promise<IDBDatabase> | null = null;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error('Transaction aborted'));
  });
}

export function openDB(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s)) {
          const os = db.createObjectStore(s, { keyPath: 'id' });
          if (!['projects', 'drafts', 'stakeholders'].includes(s)) os.createIndex('taskId', 'taskId');
        }
      }
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => db.close();
      res(db);
    };
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

/** For tests: drop the cached connection so the next call opens the database again (like reopening the app). */
export async function closeDB(): Promise<void> {
  if (dbp) (await dbp).close();
  dbp = null;
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDB();
  return req(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
}

export async function get<T>(store: StoreName, id: string): Promise<T | undefined> {
  const db = await openDB();
  return req(db.transaction(store).objectStore(store).get(id)) as Promise<T | undefined>;
}

export async function byTask<T>(store: StoreName, taskId: string): Promise<T[]> {
  const db = await openDB();
  return req(db.transaction(store).objectStore(store).index('taskId').getAll(taskId)) as Promise<T[]>;
}

/** Writes many records across stores in one transaction, so a save either lands whole or not at all. */
export async function write(ops: { store: StoreName; put?: object; del?: string }[]): Promise<void> {
  if (!ops.length) return;
  const db = await openDB();
  const names = [...new Set(ops.map((o) => o.store))];
  const tx = db.transaction(names, 'readwrite');
  for (const o of ops) {
    const os = tx.objectStore(o.store);
    if (o.put) os.put(o.put);
    if (o.del) os.delete(o.del);
  }
  await done(tx);
}

export async function clearAll(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([...STORES], 'readwrite');
  for (const s of STORES) tx.objectStore(s).clear();
  await done(tx);
}
