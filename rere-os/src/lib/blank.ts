import type { Doc, DocMap, Hours, Kind } from './model.ts';
import { CATS, DEFAULT_WEIGHTS, INBOX_TYPES, META_ID, MODES, PROJECT_STATUS, TASK_STATUS } from './model.ts';
import { newId } from './util.ts';

export const noHours = (): Hours => ({ job: 0, side: 0, create: 0, learn: 0, move: 0, family: 0, love: 0, solo: 0, rest: 0 });
type Blank = { [K in Kind]: () => Omit<DocMap[K], keyof Doc> };
const BLANK: Blank = {
  meta: () => ({ year: new Date().getFullYear(), star: '', starNote: '', mode: 'grow', quarterFocus: {}, growthLimit: 3, weekPlan: noHours(), sleep: 56, highEnergy: 0, monthBudget: 0, profitLine: 10000, weights: structuredClone(DEFAULT_WEIGHTS), energyDate: '', energy: '', timerTask: '', timerStart: 0, lastBackupAt: 0, demo: false }),
  areas: () => ({ name: '', order: 0, vision: '', metric: '', resources: '', obstacles: '', reviewEvery: 'quarter', reviews: [] }),
  goals: () => ({ areaId: '', parentId: '', level: 'year', period: '', title: '', status: 'active', focus: false, measure: 'auto', unit: '', from: 0, to: 0, now: 0, source: 'typed', percent: 0, resources: '', obstacles: '', note: '' }),
  brands: () => ({ name: '', type: 'own', order: 0, position: '', model: '', audience: '', offers: '', sources: '', edge: '', stage: '', yearTarget: 0, hasEstimate: false, estIncome: 0, estCost: 0, potential: 0, growth: '', next: '', verdict: '' }),
  projects: () => ({ name: '', brandId: '', goalId: '', template: '', status: 'idea', growth: false, cat: 'side', client: '', start: '', due: '', milestones: [], links: [], notes: '', budget: 0, went: '', hard: '', learned: '', after: '' }),
  tasks: () => ({ title: '', projectId: '', goalId: '', status: 'todo', cat: '', due: '', week: '', day: '', at: '', est: 0, energy: '', money: 0, lever: 0, deps: [], subs: [], note: '', pin: '', later: '', doneAt: '' }),
  logs: () => ({ date: '', min: 0, cat: 'side', taskId: '', projectId: '', brandId: '', note: '' }),
  money: () => ({ dir: 'in', amount: 0, date: '', settled: true, scope: 'biz', brandId: '', projectId: '', who: '', note: '' }),
  weeks: () => ({ monday: '', plan: noHours(), extra: noHours(), people: [] }),
  inbox: () => ({ type: 'todo', text: '', amount: 0, date: '', state: 'new', toKind: '', toId: '' }),
};
export function make<K extends Kind>(kind: K, p: Partial<DocMap[K]> = {}): DocMap[K] {
  const now = Date.now();
  return { id: kind === 'meta' ? META_ID : newId(), createdAt: now, updatedAt: now, ...BLANK[kind](), ...p } as DocMap[K];
}

/** 依預設值的型別補齊與轉換，讓舊版、手改過或損壞的資料也能安全載入。 */
function shape(base: unknown, raw: unknown): unknown {
  if (raw === undefined || raw === null) return base;
  if (typeof base === 'string') return typeof raw === 'string' ? raw : typeof raw === 'number' ? String(raw) : base;
  if (typeof base === 'number') { const n = typeof raw === 'string' && raw.trim() ? Number(raw) : raw; return typeof n === 'number' && Number.isFinite(n) ? n : base; }
  if (typeof base === 'boolean') return typeof raw === 'boolean' ? raw : base;
  if (Array.isArray(base)) return Array.isArray(raw) ? raw : base;
  if (typeof raw !== 'object' || Array.isArray(raw)) return base;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(base as object)) out[k] = shape(v, (raw as Record<string, unknown>)[k]);
  return out;
}
const oneOf = <T extends string>(v: string, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const isDate = (s: string) => (/^\d{4}-\d\d-\d\d$/.test(s) ? s : '');
const rows = <T extends object>(list: unknown[], base: () => T & { id: string }): (T & { id: string })[] =>
  list.filter((x) => x && typeof x === 'object').map((x) => { const r = shape({ ...base(), id: '' }, x) as T & { id: string }; return { ...r, id: r.id || newId() }; });

export function hydrate<K extends Kind>(kind: K, raw: unknown): DocMap[K] | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  // 編號會放進網址與資料庫路徑，只接受安全字元
  if (typeof r.id !== 'string' || !/^[\w-]{1,80}$/.test(r.id)) return null;
  const stamp = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const d = { id: r.id, createdAt: stamp(r.createdAt), updatedAt: stamp(r.updatedAt), ...(shape(BLANK[kind](), r) as object) } as unknown as DocMap[Kind];
  switch (kind) {
    case 'meta': {
      const m = d as DocMap['meta'];
      m.id = META_ID;
      m.mode = oneOf(m.mode, MODES.map((x) => x.id), 'grow');
      m.energy = oneOf(m.energy, ['', 'low', 'mid', 'high'] as const, '');
      const q = r.quarterFocus;
      m.quarterFocus = q && typeof q === 'object' ? Object.fromEntries(Object.entries(q).filter(([k, v]) => /^\d{4}-Q[1-4]$/.test(k) && typeof v === 'string')) as Record<string, string> : {};
      break;
    }
    case 'areas': { const a = d as DocMap['areas']; a.reviews = rows(a.reviews, () => ({ id: '', date: '', text: '' })); a.reviewEvery = oneOf(a.reviewEvery, ['month', 'quarter'] as const, 'quarter'); break; }
    case 'goals': {
      const g = d as DocMap['goals'];
      g.level = oneOf(g.level, ['year', 'quarter', 'month'] as const, 'year'); g.status = oneOf(g.status, ['active', 'done', 'dropped'] as const, 'active');
      g.measure = oneOf(g.measure, ['auto', 'number', 'manual'] as const, 'auto'); g.source = oneOf(g.source, ['typed', 'month-income', 'avg-income', 'year-income'] as const, 'typed');
      break;
    }
    case 'brands': { const b = d as DocMap['brands']; b.type = oneOf(b.type, ['job', 'own', 'personal'] as const, 'own'); b.potential = Math.min(10, Math.max(0, b.potential)); break; }
    case 'projects': {
      const p = d as DocMap['projects'];
      p.status = oneOf(p.status, PROJECT_STATUS.map((x) => x.id), 'idea'); p.cat = oneOf(p.cat, CATS.map((x) => x.id), 'side'); p.start = isDate(p.start); p.due = isDate(p.due);
      p.milestones = rows(p.milestones, () => ({ id: '', title: '', due: '', done: false })).map((m) => ({ ...m, due: isDate(m.due) })); p.links = rows(p.links, () => ({ id: '', label: '', url: '' }));
      break;
    }
    case 'tasks': {
      const t = d as DocMap['tasks'];
      t.status = oneOf(t.status, TASK_STATUS.map((x) => x.id), 'todo'); t.energy = oneOf(t.energy, ['', 'low', 'mid', 'high'] as const, '');
      if (!CATS.some((c) => c.id === t.cat)) t.cat = '';
      for (const k of ['due', 'week', 'day', 'pin', 'later', 'doneAt'] as const) t[k] = isDate(t[k]);
      t.deps = t.deps.filter((x) => typeof x === 'string'); t.subs = rows(t.subs, () => ({ id: '', title: '', done: false }));
      t.est = Math.max(0, t.est); t.money = Math.min(3, Math.max(0, Math.round(t.money))); t.lever = Math.min(3, Math.max(0, Math.round(t.lever)));
      break;
    }
    case 'logs': { const l = d as DocMap['logs']; l.cat = oneOf(l.cat, CATS.map((x) => x.id), 'side'); l.date = isDate(l.date); l.min = Math.max(0, l.min); break; }
    case 'money': { const m = d as DocMap['money']; m.dir = oneOf(m.dir, ['in', 'out'] as const, 'in'); m.scope = oneOf(m.scope, ['biz', 'me'] as const, 'biz'); m.date = isDate(m.date); m.amount = Math.max(0, m.amount); break; }
    case 'weeks': { const w = d as DocMap['weeks']; if (!isDate(w.monday)) return null; w.people = rows(w.people, () => ({ id: '', name: '', need: '', done: false })); break; }
    case 'inbox': { const i = d as DocMap['inbox']; i.type = oneOf(i.type, INBOX_TYPES.map((x) => x.id), 'todo'); i.state = oneOf(i.state, ['new', 'kept', 'done'] as const, 'new'); break; }
  }
  return d as DocMap[K];
}
