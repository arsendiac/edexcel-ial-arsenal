/* The photos students attach in Kernel, at the size they were sent. A chat in localStorage has room for a small
   thumbnail only, but Kernel has to see the real photo again to answer "what about line 3?", and "Try again" has to
   send it again, also after a page change. So they are kept in IndexedDB on this device, by message id. Where that is
   missing (some private windows) they last until the page is left. */
const NAME = 'arsenal-kernel', STORE = 'photos';
const DAY = 864e5;
interface Saved { blob: Blob; at: number }
const here = new Map<string, Blob>();
let dbp: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  return (dbp ??= new Promise((res) => {
    try {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = r.onblocked = () => res(null);
    } catch { res(null); }
  }));
}

async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((res) => {
    try {
      const tx = d.transaction(STORE, mode);
      const r = f(tx.objectStore(STORE));
      tx.oncomplete = () => res(r.result);
      tx.onerror = tx.onabort = () => res(undefined);
    } catch { res(undefined); }
  });
}

export async function keepPhoto(id: string, blob: Blob) {
  here.set(id, blob);
  await run('readwrite', (s) => s.put({ blob, at: Date.now() } satisfies Saved, id));
}

export async function getPhoto(id: string): Promise<Blob | null> {
  return here.get(id) ?? (await run<Saved | undefined>('readonly', (s) => s.get(id)))?.blob ?? null;
}

/** "Delete all chats" means the photos too, at once. */
export async function clearPhotos() { here.clear(); await run('readwrite', (s) => s.clear()); }

/** Drops the photos of messages that are gone. Ones from the last day stay: their chat may still be undeleted, or be
    in another tab that hasn't saved yet. */
export async function prunePhotos(used: Set<string>) {
  const keys = (await run('readonly', (s) => s.getAllKeys())) ?? [];
  for (const k of keys) {
    if (used.has(String(k))) continue;
    const p = await run<Saved | undefined>('readonly', (s) => s.get(k));
    if (p && Date.now() - p.at > DAY) await run('readwrite', (s) => s.delete(k));
  }
}
