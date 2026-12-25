import { useSyncExternalStore } from 'react';
import type { Data, Doc, DocMap, Kind, Meta } from './model.ts';
import { KINDS, META_ID } from './model.ts';
import { hydrate, make } from './blank.ts';
import { hosted } from './platform.ts';
import { clearLocal, localLeftovers, openCloud, openLocal, openMemory, type Backend, type StoreError } from './storage.ts';

export interface Status {
  phase: 'booting' | 'ready';
  /** 雲端超過 10 秒沒有回應 */
  slow: boolean;
  backend: Backend['type'] | null;
  /** 在 claude.ai 開啟卻拿不到雲端空間，改存瀏覽器 */
  fellBack: boolean;
  /** 雲端資料尚未完整確認就先進入 */
  partial: boolean;
  pending: number;
  failed: { key: string; code: string }[];
  leftovers: number;
}
interface Ref { kind: Kind; id: string }
type Entry = { kind: Kind; doc: Doc };

const WAIT = 450;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Store {
  private maps = Object.fromEntries(KINDS.map((k) => [k, new Map<string, Doc>()])) as Record<Kind, Map<string, Doc>>;
  private lists = Object.fromEntries(KINDS.map((k) => [k, [] as Doc[]])) as Record<Kind, Doc[]>;
  private subs = new Set<() => void>();
  private backend: Backend | null = null;
  private confirmed = new Set<Kind>();
  private seen = new Set<Kind>();
  private queue = new Map<string, { kind: Kind; id: string; due: number; tries: number }>();
  private flying = new Set<string>();
  private bad = new Map<string, { kind: Kind; id: string; code: string }>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  status: Status = { phase: 'booting', slow: false, backend: null, fellBack: false, partial: false, pending: 0, failed: [], leftovers: 0 };

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private emit() { this.subs.forEach((f) => f()); }
  private setStatus(p: Partial<Status>) { this.status = { ...this.status, ...p }; this.emit(); }
  private relist(kind: Kind) { this.lists[kind] = [...this.maps[kind].values()]; }

  // ── 啟動 ──
  async boot() {
    const slow = setTimeout(() => { if (this.status.phase === 'booting') this.setStatus({ slow: true }); }, 10_000);
    let b: Backend | null = null, fellBack = false;
    if (hosted()) { b = await openCloud().catch(() => null); fellBack = !b; }
    if (!b) { try { b = await openLocal(); void navigator.storage?.persist?.().catch(() => false); } catch { b = openMemory(); } }
    this.backend = b;
    this.setStatus({ backend: b.type, fellBack });
    for (const kind of KINDS) {
      b.watch(kind, (docs, ok) => {
        this.receive(kind, docs);
        this.seen.add(kind);
        if (ok) this.confirmed.add(kind);
        if (this.confirmed.size === KINDS.length && (this.status.phase === 'booting' || this.status.partial)) {
          clearTimeout(slow);
          this.setStatus({ phase: 'ready', slow: false, partial: false });
        }
      }, (e) => { this.bad.set(`watch/${kind}`, { kind, id: '', code: e.code }); this.count(); });
    }
    if (b.type === 'cloud') void localLeftovers().then((l) => { if (l.length) this.setStatus({ leftovers: l.length }); });
    const flush = () => { if (document.visibilityState === 'hidden') this.flush(); };
    document.addEventListener('visibilitychange', flush);
    addEventListener('pagehide', () => this.flush());
  }
  enterPartial() { this.setStatus({ phase: 'ready', slow: false, partial: true }); }
  hasSomething() { return this.seen.size > 0; }

  private receive(kind: Kind, docs: unknown[]) {
    const old = this.maps[kind];
    const next = new Map<string, Doc>();
    for (const raw of docs) {
      const d = hydrate(kind, raw);
      if (!d) continue;
      const cur = old.get(d.id);
      next.set(d.id, cur && cur.updatedAt === d.updatedAt ? cur : d);
    }
    // 還沒寫完的本地修改優先，不讓舊快照蓋掉正在輸入的內容
    for (const key of [...this.queue.keys(), ...this.flying, ...this.bad.keys()]) {
      const [k, id] = key.split('/') as [Kind, string];
      if (k !== kind) continue;
      const mine = old.get(id);
      if (mine) next.set(id, mine); else next.delete(id);
    }
    this.maps[kind] = next;
    this.relist(kind);
    this.emit();
  }

  // ── 讀取 ──
  all<K extends Kind>(kind: K): DocMap[K][] { return this.lists[kind] as unknown as DocMap[K][]; }
  get<K extends Kind>(kind: K, id: string): DocMap[K] | undefined { return this.maps[kind].get(id) as DocMap[K] | undefined; }
  private emptyMeta = make('meta');
  private snap: Data | null = null;
  /** 給計算函式用的快照；資料沒變時回傳同一個物件。 */
  data(): Data {
    const m = this.meta();
    if (this.snap && this.snap.meta === m && KINDS.every((k) => k === 'meta' || this.snap![k] === (this.lists[k] as unknown))) return this.snap;
    this.snap = { ...(this.lists as unknown as Data), meta: m };
    return this.snap;
  }
  meta(): Meta { return this.get('meta', META_ID) ?? this.emptyMeta; }

  // ── 寫入 ──
  put<K extends Kind>(kind: K, doc: DocMap[K]) {
    this.maps[kind].set(doc.id, { ...doc, updatedAt: Date.now() });
    this.relist(kind);
    this.enqueue(kind, doc.id);
    this.emit();
  }
  patch<K extends Kind>(kind: K, id: string, p: Partial<DocMap[K]>) {
    const cur = this.get(kind, id);
    if (cur) this.put(kind, { ...cur, ...p });
  }
  setMeta(p: Partial<Meta>) { this.put('meta', { ...this.meta(), ...p }); }
  add<K extends Kind>(kind: K, p: Partial<DocMap[K]>): DocMap[K] { const d = make(kind, p); this.put(kind, d); return d; }

  private enqueue(kind: Kind, id: string, wait = this.backend?.type === 'local' ? 60 : WAIT) {
    const key = `${kind}/${id}`;
    this.bad.delete(key);
    this.queue.set(key, { kind, id, due: Date.now() + wait, tries: 0 });
    this.count(); this.pump();
  }
  private count() {
    this.setStatus({ pending: new Set([...this.queue.keys(), ...this.flying]).size, failed: [...this.bad].map(([key, v]) => ({ key, code: v.code })) });
  }
  private pump() {
    clearTimeout(this.timer);
    if (!this.backend) return;
    const now = Date.now();
    let next = Infinity;
    for (const [key, op] of this.queue) {
      if (this.flying.size >= 5) break;
      if (this.flying.has(key)) continue;
      if (op.due > now) { next = Math.min(next, op.due); continue; }
      this.queue.delete(key); this.flying.add(key);
      const doc = this.maps[op.kind].get(op.id);
      const backend = this.backend;
      const p = (async () => { await (doc ? backend.put(op.kind, doc) : backend.del(op.kind, op.id)); })();
      p.then(() => {}, (e: StoreError) => {
        const soft = !e || !['invalid_argument', 'quota_exceeded', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'transform_error', 'local_failed'].includes(e.code);
        if (this.queue.has(key)) return;
        if (soft && op.tries < 6) this.queue.set(key, { ...op, tries: op.tries + 1, due: Date.now() + 600 * 2 ** op.tries + Math.random() * 400 });
        else this.bad.set(key, { kind: op.kind, id: op.id, code: e?.code ?? 'unavailable' });
      }).finally(() => { this.flying.delete(key); this.count(); this.pump(); });
    }
    if (next < Infinity) this.timer = setTimeout(() => this.pump(), Math.max(10, next - now));
  }
  /** 立刻送出所有等待中的寫入，例如分頁即將關閉。 */
  flush() { for (const op of this.queue.values()) op.due = 0; this.pump(); }
  retryFailed() { for (const [key, v] of [...this.bad]) { this.bad.delete(key); if (v.id) this.enqueue(v.kind, v.id, 0); } this.count(); }
  async settle() { this.flush(); while (this.queue.size || this.flying.size) { this.flush(); await sleep(60); } }

  /** 大量寫入：一次放進記憶體，再等全部存完。 */
  async bulk(entries: Entry[], onProgress?: (left: number) => void) {
    const kinds = new Set<Kind>();
    for (const { kind, doc } of entries) { this.maps[kind].set(doc.id, doc); kinds.add(kind); const key = `${kind}/${doc.id}`; this.bad.delete(key); this.queue.set(key, { kind, id: doc.id, due: 0, tries: 0 }); }
    kinds.forEach((k) => this.relist(k));
    this.count(); this.pump();
    while (this.queue.size || this.flying.size) { onProgress?.(this.queue.size + this.flying.size); await sleep(80); }
    onProgress?.(0);
    if (this.bad.size) throw new Error('有資料沒有存成功，請看畫面上方的提示。');
  }

  // ── 刪除（可復原）──
  /** 刪除專案會一起刪除任務；刪除目標會一起刪除下層目標。工時與收支是事實紀錄，永遠保留。 */
  related(kind: Kind, id: string): Ref[] {
    const refs: Ref[] = [{ kind, id }];
    if (kind === 'projects') for (const t of this.all('tasks')) if (t.projectId === id) refs.push({ kind: 'tasks', id: t.id });
    if (kind === 'goals' || kind === 'areas') {
      const gone = new Set(kind === 'goals' ? [id] : this.all('goals').filter((g) => g.areaId === id).map((g) => g.id));
      for (let n = -1; n !== gone.size;) { n = gone.size; for (const g of this.all('goals')) if (gone.has(g.parentId)) gone.add(g.id); }
      for (const g of gone) if (g !== id) refs.push({ kind: 'goals', id: g });
    }
    return refs;
  }
  remove(refs: Ref[]): () => void {
    const back: Entry[] = [];
    for (const { kind, id } of refs) {
      const d = this.maps[kind].get(id);
      if (d) back.push({ kind, doc: d });
      this.maps[kind].delete(id);
      this.queue.set(`${kind}/${id}`, { kind, id, due: 0, tries: 0 });
    }
    new Set(refs.map((r) => r.kind)).forEach((k) => this.relist(k));
    this.count(); this.pump();
    return () => { void this.bulk(back.map((e) => ({ ...e, doc: { ...e.doc, updatedAt: Date.now() } }))).catch(() => {}); };
  }

  // ── 備份 ──
  async everything(): Promise<Record<Kind, Doc[]>> {
    await this.settle();
    return Object.fromEntries(KINDS.map((k) => [k, [...this.lists[k]]])) as Record<Kind, Doc[]>;
  }
  /** merge：同一筆以較新的為準。replace：完整回到備份當時。 */
  async restore(data: Record<Kind, Doc[]>, mode: 'merge' | 'replace', onProgress?: (n: number) => void) {
    await this.settle();
    const entries: Entry[] = [];
    for (const kind of KINDS) for (const doc of data[kind]) {
      const cur = this.maps[kind].get(doc.id);
      if (mode === 'merge' && cur && cur.updatedAt >= doc.updatedAt) continue;
      entries.push({ kind, doc });
    }
    await this.bulk(entries, onProgress);
    if (mode === 'replace') {
      const ids = new Set(KINDS.flatMap((k) => data[k].map((d) => `${k}/${d.id}`)));
      this.remove(KINDS.flatMap((k) => this.lists[k].filter((d) => !ids.has(`${k}/${d.id}`)).map((d) => ({ kind: k, id: d.id }))));
      await this.settle();
    }
    return entries.length;
  }
  async clearAll() {
    this.remove(KINDS.flatMap((k) => this.lists[k].map((d) => ({ kind: k, id: d.id }))));
    await this.settle();
  }
  async mergeLeftovers() {
    const rows = await localLeftovers();
    const data = Object.fromEntries(KINDS.map((k) => [k, [] as Doc[]])) as Record<Kind, Doc[]>;
    for (const { kind, doc } of rows) { const d = hydrate(kind, doc); if (d) data[kind].push(d); }
    await this.restore(data, 'merge');
    await clearLocal();
    this.setStatus({ leftovers: 0 });
  }
}
export const store = new Store();

export const useStatus = () => useSyncExternalStore(store.subscribe, () => store.status);
export const useAll = <K extends Kind>(kind: K) => useSyncExternalStore(store.subscribe, () => store.all(kind));
export const useDoc = <K extends Kind>(kind: K, id: string) => useSyncExternalStore(store.subscribe, () => store.get(kind, id));
export const useMeta = () => useSyncExternalStore(store.subscribe, () => store.meta());
export const useData = () => useSyncExternalStore(store.subscribe, () => store.data());
