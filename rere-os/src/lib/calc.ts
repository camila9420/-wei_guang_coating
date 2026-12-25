// 所有進度、負荷、排序與提醒都在這裡計算。純函式：同樣的資料與日期，永遠得到同樣的結果。
import type { Brand, Cat, Data, Factor, Goal, Hours, Mode, Money, Project, Task, Verdict, Week } from './model.ts';
import { CATS, catLabel, FACTORS, MODE_CATS } from './model.ts';
import { noHours } from './blank.ts';
import { addDays, addMonths, dayDiff, dueLabel, hrs, mondayOf, monthOf, nt, num, periodLabel, quarterOf, shortDate } from './util.ts';

const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);
const clamp = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n));
const find = <T extends { id: string }>(list: T[], id: string) => (id ? list.find((x) => x.id === id) : undefined);

// ── 期間 ──
export interface Focus { state: 'now' | 'ahead' | 'past'; quarter: string; month: string; daysToStart: number }
/** 年度計畫還沒開始時，聚焦第一季第一個月；已結束則停在年底，並提示換年。 */
export function focusOf(today: string, year: number): Focus {
  const y = +today.slice(0, 4);
  if (y < year) return { state: 'ahead', quarter: `${year}-Q1`, month: `${year}-01`, daysToStart: dayDiff(today, `${year}-01-01`) };
  if (y > year) return { state: 'past', quarter: `${year}-Q4`, month: `${year}-12`, daysToStart: 0 };
  return { state: 'now', quarter: quarterOf(today), month: monthOf(today), daysToStart: 0 };
}
export function yearProgress(today: string) {
  const y = today.slice(0, 4), total = dayDiff(`${y}-01-01`, `${+y + 1}-01-01`), day = dayDiff(`${y}-01-01`, today) + 1;
  return { day, total, left: total - day, pct: Math.round((day / total) * 100) };
}

// ── 收支 ──
export function monthMoney(d: Data, month: string) {
  const rows = d.money.filter((m) => monthOf(m.date) === month);
  const pick = (dir: Money['dir'], settled: boolean) => sum(rows.filter((m) => m.dir === dir && m.settled === settled), (m) => m.amount);
  const inn = pick('in', true), out = pick('out', true), inWait = pick('in', false), outWait = pick('out', false);
  return { in: inn, out, inWait, outWait, net: inn - out, netAll: inn + inWait - out - outWait, any: rows.length > 0 };
}
export const receivables = (d: Data) => d.money.filter((m) => m.dir === 'in' && !m.settled).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
export function incomeAverage(d: Data, today: string, year: number) {
  const y = +today.slice(0, 4);
  const months = y < year ? 0 : y > year ? 12 : +today.slice(5, 7);
  const total = sum(d.money.filter((m) => m.dir === 'in' && m.settled && m.date.startsWith(`${year}-`) && m.date <= today), (m) => m.amount);
  return { months, total, avg: months ? total / months : 0 };
}

// ── 進度 ──
export interface Progress { pct: number | null; why: string }
export function projectProgress(d: Data, p: Project): Progress {
  const tasks = d.tasks.filter((t) => t.projectId === p.id);
  if (tasks.length) { const n = tasks.filter((t) => t.status === 'done').length; return { pct: Math.round((n / tasks.length) * 100), why: `${tasks.length} 件任務完成 ${n} 件` }; }
  if (p.milestones.length) { const n = p.milestones.filter((m) => m.done).length; return { pct: Math.round((n / p.milestones.length) * 100), why: `${p.milestones.length} 個里程碑完成 ${n} 個` }; }
  return p.status === 'done' ? { pct: 100, why: '專案已完成' } : { pct: null, why: '還沒有任務或里程碑' };
}
export function goalNow(d: Data, g: Goal, today: string): number | null {
  if (g.source === 'typed') return g.now;
  const year = +(g.period.slice(0, 4) || today.slice(0, 4));
  if (g.source === 'month-income') {
    const month = g.level === 'month' ? g.period : monthOf(today);
    return +month.slice(0, 4) === year ? monthMoney(d, month).in : null;
  }
  const a = incomeAverage(d, today, year);
  return a.months ? (g.source === 'avg-income' ? a.avg : a.total) : null;
}
export function goalProgress(d: Data, g: Goal, today: string, seen: Set<string> = new Set()): Progress {
  if (g.status === 'done') return { pct: 100, why: '已標記完成' };
  if (g.measure === 'manual') return { pct: Math.round(clamp(g.percent)), why: '你自己填的進度' };
  if (g.measure === 'number') {
    if (g.to === g.from) return { pct: null, why: '還沒設定目標數字' };
    const now = goalNow(d, g, today);
    if (now === null) return { pct: null, why: `${g.period.slice(0, 4)} 年還沒開始累計` };
    const money = g.unit === 'NT$', f = (n: number) => (money ? nt(n) : `${num(n)}${g.unit && ` ${g.unit}`}`);
    return { pct: Math.round(clamp(((now - g.from) / (g.to - g.from)) * 100)), why: `目前 ${f(now)}，目標 ${f(g.to)}` };
  }
  if (seen.has(g.id)) return { pct: null, why: '目標之間互相指向' };
  const path = new Set(seen).add(g.id);
  const kids = d.goals.filter((x) => x.parentId === g.id && x.status !== 'dropped').map((x) => goalProgress(d, x, today, path).pct ?? 0);
  const projects = d.projects.filter((p) => p.goalId === g.id && p.status !== 'dropped').map((p) => projectProgress(d, p).pct ?? 0);
  const tasks = d.tasks.filter((t) => t.goalId === g.id && !t.projectId);
  const taskPct = tasks.length ? [(tasks.filter((t) => t.status === 'done').length / tasks.length) * 100] : [];
  const all = [...kids, ...projects, ...taskPct];
  if (!all.length) return { pct: null, why: '還沒有拆解或連結專案' };
  const parts = [kids.length && `${kids.length} 個下層目標`, projects.length && `${projects.length} 個專案`, tasks.length && `${tasks.length} 件任務`].filter(Boolean).join('、');
  return { pct: Math.round(sum(all, (x) => x) / all.length), why: `${parts}的平均` };
}
export function areaProgress(d: Data, areaId: string, year: number, today: string): Progress {
  const goals = d.goals.filter((g) => g.areaId === areaId && g.level === 'year' && g.period === String(year) && g.status !== 'dropped');
  if (!goals.length) return { pct: null, why: '還沒有年度目標' };
  return { pct: Math.round(sum(goals, (g) => goalProgress(d, g, today).pct ?? 0) / goals.length), why: `${goals.length} 個年度目標的平均` };
}

// ── 追溯：任務 → 專案 → 目標 → 領域 ──
export const goalIdOf = (d: Data, t: Pick<Task, 'goalId' | 'projectId'>) => t.goalId || find(d.projects, t.projectId)?.goalId || '';
/** 從這個目標往上，由上層到下層。 */
export function goalChain(d: Data, goalId: string): Goal[] {
  const out: Goal[] = [];
  for (let g = find(d.goals, goalId); g && !out.includes(g); g = find(d.goals, g.parentId)) out.unshift(g);
  return out;
}
export const catOf = (d: Data, t: Pick<Task, 'cat' | 'projectId'>): Cat => t.cat || find(d.projects, t.projectId)?.cat || 'side';

// ── 每週資源 ──
export const weekOf = (d: Data, monday: string): Week | undefined => d.weeks.find((w) => w.monday === monday);
export const planOf = (d: Data, monday: string): Hours => weekOf(d, monday)?.plan ?? d.meta.weekPlan;
export interface Load { cat: Cat; plan: number; used: number; ahead: number; load: number; free: number; over: number }
export const loggedOn = (d: Data, taskId: string) => sum(d.logs.filter((l) => l.taskId === taskId), (l) => l.min);
/** 全部以分鐘計。load＝已投入＋這週還沒完成的預估；over 只在有設定計畫時才成立。 */
export function weekLoad(d: Data, monday: string): Load[] {
  const end = addDays(monday, 6), plan = planOf(d, monday), extra = weekOf(d, monday)?.extra ?? noHours();
  const logs = d.logs.filter((l) => l.date >= monday && l.date <= end);
  const tasks = d.tasks.filter((t) => t.week === monday && t.status !== 'done');
  return CATS.map(({ id }) => {
    const p = plan[id] * 60;
    const used = sum(logs.filter((l) => l.cat === id), (l) => l.min) + extra[id] * 60;
    const ahead = sum(tasks.filter((t) => catOf(d, t) === id), (t) => Math.max(0, t.est - loggedOn(d, t.id)));
    const load = used + ahead;
    return { cat: id, plan: p, used, ahead, load, free: Math.max(0, p - load), over: p > 0 ? Math.max(0, load - p) : 0 };
  });
}
export function weekSpace(d: Data, monday: string) {
  const planned = sum(Object.values(planOf(d, monday)), (x) => x), awake = 168 - d.meta.sleep;
  return { planned, awake, open: awake - planned };
}
export interface Resource { id: string; label: string; have: string; use: string; ratio: number | null; over: boolean; note: string }
export function sixResources(d: Data, monday: string, today: string): Resource[] {
  const load = weekLoad(d, monday), work = load.filter((l) => l.cat === 'side' || l.cat === 'create');
  const plan = sum(work, (l) => l.plan), used = sum(work, (l) => l.load);
  const high = sum(d.tasks.filter((t) => t.week === monday && t.energy === 'high' && t.status !== 'done'), (t) => t.est);
  const active = growthActive(d).length, month = monthOf(today), spent = sum(d.money.filter((m) => m.dir === 'out' && m.scope === 'biz' && monthOf(m.date) === month), (m) => m.amount);
  const learn = load.find((l) => l.cat === 'learn')!, people = weekOf(d, monday)?.people ?? [];
  const r = (a: number, b: number) => (b > 0 ? a / b : null);
  return [
    { id: 'time', label: '時間', have: plan ? hrs(plan) : '還沒設定', use: hrs(used), ratio: r(used, plan), over: plan > 0 && used > plan, note: '副業與創作的可用時數，對照已投入與已排定' },
    { id: 'money', label: '金錢', have: d.meta.monthBudget ? nt(d.meta.monthBudget) : '還沒設定', use: nt(spent), ratio: r(spent, d.meta.monthBudget), over: d.meta.monthBudget > 0 && spent > d.meta.monthBudget, note: '本月願意投入事業的金額，對照事業支出' },
    { id: 'energy', label: '精力', have: d.meta.highEnergy ? `${num(d.meta.highEnergy)} 小時` : '還沒設定', use: hrs(high), ratio: r(high, d.meta.highEnergy * 60), over: d.meta.highEnergy > 0 && high > d.meta.highEnergy * 60, note: '一週撐得住的高耗能時數，對照高精力任務' },
    { id: 'focus', label: '注意力', have: `${d.meta.growthLimit} 個`, use: `${active} 個`, ratio: r(active, d.meta.growthLimit), over: active > d.meta.growthLimit, note: '同時推進的成長型專案上限' },
    { id: 'skill', label: '知識與技能', have: learn.plan ? hrs(learn.plan) : '還沒設定', use: hrs(learn.load), ratio: r(learn.load, learn.plan), over: learn.over > 0, note: '本週學習時數' },
    { id: 'people', label: '人脈與合作', have: `${people.length} 位`, use: `${people.filter((p) => p.done).length} 位已聯絡`, ratio: people.length ? people.filter((p) => p.done).length / people.length : null, over: false, note: '這週想請教或合作的人' },
  ];
}

// ── 事業 ──
export const growthActive = (d: Data) => d.projects.filter((p) => p.growth && p.status === 'active');
export function brandStats(d: Data, b: Brand, today: string) {
  const since = addDays(today, -89), year = today.slice(0, 4);
  const mine = d.money.filter((m) => m.brandId === b.id && m.settled && m.date <= today);
  const recent = mine.filter((m) => m.date >= since), logs = d.logs.filter((l) => l.brandId === b.id && l.date <= today);
  const total = (rows: Money[], dir: Money['dir']) => sum(rows.filter((m) => m.dir === dir), (m) => m.amount);
  const min90 = sum(logs.filter((l) => l.date >= since), (l) => l.min), income = total(recent, 'in'), cost = total(recent, 'out');
  const thisYear = mine.filter((m) => m.date.startsWith(year));
  const real = recent.length > 0;
  return {
    income, cost, profit: income - cost, min90, perHour: min90 >= 60 ? (income - cost) / (min90 / 60) : null,
    yearIncome: total(thisYear, 'in'), yearCost: total(thisYear, 'out'), yearMin: sum(logs.filter((l) => l.date.startsWith(year)), (l) => l.min),
    /** 平均每月獲利。沒有近 90 天的收支紀錄時，才使用你填的估計值。 */
    monthly: real ? (income - cost) / 3 : b.hasEstimate ? b.estIncome - b.estCost : null,
    basis: real ? ('real' as const) : b.hasEstimate ? ('guess' as const) : ('none' as const),
  };
}
export function suggest(d: Data, b: Brand, today: string): { verdict: Verdict | null; why: string; mine: boolean } {
  if (b.verdict) return { verdict: b.verdict as Verdict, why: '你自己的判斷', mine: true };
  const s = brandStats(d, b, today);
  if (s.monthly === null) return { verdict: null, why: '填入收支紀錄或每月估計值後，才會有建議', mine: false };
  if (!b.potential) return { verdict: null, why: '填入未來潛力後，才會有建議', mine: false };
  const line = d.meta.profitLine, rich = s.monthly >= line, hot = b.potential >= 6;
  const base = `${s.basis === 'real' ? '近三個月平均每月獲利' : '估計每月獲利'} ${nt(s.monthly)}（分界 ${nt(line)}），潛力 ${b.potential}/10`;
  const verdict: Verdict = rich && hot ? '加碼' : rich ? '維持' : hot ? '驗證' : s.monthly < 0 && b.potential <= 3 ? '退出' : '暫停';
  return { verdict, why: base, mine: false };
}

// ── 智慧排序 ──
export interface Ranked { task: Task; score: number; reasons: string[]; parts: Record<Factor, number>; pinned: boolean }
const DONE = (t?: Task) => !t || t.status === 'done';
export const blockers = (d: Data, t: Task) => t.deps.map((id) => find(d.tasks, id)).filter((x): x is Task => !DONE(x));
const parked = (d: Data, t: Task) => { const p = find(d.projects, t.projectId); return !!p && (p.status === 'hold' || p.status === 'dropped' || p.status === 'done'); };
export const energyNow = (d: Data, today: string) => (d.meta.energyDate === today && d.meta.energy ? d.meta.energy : 'mid');

export function rank(d: Data, today: string, mode: Mode = d.meta.mode): Ranked[] {
  const w = d.meta.weights[mode], total = sum(FACTORS, (f) => w[f.id]) || 1, f = focusOf(today, d.meta.year), energy = energyNow(d, today);
  const waitingOn = new Map<string, number>();
  for (const t of d.tasks) if (t.status !== 'done') for (const id of t.deps) waitingOn.set(id, (waitingOn.get(id) ?? 0) + 1);
  const owed = new Map<string, number>();
  for (const m of d.money) if (m.dir === 'in' && !m.settled && m.projectId) owed.set(m.projectId, (owed.get(m.projectId) ?? 0) + m.amount);
  const lv = { low: 0, mid: 1, high: 2 } as const;
  const open = d.tasks.filter((t) => t.status !== 'done' && t.status !== 'waiting' && !(t.later && t.later > today) && !parked(d, t) && !blockers(d, t).length);
  return open.map((t) => {
    const p = find(d.projects, t.projectId), parts = {} as Record<Factor, number>, say = {} as Record<Factor, string>;
    const own = !!t.due, due = t.due || p?.due || '', left = due ? dayDiff(today, due) : NaN;
    parts.deadline = Number.isNaN(left) ? 0 : (left <= 0 ? 1 : left <= 3 ? 0.85 : left <= 7 ? 0.6 : left <= 14 ? 0.35 : left <= 30 ? 0.15 : 0) * (own ? 1 : 0.6);
    say.deadline = `${own ? '' : '專案'}${shortDate(due)} 到期（${dueLabel(due, today)}）`;
    const wait = owed.get(t.projectId) ?? 0;
    parts.money = Math.max(t.money / 3, wait ? 0.6 : 0);
    say.money = t.money / 3 >= (wait ? 0.6 : 0) && t.money ? `財務影響${['', '低', '中', '高'][t.money]}` : `專案有待收款 ${nt(wait)}`;
    const chain = goalChain(d, goalIdOf(d, t)), hit = chain.find((g) => g.level === 'month' && g.period === f.month && g.focus) ?? chain.find((g) => g.period === f.month) ?? chain.find((g) => g.period === f.quarter) ?? chain.at(-1);
    parts.goal = !hit ? 0 : hit.level === 'month' && hit.period === f.month ? (hit.focus ? 1 : 0.85) : hit.period === f.quarter ? 0.75 : 0.5;
    say.goal = hit ? `連到${hit.focus && hit.period === f.month ? ` ${+f.month.slice(5)} 月重點` : hit.level === 'year' ? '年度目標' : ` ${periodLabel(hit.period)}`}「${hit.title}」` : '';
    const n = waitingOn.get(t.id) ?? 0;
    parts.unlock = Math.min(1, n / 2); say.unlock = `完成後有 ${n} 件事能開始`;
    parts.effort = !t.est ? 0 : t.est <= 30 ? 1 : t.est <= 60 ? 0.7 : t.est <= 120 ? 0.35 : 0.1; say.effort = `只要 ${t.est} 分鐘`;
    parts.energy = !t.energy ? 0.4 : [1, 0.5, 0][Math.abs(lv[t.energy] - lv[energy])];
    say.energy = `需要的精力和今天相符`;
    parts.lever = t.lever / 3; say.lever = `長期累積${['', '低', '中', '高'][t.lever]}`;
    parts.fit = (t.cat || p) && MODE_CATS[mode].includes(catOf(d, t)) ? 1 : 0; say.fit = `屬於${catLabel(catOf(d, t))}`;
    const strong = { deadline: 0.3, money: 0.3, goal: 0.4, unlock: 0.4, effort: 0.65, energy: 0.9, lever: 0.6, fit: 1 } satisfies Record<Factor, number>;
    const pinned = t.pin === today;
    const reasons = FACTORS.filter((x) => parts[x.id] >= strong[x.id] && w[x.id] > 0).sort((a, b) => +(a.id === 'fit') - +(b.id === 'fit') || parts[b.id] * w[b.id] - parts[a.id] * w[a.id]).slice(0, 3).map((x) => say[x.id]);
    return { task: t, score: Math.round((sum(FACTORS, (x) => parts[x.id] * w[x.id]) / total) * 100), reasons: pinned ? ['你指定今天要做', ...reasons.slice(0, 2)] : reasons, parts, pinned };
  }).sort((a, b) => +b.pinned - +a.pinned || b.score - a.score || (a.task.due || '9').localeCompare(b.task.due || '9') || a.task.createdAt - b.task.createdAt);
}
/** 可以先不做：沒有指定、近期沒有期限、分數也低的任務，以及超出上限的成長型專案。 */
export function canWait(d: Data, today: string, ranked = rank(d, today)): { task: Task; why: string }[] {
  if (ranked.length < 5) return [];
  return ranked.slice(3).filter(({ task: t, pinned, parts }) => !pinned && parts.deadline < 0.3 && parts.unlock === 0 && parts.money < 0.6 && t.day !== today && t.status !== 'doing')
    .reverse().slice(0, 3).map(({ task: t, parts }) => ({ task: t, why: [parts.deadline === 0 ? '近期沒有期限' : '離期限還有兩週以上', parts.goal === 0 ? '沒有連到年度目標' : '', t.lever ? '' : '沒有標記長期價值'].filter(Boolean).join('，') }));
}

// ── 提醒 ──
export interface Notice { id: string; tone: 'look' | 'soft'; text: string; why: string; to: { page: string; id?: string } }
const dayOf = (ms: number) => { const x = new Date(ms); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export function idleDays(d: Data, p: Project, today: string): number {
  const dates = [...d.logs.filter((l) => l.projectId === p.id).map((l) => l.date), ...d.tasks.filter((t) => t.projectId === p.id && t.doneAt).map((t) => t.doneAt)];
  dates.push(dayOf(p.updatedAt || p.createdAt), ...d.tasks.filter((t) => t.projectId === p.id).map((t) => dayOf(t.updatedAt || t.createdAt)));
  return Math.max(0, dayDiff(dates.sort().at(-1)!, today));
}
export function notices(d: Data, today: string): Notice[] {
  const out: Notice[] = [], monday = mondayOf(today), load = weekLoad(d, monday), space = weekSpace(d, monday);
  const late = d.tasks.filter((t) => t.status !== 'done' && t.due && t.due < today && !parked(d, t));
  if (late.length) out.push({ id: 'late', tone: 'look', text: `${late.length} 件任務過了期限`, why: late.slice(0, 3).map((t) => t.title).join('、'), to: { page: 'projects' } });
  const owed = receivables(d).filter((m) => m.date && m.date < today);
  if (owed.length) out.push({ id: 'owed', tone: 'look', text: `${nt(sum(owed, (m) => m.amount))} 過了預計入帳日`, why: owed.slice(0, 3).map((m) => `${m.who || m.note || '未命名'} ${shortDate(m.date)}`).join('、'), to: { page: 'ledger' } });
  const mm = monthMoney(d, monthOf(today));
  if (mm.any && mm.netAll < 0) out.push({ id: 'cash', tone: 'look', text: `這個月的支出比收入多 ${nt(-mm.netAll)}`, why: `已計入待收 ${nt(mm.inWait)} 與待付 ${nt(mm.outWait)}`, to: { page: 'ledger' } });
  for (const l of load.filter((x) => x.over > 0)) out.push({ id: `over-${l.cat}`, tone: 'look', text: `這週的${catLabel(l.cat)}超出 ${hrs(l.over)}`, why: `計畫 ${hrs(l.plan)}，已投入 ${hrs(l.used)}，還排了 ${hrs(l.ahead)}`, to: { page: 'week' } });
  if (space.open < 0) out.push({ id: 'space', tone: 'look', text: `這週的時間計畫比醒著的時間多 ${num(-space.open)} 小時`, why: `一週 168 小時，扣掉睡眠 ${num(d.meta.sleep)} 小時，計畫了 ${num(space.planned)} 小時`, to: { page: 'week' } });
  const grow = growthActive(d);
  if (grow.length > d.meta.growthLimit) out.push({ id: 'limit', tone: 'look', text: `同時推進 ${grow.length} 個成長型專案，上限是 ${d.meta.growthLimit} 個`, why: grow.map((p) => p.name).join('、'), to: { page: 'projects' } });
  for (const p of d.projects.filter((x) => x.status === 'active')) {
    const n = idleDays(d, p, today);
    if (n >= 14) out.push({ id: `idle-${p.id}`, tone: 'soft', text: `「${p.name}」${n} 天沒有動靜`, why: '沒有新的工時、完成的任務或修改。可以暫停它，也可以排下一步', to: { page: 'project', id: p.id } });
  }
  // 只填了一兩項代表計畫還沒寫完，這時不提醒
  const plan = planOf(d, monday);
  if (Object.values(plan).filter((h) => h > 0).length >= 3 && plan.rest + plan.solo === 0) out.push({ id: 'rest', tone: 'soft', text: '這週還沒有留休息或獨處的時間', why: '時間計畫裡這兩項都是 0', to: { page: 'week' } });
  return out;
}

// ── 平衡與趨勢 ──
/** 最近四週沒有任何進展的領域：沒有完成任務、沒有工時，也沒有檢討。目標建立未滿四週的不算。 */
export function neglected(d: Data, today: string): { id: string; name: string }[] {
  const since = addDays(today, -27), touched = new Set<string>();
  const mark = (goalId: string) => { for (const g of goalChain(d, goalId)) touched.add(g.areaId); };
  for (const t of d.tasks) if (t.doneAt >= since && t.doneAt) mark(goalIdOf(d, t));
  for (const l of d.logs) if (l.date >= since) { const t = find(d.tasks, l.taskId); mark(t ? goalIdOf(d, t) : find(d.projects, l.projectId)?.goalId ?? ''); }
  return d.areas.filter((a) => !touched.has(a.id) && !a.reviews.some((r) => r.date >= since) && d.goals.some((g) => g.areaId === a.id && g.status === 'active' && dayOf(g.createdAt) <= since)).map((a) => ({ id: a.id, name: a.name }));
}
export function trend(d: Data, today: string, weeks = 8) {
  const last = mondayOf(today);
  return Array.from({ length: weeks }, (_, i) => addDays(last, (i - weeks + 1) * 7)).map((monday) => {
    const load = weekLoad(d, monday), has = !!weekOf(d, monday) || load.some((l) => l.used);
    const h = (work: boolean, key: 'used' | 'plan') => Math.round(sum(load.filter((l) => CATS.find((c) => c.id === l.cat)!.work === work), (l) => l[key]) / 6) / 10;
    return { monday, label: shortDate(monday), work: h(true, 'used'), life: h(false, 'used'), plan: has ? h(true, 'plan') + h(false, 'plan') : 0 };
  });
}
export function leverMinutes(d: Data, today: string) {
  const since = addDays(today, -27), out = { high: 0, low: 0, unknown: 0 };
  for (const l of d.logs) { if (l.date < since || l.date > today || !l.taskId) continue; const t = find(d.tasks, l.taskId); if (!t || !t.lever) out.unknown += l.min; else if (t.lever >= 2) out.high += l.min; else out.low += l.min; }
  return out;
}
export const reviewDue = (d: Data, areaId: string, today: string) => {
  const a = find(d.areas, areaId); if (!a) return false;
  const last = a.reviews.map((r) => r.date).sort().at(-1);
  return last ? last < (a.reviewEvery === 'month' ? `${addMonths(monthOf(today), -1)}-${today.slice(8)}` : `${addMonths(monthOf(today), -3)}-${today.slice(8)}`) : false;
};
