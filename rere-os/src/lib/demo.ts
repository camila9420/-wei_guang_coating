// 示範資料：全部虛構，編號以 demo 開頭。只有使用者按下載入才會出現，不會覆蓋使用者自己寫的年度核心。
import type { DocMap, Kind } from './model.ts';
import { DEFAULT_AREAS, KINDS } from './model.ts';
import { make, noHours } from './blank.ts';
import { store } from './store.ts';
import { addDays, mondayOf, monthOf, quarterOf, today } from './util.ts';

export const isDemo = (id: string) => id.startsWith('demo');
export const demoCount = () => KINDS.reduce((n, k) => n + store.all(k).filter((d) => isDemo(d.id)).length, 0);

export async function loadDemo() {
  const d = today(), mon = mondayOf(d), y = +d.slice(0, 4), q = quarterOf(d), m = monthOf(d), t0 = Date.now(), rows: { kind: Kind; doc: DocMap[Kind] }[] = [];
  let n = 0;
  const add = <K extends Kind>(kind: K, id: string, p: Partial<DocMap[K]>) => { const doc = make(kind, { ...p, id: `demo-${id}`, createdAt: t0 - (kind === 'goals' ? 60 * 864e5 : 1e6) + n++ } as Partial<DocMap[K]>); rows.push({ kind, doc }); return doc.id; };
  const mine = [...store.all('areas')].sort((a, b) => a.order - b.order);
  const vision = ['作品與服務能幫到人，也養得起自己', '有一筆讓人安心的存款', '每天睡得好，身體有力氣', '有彼此理解的相處時間', '每一季學會一件用得上的事', '持續做出自己喜歡的作品', '一年有兩次真正的旅行', '每個月好好見一次重要的人'];
  const area = DEFAULT_AREAS.map((name, order) => mine[order]?.id ?? (mine.length ? mine[0].id : add('areas', `area${order}`, { name, order, vision: vision[order] })));
  const g = (id: string, a: number, level: 'year' | 'quarter' | 'month', title: string, p: Partial<DocMap['goals']> = {}) => add('goals', `g${id}`, { areaId: area[a], level, title, period: level === 'year' ? String(y) : level === 'quarter' ? q : m, ...p });
  const g1 = g('1', 0, 'year', '示範｜讓代製服務穩定接案'), g2 = g('2', 1, 'year', '示範｜存到 12 萬元安全存款', { measure: 'number', unit: 'NT$', to: 120000, now: 46000 }), g3 = g('3', 5, 'year', '示範｜完成 12 集原創節目'), g4 = g('4', 2, 'year', '示範｜每週運動兩次', { measure: 'manual', percent: 45 });
  g('5', 6, 'year', '示範｜安排兩次長假', { measure: 'number', unit: '次', to: 2, now: 1 });
  const q1 = g('1q', 0, 'quarter', '示範｜簽下兩個長期合作', { parentId: g1 }), q3 = g('3q', 5, 'quarter', '示範｜上架四集', { parentId: g3 });
  const m1 = g('1m', 0, 'month', '示範｜送出三份提案', { parentId: q1, focus: true }), m3 = g('3m', 5, 'month', '示範｜完成第 9 集', { parentId: q3, focus: true });
  g('2m', 1, 'month', '示範｜存下 8,000 元', { parentId: g2, focus: true, measure: 'number', unit: 'NT$', to: 8000, now: 5000 });
  const br = (id: string, name: string, p: Partial<DocMap['brands']>) => add('brands', `b${id}`, { name: `示範｜${name}`, order: 90 + n, ...p });
  const b1 = br('1', '海風聲音工作室', { stage: '開始營收', position: '替小店家製作有溫度的節目', audience: '重視品牌故事的小店家', potential: 8, yearTarget: 240000, next: '把報價整理成三種方案' }), b2 = br('2', '島上夜話', { type: 'personal', stage: '建立品牌', position: '睡前聽的原創節目', potential: 7, next: '固定每兩週上架一集' });
  br('3', '白天的工作', { type: 'job', stage: '穩定營運', hasEstimate: true, estIncome: 36000, potential: 3 }); br('4', '週末手作課', { stage: '孵化', hasEstimate: true, estIncome: 2000, estCost: 3500, potential: 5 });
  const ms = (id: string, title: string, due: string, done = false) => ({ id: `demo-ms${id}`, title, due, done });
  const p1 = add('projects', 'p1', { name: '示範｜咖啡店 Podcast 三集代製', brandId: b1, goalId: m1, status: 'active', growth: true, cat: 'side', client: '示範咖啡', start: addDays(d, -20), due: addDays(d, 12), milestones: [ms('1', '第一集交付', addDays(d, -6), true), ms('2', '全部交付', addDays(d, 12))], notes: '內容皆為虛構，方便熟悉操作。' });
  const p2 = add('projects', 'p2', { name: '示範｜島上夜話第 9 集', brandId: b2, goalId: m3, status: 'active', cat: 'create', start: addDays(d, -5), due: addDays(d, 6), milestones: [ms('3', '錄音完成', addDays(d, 2)), ms('4', '上線', addDays(d, 6))] });
  const p3 = add('projects', 'p3', { name: '示範｜手作課試辦', status: 'idea', growth: true, brandId: 'demo-b4' });
  const t = (id: string, title: string, p: Partial<DocMap['tasks']>) => add('tasks', `t${id}`, { title, ...p });
  t('1', '寫訪綱初稿', { projectId: p1, status: 'done', doneAt: addDays(d, -9), est: 90, lever: 1 }); t('2', '剪完第一集', { projectId: p1, status: 'done', doneAt: addDays(d, -6), est: 180, lever: 2 });
  const t3 = t('3', '剪輯第二集', { projectId: p1, due: addDays(d, 2), week: mon, est: 180, energy: 'mid', money: 3 }); t('4', '交付第二集並請款', { projectId: p1, due: addDays(d, 3), est: 30, energy: 'low', money: 3, deps: [t3] }); t('5', '寫出三種方案的報價單', { projectId: p1, due: addDays(d, 8), est: 90, energy: 'high', money: 2, lever: 3 });
  t('6', '決定第 9 集主題', { projectId: p2, status: 'done', doneAt: addDays(d, -3), est: 45, lever: 2 }); t('7', '錄第 9 集', { projectId: p2, due: addDays(d, 2), week: mon, day: d, at: '20:00', est: 120, energy: 'high', lever: 2 }); t('8', '寫節目說明', { projectId: p2, due: addDays(d, 5), est: 40, energy: 'low' });
  t('9', '列出手作課的成本', { projectId: p3, est: 45, energy: 'mid' }); t('10', '示範｜散步四十分鐘', { goalId: g4, cat: 'move', week: mon, est: 40, energy: 'low' }); t('11', '示範｜整理舊照片', { cat: 'solo', est: 60, energy: 'low' });
  const log = (id: string, date: string, min: number, cat: DocMap['logs']['cat'], p: Partial<DocMap['logs']> = {}) => add('logs', `l${id}`, { date, min, cat, note: '示範工時', ...p });
  log('1', addDays(d, -9), 100, 'side', { taskId: 'demo-t1', projectId: p1, brandId: b1 }); log('2', addDays(d, -6), 210, 'side', { taskId: 'demo-t2', projectId: p1, brandId: b1 }); log('3', addDays(d, -3), 50, 'create', { taskId: 'demo-t6', projectId: p2, brandId: b2 }); log('4', mon, 120, 'side', { projectId: p1, brandId: b1 }); log('5', addDays(d, -30), 360, 'side', { brandId: b1 }); log('6', addDays(d, -40), 420, 'create', { brandId: b2 });
  const cash = (id: string, p: Partial<DocMap['money']>) => add('money', `c${id}`, { scope: 'biz', ...p });
  cash('1', { amount: 18000, date: addDays(d, -20), who: '示範咖啡', note: '示範｜訂金', projectId: p1, brandId: b1 }); cash('2', { amount: 27000, date: addDays(d, 12), settled: false, who: '示範咖啡', note: '示範｜尾款', projectId: p1, brandId: b1 }); cash('3', { dir: 'out', amount: 2400, date: addDays(d, -10), note: '示範｜錄音室', projectId: p1, brandId: b1 }); cash('4', { dir: 'out', amount: 1200, date: addDays(d, -15), note: '示範｜節目配樂授權', brandId: b2 }); cash('5', { amount: 24000, date: addDays(d, -45), note: '示範｜品牌錄音', brandId: b1 });
  const plan = { job: 40, side: 8, create: 4, learn: 2, move: 3, family: 5, love: 6, solo: 5, rest: 14 };
  for (let i = 7; i >= 0; i--) { const monday = addDays(mon, -7 * i); if (store.all('weeks').some((w) => w.monday === monday)) continue; add('weeks', `w${i}`, { monday, plan, extra: { ...noHours(), job: i ? 40 + (i % 3) : 32, side: i > 1 ? 5 + (i % 4) : 0, create: i ? i % 3 : 0, move: i ? i % 3 : 1, family: 3 + (i % 3), love: 4 + (i % 2), solo: 3, rest: i ? 9 + (i % 4) : 6 } }); }
  add('inbox', 'i1', { type: 'idea', text: '示範｜把聽眾來信做成一集特別節目' }); add('inbox', 'i2', { type: 'deal', text: '示範｜書店老闆想聊週年活動主持' }); add('inbox', 'i3', { type: 'out', text: '示範｜備用麥克風線', amount: 450, date: d });
  if (!store.meta().star) store.setMeta({ year: y, star: '示範｜把日子過成自己喜歡的樣子', starNote: '工作養得起生活，生活也養得起創作', quarterFocus: { ...store.meta().quarterFocus, [q]: '先把服務穩定下來，再開新的計畫' }, demo: true });
  await store.bulk(rows);
}

/** 只移除示範資料。你自己加在示範專案或領域底下的內容會留下來。 */
export async function removeDemo() {
  const keep = new Set(store.all('goals').filter((g) => !isDemo(g.id)).map((g) => g.areaId));
  for (const g of store.all('goals')) if (!isDemo(g.id) && isDemo(g.parentId)) store.patch('goals', g.id, { parentId: '' });
  for (const kind of ['tasks', 'logs', 'money'] as const) for (const x of store.all(kind)) {
    if (isDemo(x.id)) continue;
    if (isDemo(x.projectId)) store.patch(kind, x.id, { projectId: '' });
    if (kind === 'tasks') { const t = x as DocMap['tasks']; if (isDemo(t.goalId)) store.patch('tasks', t.id, { goalId: '' }); } else if (isDemo((x as DocMap['logs']).brandId)) store.patch(kind, x.id, { brandId: '' });
  }
  for (const p of store.all('projects')) if (!isDemo(p.id)) { if (isDemo(p.brandId)) store.patch('projects', p.id, { brandId: '' }); if (isDemo(p.goalId)) store.patch('projects', p.id, { goalId: '' }); }
  store.remove(KINDS.flatMap((kind) => store.all(kind).filter((x) => isDemo(x.id) && !(kind === 'areas' && keep.has(x.id))).map((x) => ({ kind, id: x.id }))));
  const m = store.meta();
  if (m.demo) store.setMeta({ star: m.star.startsWith('示範') ? '' : m.star, starNote: m.star.startsWith('示範') ? '' : m.starNote, quarterFocus: Object.fromEntries(Object.entries(m.quarterFocus).filter(([, v]) => v !== '先把服務穩定下來，再開新的計畫')), demo: false });
  if (isDemo(m.timerTask)) store.setMeta({ timerTask: '', timerStart: 0 });
  await store.settle();
}
