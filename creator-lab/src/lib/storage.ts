import type { Doc, Kind } from './model.ts';
import { KINDS } from './model.ts';
import { use } from './platform.ts';

export interface StoreError { code: string; message: string }
export interface Backend {
  type: 'cloud' | 'local' | 'memory';
  /** 持續監看一種資料。confirmed 為 false 表示還不是伺服器確認過的完整結果。 */
  watch(kind: Kind, next: (docs: unknown[], confirmed: boolean) => void, fail: (e: StoreError) => void): () => void;
  put(kind: Kind, doc: Doc): Promise<void>;
  del(kind: Kind, id: string): Promise<void>;
  chunks(epId?: string): Promise<unknown[]>;
}

// ── claude.ai 雲端：每位使用者寫在自己的私人路徑，彼此看不到 ──────
interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined }
interface QSnap { docs: Snap[]; metadata: { fromCache: boolean } }
interface Query { where(f: string, op: string, v: unknown): Query; get(): Promise<QSnap>; onSnapshot(n: (s: QSnap) => void, e: (e: StoreError) => void): () => void }
interface Coll extends Query { doc(id: string): { set(d: object): Promise<void>; delete(): Promise<void> } }
interface Db { collection(p: string): Coll }
interface User { id(): Promise<string | null> }

export async function openCloud(): Promise<Backend | null> {
  const [db, user] = await Promise.all([use<Db>('db'), use<User>('user')]);
  const uid = db && user ? await user.id() : null;
  if (!db || !uid) return null;
  const col = (k: Kind) => db.collection(`data/users/${uid}/ws/${k}`);
  const rows = (s: QSnap) => s.docs.map((d) => ({ ...d.data(), id: d.id }));
  return {
    type: 'cloud',
    watch: (k, next, fail) => col(k).onSnapshot((s) => next(rows(s), !s.metadata.fromCache), fail),
    put: (k, doc) => col(k).doc(doc.id).set(doc),
    del: (k, id) => col(k).doc(id).delete(),
    chunks: async (epId) => rows(await (epId ? col('tchunks').where('epId', '==', epId) : col('tchunks')).get()),
  };
}

// ── 瀏覽器 IndexedDB ───────────────────────────────────
const DB_NAME = 'sound-journey-creator-lab';
const req = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function openIdb(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { for (const k of KINDS) if (!r.result.objectStoreNames.contains(k)) r.result.createObjectStore(k, { keyPath: 'id' }); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  });
}
function idbError(e: unknown): StoreError {
  const name = (e as DOMException)?.name ?? '';
  return { code: name === 'QuotaExceededError' ? 'quota_exceeded' : 'local_failed', message: String((e as Error)?.message ?? e) };
}
export async function openLocal(): Promise<Backend> {
  const db = await openIdb();
  const chan = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DB_NAME);
  const watchers = new Map<Kind, () => void>();
  if (chan) chan.onmessage = (e) => watchers.get(e.data as Kind)?.();
  const write = async (k: Kind, f: (s: IDBObjectStore) => void) => {
    try {
      await new Promise<void>((ok, no) => {
        const tx = db.transaction(k, 'readwrite');
        tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error);
        f(tx.objectStore(k));
      });
    } catch (e) { throw idbError(e); }
    chan?.postMessage(k);
  };
  const all = (k: Kind) => req(db.transaction(k).objectStore(k).getAll()) as Promise<Doc[]>;
  return {
    type: 'local',
    watch(k, next, fail) {
      const pull = () => { all(k).then((d) => next(d, true), (e) => fail(idbError(e))); };
      watchers.set(k, pull); pull();
      return () => { watchers.delete(k); };
    },
    put: (k, doc) => write(k, (s) => { s.put(doc); }),
    del: (k, id) => write(k, (s) => { s.delete(id); }),
    chunks: async (epId) => (await all('tchunks')).filter((c) => !epId || (c as unknown as { epId: string }).epId === epId),
  };
}
/** 雲端模式啟動時，檢查這個瀏覽器有沒有先前離線留下的資料。 */
export async function localLeftovers(): Promise<{ kind: Kind; doc: Doc }[]> {
  try {
    const db = await openIdb();
    const out: { kind: Kind; doc: Doc }[] = [];
    for (const kind of KINDS) for (const doc of (await req(db.transaction(kind).objectStore(kind).getAll())) as Doc[]) if (kind !== 'meta') out.push({ kind, doc });
    db.close();
    return out;
  } catch { return []; }
}
export async function clearLocal(): Promise<void> {
  const db = await openIdb();
  const tx = db.transaction(KINDS, 'readwrite');
  for (const k of KINDS) tx.objectStore(k).clear();
  await new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); });
  db.close();
}

export function openMemory(): Backend {
  const chunks = new Map<string, Doc>();
  return {
    type: 'memory',
    watch: (_k, next) => { queueMicrotask(() => next([], true)); return () => {}; },
    put: async (k, d) => { if (k === 'tchunks') chunks.set(d.id, d); },
    del: async (k, id) => { if (k === 'tchunks') chunks.delete(id); },
    chunks: async (epId) => [...chunks.values()].filter((c) => !epId || (c as unknown as { epId: string }).epId === epId),
  };
}
