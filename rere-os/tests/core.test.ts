import { describe, expect, it } from 'vitest';
import type { Data, DocMap, Kind } from '../src/lib/model.ts';
import { DEFAULT_WEIGHTS, KINDS } from '../src/lib/model.ts';
import { hydrate, make, noHours } from '../src/lib/blank.ts';
import * as c from '../src/lib/calc.ts';
import { applyTemplate, TEMPLATES } from '../src/lib/templates.ts';
import { readBackup, writeBackup } from '../src/lib/backup.ts';
import { addDays, addMonths, mondayOf, monthsOf, parseNum, quarterOf, toCsv } from '../src/lib/util.ts';

const T = '2027-03-10'; // 星期三
let n = 0;
const mk = <K extends Kind>(k: K, p: Partial<DocMap[K]>) => make(k, { id: `x${++n}`, ...p } as Partial<DocMap[K]>);
const db = (p: Partial<Data> = {}, meta: Partial<DocMap['meta']> = {}): Data => ({ areas: [], goals: [], brands: [], projects: [], tasks: [], logs: [], money: [], weeks: [], inbox: [], ...p, meta: make('meta', { year: 2027, ...meta }) });

describe('日期與期間', () => {
  it('週從星期一開始，跨年正確', () => {
    expect(mondayOf('2027-01-01')).toBe('2026-12-28'); expect(mondayOf('2027-03-14')).toBe('2027-03-08'); expect(mondayOf('2027-03-08')).toBe('2027-03-08');
  });
  it('季度、月份加減與閏年', () => {
    expect(quarterOf('2027-12-31')).toBe('2027-Q4'); expect(monthsOf('2027-Q1')).toEqual(['2027-01', '2027-02', '2027-03']); expect(addMonths('2027-01', -1)).toBe('2026-12'); expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('年度計畫還沒開始時聚焦第一季', () => {
    expect(c.focusOf('2026-12-25', 2027)).toEqual({ state: 'ahead', quarter: '2027-Q1', month: '2027-01', daysToStart: 7 });
    expect(c.focusOf(T, 2027)).toMatchObject({ state: 'now', quarter: '2027-Q1', month: '2027-03' }); expect(c.focusOf('2028-01-02', 2027).state).toBe('past');
  });
  it('年度進度', () => { expect(c.yearProgress('2027-12-31')).toEqual({ day: 365, total: 365, left: 0, pct: 100 }); expect(c.yearProgress('2028-01-01').total).toBe(366); });
});

describe('財務計算', () => {
  const money = [
    mk('money', { dir: 'in', amount: 40000, date: '2027-03-05' }), mk('money', { dir: 'in', amount: 12000, date: '2027-03-20', settled: false }), mk('money', { dir: 'out', amount: 30000, date: '2027-03-06' }),
    mk('money', { dir: 'out', amount: 25000, date: '2027-03-25', settled: false }), mk('money', { dir: 'in', amount: 20000, date: '2027-01-05' }), mk('money', { dir: 'in', amount: 99999, date: '2026-12-31' }),
  ];
  it('已入帳與待收分開', () => { expect(c.monthMoney(db({ money }), '2027-03')).toEqual({ in: 40000, out: 30000, inWait: 12000, outWait: 25000, net: 10000, netAll: -3000, any: true }); });
  it('月均收入以已經過的月數平均，不含去年與待收', () => { expect(c.incomeAverage(db({ money }), T, 2027)).toEqual({ months: 3, total: 60000, avg: 20000 }); expect(c.incomeAverage(db({ money }), '2026-12-25', 2027).months).toBe(0); });
  it('事業獲利只算近 90 天已結清，沒有紀錄才用估計', () => {
    const b = mk('brands', { hasEstimate: true, estIncome: 8000, estCost: 3000 });
    expect(c.brandStats(db({ brands: [b] }), b, T)).toMatchObject({ monthly: 5000, basis: 'guess', perHour: null });
    const d = db({ brands: [b], money: [mk('money', { dir: 'in', amount: 36000, date: '2027-03-01', brandId: b.id }), mk('money', { dir: 'out', amount: 6000, date: '2027-03-02', brandId: b.id }), mk('money', { dir: 'in', amount: 50000, date: '2027-03-30', brandId: b.id, settled: false }), mk('money', { dir: 'in', amount: 7000, date: '2026-11-01', brandId: b.id })], logs: [mk('logs', { date: '2027-03-01', min: 600, brandId: b.id })] });
    expect(c.brandStats(d, b, T)).toMatchObject({ profit: 30000, monthly: 10000, basis: 'real', perHour: 3000, yearIncome: 36000 });
  });
  it('配置建議需要獲利與潛力，手動判斷優先', () => {
    const go = (p: Partial<DocMap['brands']>) => { const b = mk('brands', p); return c.suggest(db({ brands: [b] }), b, T).verdict; };
    expect(go({})).toBeNull(); expect(go({ hasEstimate: true, estIncome: 20000 })).toBeNull();
    expect(go({ hasEstimate: true, estIncome: 20000, potential: 8 })).toBe('加碼'); expect(go({ hasEstimate: true, estIncome: 20000, potential: 3 })).toBe('維持'); expect(go({ hasEstimate: true, estIncome: 0, potential: 8 })).toBe('驗證');
    expect(go({ hasEstimate: true, estIncome: 0, potential: 4 })).toBe('暫停'); expect(go({ hasEstimate: true, estCost: 500, potential: 2 })).toBe('退出'); expect(go({ verdict: '維持' })).toBe('維持');
  });
  it('金額輸入可含逗號與貨幣符號', () => { expect(parseNum('NT$ 48,000')).toBe(48000); expect(parseNum('')).toBe(0); expect(parseNum('abc')).toBeNaN(); });
});

describe('目標進度', () => {
  it('數字目標：遞增、遞減、超標與未設定', () => {
    const p = (x: Partial<DocMap['goals']>) => c.goalProgress(db(), mk('goals', { measure: 'number', period: '2027', ...x }), T).pct;
    expect(p({ from: 0, to: 500, now: 125 })).toBe(25); expect(p({ from: 300, to: 0, now: 200 })).toBe(33); expect(p({ to: 10, now: 30 })).toBe(100); expect(p({})).toBeNull();
  });
  it('收入目標自動連到收支，年度未開始時不給假進度', () => {
    const g = mk('goals', { measure: 'number', unit: 'NT$', to: 90000, source: 'avg-income', period: '2027' }), d = db({ money: [mk('money', { amount: 135000, date: '2027-02-01' })] });
    expect(c.goalProgress(d, g, T)).toEqual({ pct: 50, why: '目前 NT$45,000，目標 NT$90,000' }); expect(c.goalProgress(d, g, '2026-12-25').pct).toBeNull();
  });
  it('自動進度往下平均，並能抵抗互相指向', () => {
    const a = mk('areas', {}), y = mk('goals', { areaId: a.id, period: '2027' }), q1 = mk('goals', { level: 'quarter', parentId: y.id, status: 'done' }), q2 = mk('goals', { level: 'quarter', parentId: y.id }), p = mk('projects', { goalId: q2.id });
    const d = db({ areas: [a], goals: [y, q1, q2], projects: [p], tasks: [mk('tasks', { projectId: p.id, status: 'done' }), mk('tasks', { projectId: p.id })] });
    expect(c.goalProgress(d, q2, T).pct).toBe(50); expect(c.goalProgress(d, y, T).pct).toBe(75); expect(c.areaProgress(d, a.id, 2027, T).pct).toBe(75);
    const l1 = mk('goals', { id: 'l1', parentId: 'l2' }), l2 = mk('goals', { id: 'l2', parentId: 'l1' });
    expect(() => c.goalProgress(db({ goals: [l1, l2] }), l1, T)).not.toThrow(); expect(c.goalChain(db({ goals: [l1, l2] }), 'l1')).toHaveLength(2);
  });
  it('任務能追溯到年度目標', () => {
    const y = mk('goals', { title: '年' }), m = mk('goals', { level: 'month', parentId: y.id, title: '月' }), p = mk('projects', { goalId: m.id }), t = mk('tasks', { projectId: p.id }), d = db({ goals: [y, m], projects: [p], tasks: [t] });
    expect(c.goalChain(d, c.goalIdOf(d, t)).map((g) => g.title)).toEqual(['年', '月']);
  });
});

describe('每週資源', () => {
  const mon = '2027-03-08';
  it('已投入加上未完成預估，超出才算超額', () => {
    const t1 = mk('tasks', { week: mon, est: 300, cat: 'side' }), t2 = mk('tasks', { week: mon, est: 240, cat: 'side', status: 'done' });
    const d = db({ tasks: [t1, t2], logs: [mk('logs', { date: T, min: 60, cat: 'side', taskId: t1.id }), mk('logs', { date: T, min: 270, cat: 'side', taskId: t2.id })] }, { weekPlan: { ...noHours(), side: 8 } });
    expect(c.weekLoad(d, mon).find((l) => l.cat === 'side')).toMatchObject({ plan: 480, used: 330, ahead: 240, load: 570, over: 90, free: 0 });
    expect(c.notices(d, T).map((x) => x.id)).toContain('over-side');
  });
  it('沒有設定計畫時不判定超額；當週設定優先於預設', () => {
    const t = mk('tasks', { week: mon, est: 300, cat: 'side' });
    expect(c.weekLoad(db({ tasks: [t] }), mon).every((l) => l.over === 0)).toBe(true);
    const d = db({ tasks: [t], weeks: [mk('weeks', { monday: mon, plan: { ...noHours(), side: 2 }, extra: { ...noHours(), side: 1 } })] }, { weekPlan: { ...noHours(), side: 20 } });
    expect(c.weekLoad(d, mon).find((l) => l.cat === 'side')).toMatchObject({ plan: 120, used: 60, over: 240 });
  });
  it('計畫超過醒著的時間會提醒', () => { const d = db({}, { weekPlan: { ...noHours(), job: 100, side: 20, rest: 1 } }); expect(c.weekSpace(d, mon)).toEqual({ planned: 121, awake: 112, open: -9 }); expect(c.notices(d, T).map((x) => x.id)).toContain('space'); });
  it('成長型專案上限', () => { const projects = [1, 2, 3, 4].map(() => mk('projects', { growth: true, status: 'active', updatedAt: Date.now() })); expect(c.notices(db({ projects }), T).some((x) => x.id === 'limit')).toBe(true); expect(c.notices(db({ projects: projects.slice(1) }), T).some((x) => x.id === 'limit')).toBe(false); });
});

describe('智慧排序', () => {
  const y = mk('goals', { period: '2027', title: '年度' }), m = mk('goals', { level: 'month', period: '2027-03', parentId: y.id, focus: true, title: '三月重點' });
  const pay = mk('tasks', { title: '請款', cat: 'side', due: '2027-03-11', money: 3, est: 20 }), grow = mk('tasks', { title: '提案', cat: 'side', goalId: m.id, lever: 3, est: 120 }), art = mk('tasks', { title: '寫腳本', cat: 'create', energy: 'high', lever: 2, est: 90 });
  const d = db({ goals: [y, m], tasks: [grow, art, pay] });
  it('三種模式會排出不同的第一順位', () => {
    expect(c.rank(d, T, 'survive')[0].task.title).toBe('請款'); expect(c.rank(d, T, 'grow')[0].task.title).toBe('提案');
    expect(c.rank({ ...d, meta: { ...d.meta, energy: 'high', energyDate: T } }, T, 'create')[0].task.title).toBe('寫腳本');
  });
  it('理由來自真實資料', () => { expect(c.rank(d, T, 'survive')[0].reasons.slice(0, 2)).toEqual(['財務影響高', '3/11 到期（明天）']); expect(c.rank(d, T, 'grow')[0].reasons).toContain('連到 3 月重點「三月重點」'); });
  it('被卡住、暫緩、暫停專案的任務不會出現，指定的排最前', () => {
    const p = mk('projects', { status: 'hold' }), a = mk('tasks', { title: 'A' }), b = mk('tasks', { title: 'B', deps: [a.id] }), e = mk('tasks', { title: 'C', projectId: p.id }), f = mk('tasks', { title: 'D', later: '2027-04-01' }), g = mk('tasks', { title: 'E', pin: T });
    const r = c.rank(db({ projects: [p], tasks: [a, b, e, f, g] }), T);
    expect(r.map((x) => x.task.title)).toEqual(['E', 'A']); expect(r[1].reasons).toEqual(['完成後有 1 件事能開始']); expect(r[1].parts.unlock).toBe(0.5);
  });
  it('權重全部為 0 也不會壞掉', () => { const z = Object.fromEntries(Object.keys(DEFAULT_WEIGHTS.grow).map((k) => [k, 0])) as typeof DEFAULT_WEIGHTS.grow; expect(c.rank({ ...d, meta: { ...d.meta, weights: { ...d.meta.weights, grow: z } } }, T, 'grow').every((r) => r.score === 0)).toBe(true); });
  it('可以先不做：不會挑到有期限或指定的任務', () => {
    const extra = [1, 2, 3, 4].map((i) => mk('tasks', { title: `雜事${i}` })), r = c.canWait(db({ goals: [y, m], tasks: [grow, art, pay, ...extra] }), T);
    expect(r).toHaveLength(3); expect(r.every((x) => x.task.title.startsWith('雜事'))).toBe(true); expect(r[0].why).toContain('沒有連到年度目標'); expect(c.canWait(d, T)).toEqual([]);
  });
});

describe('範本、備份與資料修復', () => {
  it('範本依開始與截止日縮放，沒有日期就不硬填', () => {
    const t = TEMPLATES[0]; expect(applyTemplate(t, '2027-03-01', '').due).toBe('2027-03-12'); expect(applyTemplate(t, '', '2027-03-12').start).toBe('2027-03-01');
    const s = applyTemplate(t, '2027-03-01', '2027-03-23'); expect(s.tasks[2].due).toBe('2027-03-11'); expect(s.milestones.at(-1)!.due).toBe('2027-03-23'); expect(applyTemplate(t, '', '').tasks.every((x) => x.due === '')).toBe(true);
    expect(applyTemplate(t, '2027-03-01', '2027-03-01').tasks.every((x) => x.due === '2027-03-01')).toBe(true);
  });
  it('備份完整往返', () => {
    const data = Object.fromEntries(KINDS.map((k) => [k, [make(k, (k === 'weeks' ? { monday: '2027-03-08' } : {}) as never)]])) as unknown as Parameters<typeof writeBackup>[0], r = readBackup(writeBackup(data));
    expect(r.data).toEqual(data); expect(r.warnings).toEqual([]); expect(r.total).toBe(KINDS.length);
  });
  it('拒絕別的檔案、較新版本與壞掉的資料', () => {
    expect(() => readBackup('{')).toThrow('JSON'); expect(() => readBackup('{"app":"other","data":{}}')).toThrow('不是 RERE OS'); expect(() => readBackup('{"app":"rere-os","schema":9,"data":{}}')).toThrow('較新');
    expect(readBackup(JSON.stringify({ app: 'rere-os', schema: 1, data: { tasks: [{ id: 'a/b' }, null, { id: 'ok', est: '30', status: '?', due: '明天', deps: 5 }] } })).data.tasks).toMatchObject([{ id: 'ok', est: 30, status: 'todo', due: '', deps: [] }]);
  });
  it('設定缺欄位時補預設值', () => { const m = hydrate('meta', { id: 'x', mode: '?', weights: { grow: { goal: 1 } }, quarterFocus: { '2027-Q1': 'a', bad: 'b' } })!; expect(m.id).toBe('main'); expect(m.mode).toBe('grow'); expect(m.weights.grow.goal).toBe(1); expect(m.weights.grow.lever).toBe(8); expect(m.quarterFocus).toEqual({ '2027-Q1': 'a' }); });
  it('CSV 不會被當成公式', () => { expect(toCsv([['=1+1', -5, 'a,b']])).toBe('\uFEFF\'=1+1,-5,"a,b"'); });
});

it('範本任務有先後關係：只推薦目前能做的那一步', () => {
  for (const tpl of TEMPLATES) {
    const { tasks } = applyTemplate(tpl, '2027-01-04', '');
    const ids = tasks.map((t) => t.id);
    expect(new Set(ids).size).toBe(tpl.steps.length);
    tasks.forEach((t, i) => t.deps!.forEach((x) => expect(ids.indexOf(x)).toBeLessThan(i)));
    expect(tasks.filter((t) => !t.deps!.length)).toHaveLength(1);
  }
});

it('剛開始使用時不亂提醒：新目標不算冷落，計畫沒寫完不催休息', () => {
  const at = (s: string) => new Date(`${s}T12:00:00`).getTime(), area = mk('areas', { name: '健康' });
  const goals = (created: string) => [mk('goals', { areaId: area.id, createdAt: at(created) })];
  expect(c.neglected(db({ areas: [area], goals: goals('2027-03-01') }), T)).toEqual([]);
  expect(c.neglected(db({ areas: [area], goals: goals('2027-01-01') }), T)).toHaveLength(1);
  const ids = (plan: object) => c.notices(db({}, { weekPlan: { ...noHours(), ...plan } }), T).map((x) => x.id);
  expect(ids({ side: 8 })).not.toContain('rest'); expect(ids({ job: 40, side: 8, move: 2 })).toContain('rest'); expect(ids({ job: 40, side: 8, rest: 7 })).not.toContain('rest');
});
