import type { DocMap, Kind, Stage } from './model.ts';
import { DEFAULT_CHECKS, META_ID, PALETTE, STAGES } from './model.ts';
import { newId } from './util.ts';

type Plain<K extends Kind> = Omit<DocMap[K], 'id' | 'createdAt' | 'updatedAt'>;

const SHAPE: { [K in Kind]: () => Plain<K> } = {
  shows: () => ({ name: '', tagline: '', kind: 'Podcast', status: 'active', hosts: '', cadence: '', description: '', audience: '', tone: '', avoid: '', cta: '', color: PALETTE[0].color, accent: PALETTE[0].accent, platforms: [], hashtags: [] }),
  episodes: () => ({ showId: '', no: '', title: '', stage: 'plan', tags: [], guest: '', angle: '', goal: '', refs: '', opening: '', questions: [], closing: '', recordDate: '', recordPlace: '', recordNote: '', audioFile: '', editNote: '', duration: '', masterUrl: '', reviewer: '', reviews: [], publishDate: '', publishes: [], showNotes: '', checks: {}, stageLog: [] }),
  transcripts: () => ({ showId: '', fileName: '', format: 'txt', hasTime: false, segCount: 0, chars: 0, durationMs: 0, rev: '', chunks: 0, edited: 0 }),
  tchunks: () => ({ epId: '', rev: '', n: 0, segs: [] }),
  marks: () => ({ epId: '', showId: '', type: 'highlight', from: 0, to: 0, a: '', b: '', text: '', title: '', note: '', source: 'manual', tags: [], fav: false, uses: [] }),
  pieces: () => ({ epId: '', showId: '', type: 'short_title', platform: '', title: '', text: '', status: 'draft', markId: '', evidence: [], needsCheck: false, checkNote: '', source: 'manual', tags: [], fav: false, uses: [] }),
  analyses: () => ({ epId: '', source: 'import', focus: 'marks', range: '', findings: [], skipped: 0 }),
  projects: () => ({ name: '', client: '', contact: '', showId: '', type: 'Podcast 代製', status: 'lead', quote: 0, tax: '未稅', estHours: 0, rate: 0, startDate: '', dueDate: '', note: '' }),
  timelogs: () => ({ projectId: '', date: '', minutes: 0, task: '剪輯', note: '' }),
  money: () => ({ projectId: '', dir: 'in', date: '', amount: 0, category: '', note: '', settled: true }),
  meta: () => ({ studio: '', rate: 500, lastBackupAt: 0, timer: null }),
};

export const ID_OK = /^[A-Za-z0-9_-]{1,80}$/;

/** 把來源不明或舊版的資料補齊欄位、校正型別，避免一筆壞資料讓畫面當掉。 */
export function hydrate<K extends Kind>(kind: K, raw: unknown): DocMap[K] | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !ID_OK.test(o.id)) return null;
  const shape = SHAPE[kind]() as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = { id: o.id, createdAt: Number(o.createdAt) || Date.now(), updatedAt: Number(o.updatedAt) || 0 };
  for (const [k, def] of Object.entries(shape)) {
    const v = o[k];
    if (v === undefined || v === null) out[k] = def;
    else if (Array.isArray(def)) out[k] = Array.isArray(v) ? v : def;
    else if (typeof def === 'number') out[k] = Number.isFinite(Number(v)) ? Number(v) : def;
    else if (typeof def === 'boolean') out[k] = v === true;
    else if (typeof def === 'string') out[k] = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : def;
    else out[k] = typeof v === 'object' ? v : def;
  }
  if (kind === 'episodes' && !STAGES.some((s) => s.id === out.stage)) out.stage = 'plan';
  if (kind === 'shows') for (const c of ['color', 'accent']) if (!/^#[0-9a-f]{6}$/i.test(String(out[c]))) out[c] = shape[c];
  for (const c of ['tags', 'hashtags']) if (Array.isArray(out[c])) out[c] = (out[c] as unknown[]).filter((x) => typeof x === 'string');
  for (const c of ['questions', 'reviews', 'publishes', 'platforms', 'uses', 'evidence', 'findings', 'segs', 'stageLog']) if (Array.isArray(out[c])) out[c] = (out[c] as unknown[]).filter((x) => x && typeof x === 'object');
  return out as unknown as DocMap[K];
}

export function make<K extends Kind>(kind: K, patch: Partial<DocMap[K]> = {}): DocMap[K] {
  const now = Date.now();
  return { ...SHAPE[kind](), id: kind === 'meta' ? META_ID : newId(), createdAt: now, updatedAt: now, ...patch } as DocMap[K];
}

export function defaultChecks(): Partial<Record<Stage, { id: string; text: string; done: boolean }[]>> {
  return Object.fromEntries(STAGES.map((s) => [s.id, DEFAULT_CHECKS[s.id].map((text) => ({ id: newId(), text, done: false }))]));
}
