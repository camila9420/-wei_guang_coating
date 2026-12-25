import { useSyncExternalStore } from 'react';
import type { Doc, DocMap, Kind, Mark, Meta, Seg, TChunk, Transcript } from './model.ts';
import { KINDS, LIVE_KINDS, META_ID } from './model.ts';
import { hydrate, make } from './blank.ts';
import { hosted } from './platform.ts';
import { clearLocal, localLeftovers, openCloud, openLocal, openMemory, type Backend, type StoreError } from './storage.ts';
import { buildIndex, chunkSegs, durationOf, locate, type Parsed } from './transcript.ts';
import { countChars, newId } from './util.ts';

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
export interface SegState { state: 'loading' | 'ready' | 'broken'; segs: Seg[] }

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
  private segCache = new Map<string, SegState>();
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
    for (const kind of LIVE_KINDS) {
      b.watch(kind, (docs, ok) => {
        this.receive(kind, docs);
        this.seen.add(kind);
        if (ok) this.confirmed.add(kind);
        if (this.confirmed.size === LIVE_KINDS.length && (this.status.phase === 'booting' || this.status.partial)) {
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

  private enqueue(kind: Kind, id: string, wait = WAIT) {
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
      p.then(() => {
        // 逐字稿內文存完就離開記憶體清單，下次以儲存端為準
        if (op.kind === 'tchunks' && backend.type !== 'memory' && !this.queue.has(key)) this.maps.tchunks.delete(op.id);
      }, (e: StoreError) => {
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
    if (kinds.has('tchunks')) this.segCache.clear();
    this.count(); this.pump();
    while (this.queue.size || this.flying.size) { onProgress?.(this.queue.size + this.flying.size); await sleep(80); }
    onProgress?.(0);
    if (this.bad.size) throw new Error('有資料沒有存成功，請看畫面上方的提示。');
  }

  // ── 刪除（可復原）──
  async related(kind: Kind, id: string): Promise<Ref[]> {
    const refs: Ref[] = [{ kind, id }];
    const eps = kind === 'shows' ? this.all('episodes').filter((e) => e.showId === id).map((e) => e.id) : kind === 'episodes' ? [id] : [];
    if (kind === 'shows') refs.push(...eps.map((e) => ({ kind: 'episodes' as Kind, id: e })));
    const set = new Set(eps);
    for (const k of ['marks', 'pieces', 'analyses'] as const) for (const d of this.all(k)) if (set.has(d.epId) || (kind === 'shows' && 'showId' in d && d.showId === id)) refs.push({ kind: k, id: d.id });
    for (const t of this.all('transcripts')) if (set.has(t.id) || (kind === 'transcripts' && t.id === id)) {
      if (kind !== 'transcripts') refs.push({ kind: 'transcripts', id: t.id });
      for (const c of await this.rawChunks(t.id)) refs.push({ kind: 'tchunks', id: c.id });
    }
    if (kind === 'projects') for (const k of ['timelogs', 'money'] as const) for (const d of this.all(k)) if (d.projectId === id) refs.push({ kind: k, id: d.id });
    return refs;
  }
  private async rawChunks(epId?: string): Promise<TChunk[]> {
    const mem = ([...this.maps.tchunks.values()] as TChunk[]).filter((c) => !epId || c.epId === epId);
    const read = (await this.backend!.chunks(epId)).map((c) => hydrate('tchunks', c)).filter((c) => !!c);
    const byId = new Map(read.map((c) => [c.id, c]));
    for (const c of mem) byId.set(c.id, c);
    return [...byId.values()];
  }
  async remove(refs: Ref[]): Promise<() => void> {
    const back: Entry[] = [];
    const chunkIds = new Set(refs.filter((r) => r.kind === 'tchunks').map((r) => r.id));
    if (chunkIds.size) for (const c of await this.rawChunks()) if (chunkIds.has(c.id)) back.push({ kind: 'tchunks', doc: c });
    for (const { kind, id } of refs) {
      const d = this.maps[kind].get(id);
      if (d && kind !== 'tchunks') back.push({ kind, doc: d });
      this.maps[kind].delete(id);
      this.queue.set(`${kind}/${id}`, { kind, id, due: 0, tries: 0 });
    }
    new Set(refs.map((r) => r.kind)).forEach((k) => this.relist(k));
    if (chunkIds.size) this.segCache.clear();
    this.count(); this.pump();
    return () => { void this.bulk(back.map((e) => ({ ...e, doc: { ...e.doc, updatedAt: Date.now() } }))).catch(() => {}); };
  }

  // ── 逐字稿 ──
  segs(epId: string): SegState {
    const t = this.get('transcripts', epId);
    if (!t) return EMPTY;
    const hit = this.segCache.get(`${epId}:${t.rev}`);
    if (hit) return hit;
    const key = `${epId}:${t.rev}`;
    this.segCache.set(key, LOADING);
    void this.loadSegs(epId, t).then((s) => { this.segCache.set(key, s); this.emit(); }, () => { this.segCache.set(key, BROKEN); this.emit(); });
    return LOADING;
  }
  private async loadSegs(epId: string, t: Transcript): Promise<SegState> {
    for (let n = 0; n < 4; n++) {
      const c = (await this.rawChunks(epId)).filter((x) => x.rev === t.rev).sort((a, b) => a.n - b.n);
      if (c.length >= t.chunks) return { state: 'ready', segs: c.flatMap((x) => x.segs) };
      await sleep(700 * (n + 1)); // 其他裝置可能還在寫入
    }
    return BROKEN;
  }
  reloadSegs(epId: string) { const t = this.get('transcripts', epId); if (t) { this.segCache.delete(`${epId}:${t.rev}`); this.emit(); } }
  async segsNow(epId: string): Promise<Seg[]> {
    const t = this.get('transcripts', epId);
    if (!t) return [];
    const hit = this.segCache.get(`${epId}:${t.rev}`);
    if (hit?.state === 'ready') return hit.segs;
    const s = await this.loadSegs(epId, t);
    this.segCache.set(`${epId}:${t.rev}`, s); this.emit();
    return s.segs;
  }

  async saveTranscript(epId: string, showId: string, fileName: string, p: Parsed): Promise<number> {
    const old = this.get('transcripts', epId);
    const oldChunks = old ? await this.rawChunks(epId) : [];
    const rev = newId();
    const docs = chunkSegs(p.segs).map((segs, n) => make('tchunks', { id: `${epId}_${rev}_${n}`, epId, rev, n, segs }));
    await this.bulk(docs.map((doc) => ({ kind: 'tchunks' as Kind, doc })));
    const t = make('transcripts', { id: epId, showId, fileName, format: p.format, hasTime: p.hasTime, segCount: p.segs.length, chars: p.segs.reduce((n, s) => n + countChars(s.t), 0), durationMs: durationOf(p.segs), rev, chunks: docs.length, createdAt: old?.createdAt ?? Date.now() });
    this.segCache.set(`${epId}:${rev}`, { state: 'ready', segs: p.segs });
    this.put('transcripts', t);
    for (const c of oldChunks) { this.maps.tchunks.delete(c.id); this.queue.set(`tchunks/${c.id}`, { kind: 'tchunks', id: c.id, due: 0, tries: 0 }); }
    this.pump();
    // 重新匯入後，舊標記用文字比對接回新段落；接不上就保留文字並標示
    let lost = 0;
    if (old) {
      const ix = buildIndex(p.segs);
      for (const m of this.all('marks').filter((x) => x.epId === epId)) {
        const hit = locate(ix, m.text, m.from);
        const s = hit && p.segs[hit.from - 1], e = hit && p.segs[hit.to - 1];
        if (hit && s && e) this.put('marks', { ...m, from: hit.from, to: hit.to, a: s.a, b: e.b });
        else { lost++; this.put('marks', { ...m, from: 0, to: 0 }); }
      }
    }
    return lost;
  }
  /** 修改逐字稿內文或講者。時間碼不會被更動。 */
  async editSegs(epId: string, change: (s: Seg) => Seg): Promise<number> {
    const t = this.get('transcripts', epId);
    if (!t) return 0;
    let n = 0;
    const chunks = (await this.rawChunks(epId)).filter((c) => c.rev === t.rev).sort((a, b) => a.n - b.n);
    const out: TChunk[] = [];
    const segs: Seg[] = [];
    for (const c of chunks) {
      let hit = false;
      const list = c.segs.map((s) => { const x = change(s); if (x !== s) { n++; hit = true; } return x; });
      if (hit) out.push({ ...c, segs: list, updatedAt: Date.now() });
      segs.push(...list);
    }
    if (!n) return 0;
    this.segCache.set(`${epId}:${t.rev}`, { state: 'ready', segs });
    this.put('transcripts', { ...t, edited: t.edited + n, chars: segs.reduce((x, s) => x + countChars(s.t), 0) });
    for (const c of out) { this.maps.tchunks.set(c.id, c); this.enqueue('tchunks', c.id, 0); }
    return n;
  }

  // ── 備份 ──
  async everything(): Promise<Record<Kind, Doc[]>> {
    await this.settle();
    const out = Object.fromEntries(KINDS.map((k) => [k, [...this.lists[k]]])) as Record<Kind, Doc[]>;
    const revs = new Map(this.all('transcripts').map((t) => [t.id, t.rev]));
    out.tchunks = (await this.rawChunks()).filter((c) => revs.get(c.epId) === c.rev);
    return out;
  }
  async restore(data: Record<Kind, Doc[]>, mode: 'merge' | 'replace', onProgress?: (n: number) => void) {
    const entries: Entry[] = [];
    await this.settle();
    // 逐字稿內文平常不留在記憶體，要從儲存層讀出來比新舊，否則舊備份會蓋掉後來修的字
    const chunks = new Map(mode === 'merge' && data.tchunks.length ? (await this.rawChunks()).map((c) => [c.id, c]) : []);
    for (const kind of KINDS) for (const doc of data[kind]) {
      const cur = kind === 'tchunks' ? chunks.get(doc.id) : this.maps[kind].get(doc.id);
      if (mode === 'merge' && cur && cur.updatedAt >= doc.updatedAt) continue;
      entries.push({ kind, doc });
    }
    // 合併時若保留了現有逐字稿，備份裡對應的舊內文就不寫入
    const keep = new Set(entries.filter((e) => e.kind === 'transcripts').map((e) => (e.doc as Transcript).rev));
    const have = new Set(this.all('transcripts').map((t) => t.rev));
    const final = entries.filter((e) => e.kind !== 'tchunks' || keep.has((e.doc as TChunk).rev) || have.has((e.doc as TChunk).rev));
    await this.bulk(final, onProgress);
    if (mode === 'replace') {
      const ids = new Set(KINDS.flatMap((k) => data[k].map((d) => `${k}/${d.id}`)));
      const gone: Ref[] = [];
      for (const k of LIVE_KINDS) for (const d of this.lists[k]) if (!ids.has(`${k}/${d.id}`)) gone.push({ kind: k, id: d.id });
      for (const c of await this.rawChunks()) if (!ids.has(`tchunks/${c.id}`)) gone.push({ kind: 'tchunks', id: c.id });
      await this.remove(gone);
      await this.settle();
    }
    return final.length;
  }
  async clearAll() {
    const refs: Ref[] = LIVE_KINDS.flatMap((k) => this.lists[k].map((d) => ({ kind: k as Kind, id: d.id })));
    refs.push(...(await this.rawChunks()).map((c) => ({ kind: 'tchunks' as Kind, id: c.id })));
    await this.remove(refs);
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
const EMPTY: SegState = { state: 'ready', segs: [] };
const LOADING: SegState = { state: 'loading', segs: [] };
const BROKEN: SegState = { state: 'broken', segs: [] };

export const store = new Store();

export const useStatus = () => useSyncExternalStore(store.subscribe, () => store.status);
export const useAll = <K extends Kind>(kind: K) => useSyncExternalStore(store.subscribe, () => store.all(kind));
export const useDoc = <K extends Kind>(kind: K, id: string) => useSyncExternalStore(store.subscribe, () => store.get(kind, id));
export const useMeta = () => useSyncExternalStore(store.subscribe, () => store.meta());
export const useSegs = (epId: string) => useSyncExternalStore(store.subscribe, () => store.segs(epId));

/** 內容來源名稱：單集在哪個節目、哪一集。 */
export function epName(epId: string): string {
  const e = store.get('episodes', epId);
  return e ? [e.no && `EP${e.no}`, e.title || '未命名單集'].filter(Boolean).join(' ') : '';
}
export const marksOf = (all: Mark[], epId: string) => all.filter((m) => m.epId === epId).sort((a, b) => (a.from || 1e9) - (b.from || 1e9) || a.createdAt - b.createdAt);
