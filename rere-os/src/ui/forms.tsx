import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Goal, GoalLevel, InboxType, Kind, Milestone, Money, Project, Task } from '../lib/model.ts';
import { CATS, DEFAULT_AREAS, GOAL_LEVEL, INBOX_TYPES, PROJECT_STATUS, SOURCES, TASK_STATUS } from '../lib/model.ts';
import { store, useData } from '../lib/store.ts';
import { focusOf } from '../lib/calc.ts';
import { applyTemplate, TEMPLATES } from '../lib/templates.ts';
import { byText, dateLabel, mondayOf, monthsOf, newId, nt, parseNum, periodLabel, quartersOf, today } from '../lib/util.ts';
import { addLog, guardLimit, inboxToMoney, inboxToTask, removeWithUndo, settleInbox } from './actions.ts';
import { brandOptions, Chain, goalOptions, projectOptions } from './bits.tsx';
import { Btn, Check, closeDialog, Dialog, Field, go, Input, ManualCopy, Num, openDialog, Select, toast, useDraft, useUi, type Page } from './kit.tsx';

export function DialogHost() {
  const { dialog: g } = useUi();
  if (!g) return null;
  const p = g.props as Record<string, string>, key = `${g.name}-${p.id ?? ''}`;
  switch (g.name) {
    case 'capture': return <Capture key={key} type={p.type as InboxType} />;
    case 'search': return <SearchAll key={key} />;
    case 'task': return <TaskForm key={key} id={p.id} preset={g.props as Partial<Task>} inboxId={p.inboxId} />;
    case 'goal': return <GoalForm key={key} id={p.id} preset={g.props as Partial<Goal>} />;
    case 'split': return <Split key={key} id={p.id} />;
    case 'project': return <ProjectForm key={key} id={p.id} preset={g.props as Partial<Project>} inboxId={p.inboxId} />;
    case 'money': return <MoneyForm key={key} id={p.id} preset={g.props as Partial<Money>} inboxId={p.inboxId} />;
    case 'log': return <LogForm key={key} id={p.id} taskId={p.taskId} date={p.date} hint={p.note} min={Number(p.min) || 0} />;
    case 'brand': return <BrandForm key={key} />;
    case 'star': return <StarForm key={key} />;
    case 'more': return <More key={key} />;
    case 'manualCopy': return <ManualCopy key={key} text={p.text} what={p.what} />;
    default: return null;
  }
}

function More() {
  const items: [Page, string, string][] = [['brands', '事業版圖', '品牌、獲利與潛力'], ['inbox', '收件匣', '還沒整理的靈感與待辦'], ['ledger', '收支', '收入、支出與待收款'], ['data', '設定與備份', '匯出、匯入與規則']];
  return <Dialog title="更多"><nav className="more">{items.map(([p, t, s]) => <button type="button" key={p} onClick={() => { closeDialog(); go(p); }}><strong>{t}</strong><small>{s}</small></button>)}</nav></Dialog>;
}

// ── 快速收集：先記下來，之後再分類 ──
function Capture({ type }: { type?: InboxType }) {
  const [v, set, dirty] = useDraft('capture', () => ({ type: type ?? ('todo' as InboxType), text: '', amount: '' }));
  const [err, setErr] = useState(''), [n, setN] = useState(0), money = v.type === 'in' || v.type === 'out';
  const save = () => {
    const amount = money ? parseNum(v.amount) : 0;
    if (!v.text.trim() && !(money && amount > 0)) { setErr('先寫一點內容再存。'); return; }
    if (Number.isNaN(amount) || amount < 0) { setErr('金額請填 0 以上的數字。'); return; }
    store.add('inbox', { type: v.type, text: v.text.trim() || (v.type === 'in' ? '收入' : '支出'), amount, date: money ? today() : '' });
    set({ text: '', amount: '' }); setErr(''); setN((x) => x + 1);
    document.getElementById('cap-text')?.focus();
  };
  return (
    <Dialog title="快速收集" onSubmit={save} submit="存進收件匣" dirty={dirty && !!v.text.trim()} foot={n > 0 ? <p className="muted" role="status">已存 {n} 筆，可以繼續寫。</p> : undefined}>
      <Field label="記下什麼" htmlFor="cap-text"><textarea id="cap-text" rows={3} data-focus value={v.text} onChange={(e) => set({ text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} placeholder="一句話就夠" /></Field>
      <div className="chips" role="group" aria-label="類型">{INBOX_TYPES.map((t) => <button type="button" key={t.id} aria-pressed={v.type === t.id} onClick={() => set({ type: t.id })}>{t.label}</button>)}</div>
      {money && <Field label="金額（新台幣）" htmlFor="cap-amount"><Input id="cap-amount" inputMode="decimal" value={v.amount} onChange={(amount) => set({ amount })} /></Field>}
      {err && <p className="bad" role="alert">{err}</p>}
    </Dialog>
  );
}

// ── 全域搜尋 ──
interface Hit { kind: Kind; id: string; title: string; sub: string; open: () => void }
function SearchAll() {
  const d = useData(), [q, setQ] = useState('');
  const hits = useMemo<Hit[]>(() => {
    if (!q.trim()) return [];
    const m = byText(q), out: Hit[] = [], jump = (p: Page, id?: string) => () => { closeDialog(); go(p, id); }, edit = (name: string, id: string) => () => openDialog(name, { id });
    for (const x of d.brands) if (m(x.name, x.position, x.audience, x.offers, x.next, x.model, x.growth, x.edge, x.sources)) out.push({ kind: 'brands', id: x.id, title: x.name, sub: '事業', open: jump('brand', x.id) });
    for (const x of d.projects) if (m(x.name, x.notes, x.client, ...x.milestones.map((y) => y.title), ...x.links.map((y) => y.label), x.went, x.hard, x.learned, x.after)) out.push({ kind: 'projects', id: x.id, title: x.name, sub: '專案', open: jump('project', x.id) });
    for (const x of d.areas) if (m(x.name, x.vision, x.metric, x.resources, x.obstacles, ...x.reviews.map((y) => y.text))) out.push({ kind: 'areas', id: x.id, title: x.name, sub: '領域', open: jump('area', x.id) });
    for (const x of d.goals) if (m(x.title, x.note, x.resources, x.obstacles)) out.push({ kind: 'goals', id: x.id, title: x.title, sub: `${GOAL_LEVEL[x.level]}，${periodLabel(x.period)}`, open: edit('goal', x.id) });
    for (const x of d.tasks) if (m(x.title, x.note, ...x.subs.map((y) => y.title))) out.push({ kind: 'tasks', id: x.id, title: x.title, sub: x.status === 'done' ? '任務，已完成' : '任務', open: edit('task', x.id) });
    for (const x of d.inbox) if (x.state !== 'done' && m(x.text)) out.push({ kind: 'inbox', id: x.id, title: x.text, sub: INBOX_TYPES.find((t) => t.id === x.type)!.label, open: jump('inbox') });
    for (const x of d.money) if (m(x.who, x.note)) out.push({ kind: 'money', id: x.id, title: x.who || x.note, sub: `${x.dir === 'in' ? '收入' : '支出'} ${nt(x.amount)}`, open: edit('money', x.id) });
    for (const w of d.weeks) for (const x of w.people) if (m(x.name, x.need)) out.push({ kind: 'weeks', id: `${w.id}-${x.id}`, title: x.name, sub: `人脈，${x.need || dateLabel(w.monday)}`, open: jump('week') });
    return out;
  }, [q, d]);
  return (
    <Dialog title="搜尋" wide>
      <div className="search"><input id="find" type="search" data-focus aria-label="搜尋全部資料" placeholder="事業、專案、任務、目標、靈感、收支" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {q.trim() && !hits.length && <p className="muted">沒有找到「{q}」。</p>}
      <ul className="hits">{hits.slice(0, 60).map((h) => <li key={h.kind + h.id}><button type="button" onClick={h.open}><span>{h.title || '未命名'}</span><small>{h.sub}</small></button></li>)}</ul>
      {hits.length > 60 && <p className="muted">共 {hits.length} 筆，顯示前 60 筆。多打幾個字可以縮小範圍。</p>}
    </Dialog>
  );
}

// ── 年度核心 ──
function StarForm() {
  const m = store.meta(), [v, set, dirty] = useDraft('star', () => ({ year: String(m.star || m.year > new Date().getFullYear() ? m.year : new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0)), star: m.star, note: m.starNote })), [err, setErr] = useState('');
  const save = () => {
    const y = Number(v.year);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) { setErr('年度請填四位數西元年。'); return; }
    if (!v.star.trim()) { setErr('請寫下年度核心目標，一句話就好。'); return; }
    if (!store.all('areas').length) DEFAULT_AREAS.forEach((name, order) => store.add('areas', { name, order }));
    store.setMeta({ year: y, star: v.star.trim(), starNote: v.note.trim() }); closeDialog();
    toast(y === m.year ? '已儲存年度核心' : `已切換到 ${y} 年度`);
  };
  return (
    <Dialog title="年度核心目標" onSubmit={save} dirty={dirty}>
      <Field label="年度" htmlFor="st-year" hint="換成新的一年時，領域會保留，舊年度的目標也不會刪除，改回來就看得到"><Input id="st-year" inputMode="numeric" value={v.year} onChange={(year) => set({ year })} /></Field>
      <Field label="一句話寫下這一年" htmlFor="st-star"><Input id="st-star" autoFocus value={v.star} onChange={(star) => set({ star })} /></Field>
      <Field label="對你來說，這代表什麼" htmlFor="st-note" hint="第一行會顯示在九宮格中央"><textarea id="st-note" rows={5} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
      {err && <p className="bad" role="alert">{err}</p>}
    </Dialog>
  );
}

// ── 目標 ──
const periodOptions = (level: GoalLevel, year: number) => (level === 'year' ? [String(year)] : level === 'quarter' ? quartersOf(year) : quartersOf(year).flatMap(monthsOf)).map((p) => ({ value: p, label: periodLabel(p) }));
function GoalForm({ id, preset }: { id?: string; preset: Partial<Goal> }) {
  const d = useData(), old = id ? store.get('goals', id) : undefined, f = focusOf(today(), d.meta.year), level0 = old?.level ?? preset.level ?? 'year', year = old ? +old.period.slice(0, 4) || d.meta.year : d.meta.year;
  const [v, set, dirty] = useDraft('goal', () => {
    const g: Partial<Goal> = old ?? preset;
    return { title: g.title ?? '', areaId: g.areaId ?? '', parentId: g.parentId ?? '', level: level0, period: g.period || (level0 === 'year' ? String(year) : level0 === 'quarter' ? f.quarter : f.month), status: g.status ?? 'active', focus: g.focus ?? false, measure: g.measure ?? 'auto', unit: g.unit ?? '', from: g.from ?? 0, to: g.to ?? 0, now: g.now ?? 0, source: g.source ?? 'typed', percent: g.percent ?? 0, resources: g.resources ?? '', obstacles: g.obstacles ?? '', note: g.note ?? '' };
  });
  const [err, setErr] = useState('');
  const up: GoalLevel | null = v.level === 'month' ? 'quarter' : v.level === 'quarter' ? 'year' : null;
  const parents = d.goals.filter((g) => g.id !== id && g.status !== 'dropped' && g.period.startsWith(String(year)) && (g.level === up || (v.level === 'month' && g.level === 'year')) && (!v.areaId || g.areaId === v.areaId));
  const save = () => {
    if (!v.title.trim()) { setErr('請寫下目標名稱。'); return; }
    const parent = store.get('goals', v.parentId), areaId = parent?.areaId ?? v.areaId;
    if (!areaId) { setErr('請選擇所屬領域。'); return; }
    if (v.measure === 'number' && v.from === v.to) { setErr('起點和目標數字相同，沒辦法計算進度。'); return; }
    if (v.focus && v.level === 'month' && d.goals.filter((g) => g.id !== id && g.level === 'month' && g.period === v.period && g.focus && g.status === 'active').length >= 3) { setErr(`${periodLabel(v.period)}已經有三個重點。先取消其中一個，再加入這個。`); return; }
    const doc = { ...v, title: v.title.trim(), areaId, parentId: up ? v.parentId : '', focus: v.level === 'month' && v.focus };
    if (id) store.patch('goals', id, doc); else store.add('goals', doc);
    closeDialog();
  };
  return (
    <Dialog title={old ? '編輯目標' : `新增${GOAL_LEVEL[v.level]}`} onSubmit={save} dirty={dirty} wide foot={old && <Btn kind="text" onClick={() => removeWithUndo('goals', old.id, old.title, closeDialog)}>刪除</Btn>}>
      <div className="form">
        <Field label="目標" htmlFor="go-title" wide><Input id="go-title" autoFocus={!old} value={v.title} onChange={(title) => set({ title })} /></Field>
        <Field label="層級" htmlFor="go-level"><Select id="go-level" value={v.level} onChange={(x) => { const level = x as GoalLevel; set({ level, parentId: '', period: level === 'year' ? String(year) : level === 'quarter' ? (f.quarter.startsWith(String(year)) ? f.quarter : `${year}-Q1`) : f.month.startsWith(String(year)) ? f.month : `${year}-01` }); }} options={(['year', 'quarter', 'month'] as const).map((x) => ({ value: x, label: GOAL_LEVEL[x] }))} /></Field>
        <Field label="期間" htmlFor="go-period"><Select id="go-period" value={v.period} onChange={(period) => set({ period })} options={periodOptions(v.level, year)} /></Field>
        <Field label="領域" htmlFor="go-area"><Select id="go-area" value={v.areaId} onChange={(areaId) => set({ areaId, parentId: '' })} options={[{ value: '', label: '請選擇' }, ...[...d.areas].sort((a, b) => a.order - b.order).map((a) => ({ value: a.id, label: a.name }))]} /></Field>
        {up && <Field label="往上連到" htmlFor="go-parent"><Select id="go-parent" value={v.parentId} onChange={(parentId) => set({ parentId, areaId: store.get('goals', parentId)?.areaId ?? v.areaId })} options={[{ value: '', label: '還沒連結' }, ...parents.map((g) => ({ value: g.id, label: `${GOAL_LEVEL[g.level]}｜${g.title}` }))]} /></Field>}
        <Field label="怎麼看進度" htmlFor="go-measure"><Select id="go-measure" value={v.measure} onChange={(x) => set({ measure: x as Goal['measure'] })} options={[{ value: 'auto', label: '依下層目標、專案與任務計算' }, { value: 'number', label: '用數字衡量' }, { value: 'manual', label: '我自己估百分比' }]} /></Field>
        {v.measure === 'manual' && <Field label={`目前進度 ${v.percent}%`} htmlFor="go-pct"><input id="go-pct" type="range" min={0} max={100} step={5} value={v.percent} onChange={(e) => set({ percent: +e.target.value })} /></Field>}
        {v.measure === 'number' && <>
          <Field label="數字從哪裡來" htmlFor="go-source"><Select id="go-source" value={v.source} onChange={(x) => set({ source: x as Goal['source'], ...(x !== 'typed' ? { unit: 'NT$', from: 0 } : {}) })} options={SOURCES} /></Field>
          {v.source === 'typed' && <Field label="單位" htmlFor="go-unit" hint="金額請填 NT$"><Input id="go-unit" value={v.unit} onChange={(unit) => set({ unit })} placeholder="NT$、次、本" /></Field>}
          <Field label="起點" htmlFor="go-from"><Num id="go-from" value={v.from} onChange={(from) => set({ from })} placeholder="0" /></Field>
          <Field label="目標" htmlFor="go-to"><Num id="go-to" value={v.to} onChange={(to) => set({ to })} placeholder="0" /></Field>
          {v.source === 'typed' && <Field label="目前" htmlFor="go-now"><Num id="go-now" value={v.now} onChange={(now) => set({ now })} placeholder="0" /></Field>}
        </>}
        {v.level === 'month' && <div className="field wide"><Check id="go-focus" checked={v.focus} onChange={(focus) => set({ focus })}>放進這個月的三大重點</Check></div>}
        {old && <Field label="狀態" htmlFor="go-status"><Select id="go-status" value={v.status} onChange={(x) => set({ status: x as Goal['status'] })} options={[{ value: 'active', label: '進行中' }, { value: 'done', label: '已完成' }, { value: 'dropped', label: '不做了' }]} /></Field>}
      </div>
      <details className="extra"><summary>資源、阻礙與備註</summary><div className="form">
        <Field label="需要的資源" htmlFor="go-res" wide><textarea id="go-res" rows={2} value={v.resources} onChange={(e) => set({ resources: e.target.value })} /></Field>
        <Field label="可能的阻礙" htmlFor="go-obs" wide><textarea id="go-obs" rows={2} value={v.obstacles} onChange={(e) => set({ obstacles: e.target.value })} /></Field>
        <Field label="備註" htmlFor="go-note" wide><textarea id="go-note" rows={2} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
      </div></details>
      {err && <p className="bad" role="alert">{err}</p>}
    </Dialog>
  );
}
/** 一次把目標拆成四季或三個月，只建立有填的。 */
function Split({ id }: { id: string }) {
  const d = useData(), g = store.get('goals', id), slots = !g ? [] : g.level === 'year' ? quartersOf(+g.period) : monthsOf(g.period), kid: GoalLevel = g?.level === 'year' ? 'quarter' : 'month';
  const [v, set, dirty] = useDraft('split', () => Object.fromEntries(slots.map((s) => [s, ''])) as Record<string, string>), [err, setErr] = useState('');
  if (!g) return null;
  const save = () => {
    const rows = slots.filter((s) => v[s]?.trim());
    if (!rows.length) { setErr('至少填一格，其他之後再補也可以。'); return; }
    rows.forEach((s) => store.add('goals', { title: v[s].trim(), areaId: g.areaId, parentId: g.id, level: kid, period: s }));
    if (g.measure === 'manual') store.patch('goals', g.id, { measure: 'auto' });
    closeDialog(); toast(`已建立 ${rows.length} 個${GOAL_LEVEL[kid]}`);
  };
  return <Dialog title={`把「${g.title}」拆成${GOAL_LEVEL[kid]}`} onSubmit={save} submit="建立" dirty={dirty}>
    <p className="muted">寫下每個階段結束時，你希望已經發生的事。只填想得到的就好。</p>
    {slots.map((s) => { const have = d.goals.filter((x) => x.parentId === g.id && x.period === s); return <Field key={s} label={periodLabel(s)} htmlFor={`sp-${s}`} hint={have.length ? `已有：${have.map((x) => x.title).join('、')}` : undefined}><Input id={`sp-${s}`} value={v[s] ?? ''} onChange={(x) => set({ [s]: x })} /></Field>; })}
    {err && <p className="bad" role="alert">{err}</p>}
  </Dialog>;
}

// ── 事業 ──
function BrandForm() {
  const [v, set, dirty] = useDraft('brand', () => ({ name: '', type: 'own', position: '' })), [err, setErr] = useState('');
  const save = () => { if (!v.name.trim()) { setErr('請填事業或品牌名稱。'); return; } const b = store.add('brands', { ...v, type: v.type as 'own', name: v.name.trim(), order: store.all('brands').length }); closeDialog(); go('brand', b.id); };
  return <Dialog title="新增事業" onSubmit={save} submit="建立" dirty={dirty}>
    <Field label="名稱" htmlFor="br-name"><Input id="br-name" autoFocus value={v.name} onChange={(name) => set({ name })} /></Field>
    <Field label="類型" htmlFor="br-type"><Select id="br-type" value={v.type} onChange={(type) => set({ type })} options={BRAND_TYPES} /></Field>
    <Field label="一句話定位" htmlFor="br-pos" hint="還沒想清楚可以先空著"><Input id="br-pos" value={v.position} onChange={(position) => set({ position })} /></Field>
    {err && <p className="bad" role="alert">{err}</p>}
  </Dialog>;
}
export const BRAND_TYPES = [{ value: 'own', label: '自己的事業或品牌' }, { value: 'job', label: '正職' }, { value: 'personal', label: '個人創作' }];

// ── 專案 ──
function ProjectForm({ id, preset, inboxId }: { id?: string; preset: Partial<Project>; inboxId?: string }) {
  const d = useData(), old = id ? store.get('projects', id) : undefined, [err, setErr] = useState('');
  const [v, set, dirty] = useDraft('project', () => { const p: Partial<Project> = old ?? preset; return { name: p.name ?? '', template: p.template ?? '', brandId: p.brandId ?? '', goalId: p.goalId ?? '', status: p.status ?? 'idea', growth: p.growth ?? false, cat: p.cat ?? 'side', client: p.client ?? '', start: p.start ?? '', due: p.due ?? '', budget: p.budget ?? 0, notes: p.notes ?? '' }; });
  const pickTpl = (template: string) => { const t = TEMPLATES.find((x) => x.id === template); set({ template, ...(t ? { cat: t.cat, growth: t.growth } : {}) }); };
  const save = () => {
    if (!v.name.trim()) { setErr('請填專案名稱。'); return; }
    if (v.start && v.due && v.start > v.due) { setErr('截止日早於開始日，請再確認。'); return; }
    const write = () => {
      const base = { ...v, name: v.name.trim() };
      if (old) { store.patch('projects', old.id, base); closeDialog(); return; }
      const tpl = TEMPLATES.find((t) => t.id === v.template), plan = tpl && applyTemplate(tpl, v.start, v.due);
      const p = store.add('projects', { ...base, ...(plan ? { milestones: plan.milestones, start: plan.start, due: plan.due } : {}) });
      plan?.tasks.forEach((t, i) => store.add('tasks', { ...t, projectId: p.id, createdAt: Date.now() + i }));
      if (inboxId) settleInbox(inboxId, 'projects', p.id);
      closeDialog(); go('project', p.id); toast(plan ? `已建立專案與 ${plan.tasks.length} 件任務` : '已建立專案');
    };
    guardLimit(old?.id ?? '', v.growth && v.status === 'active' && !(old?.growth && old.status === 'active'), write);
  };
  return (
    <Dialog title={old ? '編輯專案' : '新增專案'} onSubmit={save} submit={old ? '儲存' : '建立'} dirty={dirty} wide foot={old && <Btn kind="text" onClick={() => removeWithUndo('projects', old.id, old.name, () => { closeDialog(); go('projects'); })}>刪除</Btn>}>
      <div className="form">
        <Field label="專案名稱" htmlFor="pj-name" wide><Input id="pj-name" autoFocus={!old} value={v.name} onChange={(name) => set({ name })} /></Field>
        {!old && <Field label="範本" htmlFor="pj-tpl" hint={v.template ? `會帶入 ${TEMPLATES.find((t) => t.id === v.template)?.steps.length} 件任務與里程碑，都可以修改` : '會帶入常見步驟與預估時數'}><Select id="pj-tpl" value={v.template} onChange={pickTpl} options={[{ value: '', label: '空白專案' }, ...TEMPLATES.map((t) => ({ value: t.id, label: t.label }))]} /></Field>}
        <Field label="狀態" htmlFor="pj-status"><Select id="pj-status" value={v.status} onChange={(x) => set({ status: x as Project['status'] })} options={PROJECT_STATUS.map((s) => ({ value: s.id, label: s.label }))} /></Field>
        <Field label="所屬事業" htmlFor="pj-brand"><Select id="pj-brand" value={v.brandId} onChange={(brandId) => set({ brandId })} options={brandOptions(d)} /></Field>
        <Field label="支持哪個目標" htmlFor="pj-goal"><Select id="pj-goal" value={v.goalId} onChange={(goalId) => set({ goalId })} options={goalOptions(d, '不連結目標', v.goalId)} /></Field>
        <Field label="開始" htmlFor="pj-start"><Input id="pj-start" type="date" value={v.start} onChange={(start) => set({ start })} /></Field>
        <Field label="截止" htmlFor="pj-due"><Input id="pj-due" type="date" value={v.due} onChange={(due) => set({ due })} /></Field>
        <Field label="使用哪種時間" htmlFor="pj-cat"><Select id="pj-cat" value={v.cat} onChange={(x) => set({ cat: x as Project['cat'] })} options={CATS.map((c) => ({ value: c.id, label: c.label }))} /></Field>
        <Field label="客戶或合作對象" htmlFor="pj-client"><Input id="pj-client" value={v.client} onChange={(client) => set({ client })} /></Field>
        <Field label="成本預算（新台幣）" htmlFor="pj-budget"><Num id="pj-budget" value={v.budget} onChange={(budget) => set({ budget })} placeholder="沒有預算可空白" /></Field>
        <div className="field wide"><Check id="pj-growth" checked={v.growth} onChange={(growth) => set({ growth })}>這是重要的成長型專案（計入同時進行上限，目前上限 {d.meta.growthLimit} 個）</Check></div>
      </div>
      {err && <p className="bad" role="alert">{err}</p>}
    </Dialog>
  );
}

// ── 任務 ──
const SCALE = [{ value: '0', label: '沒有標記' }, { value: '1', label: '低' }, { value: '2', label: '中' }, { value: '3', label: '高' }];
function TaskForm({ id, preset, inboxId }: { id?: string; preset: Partial<Task>; inboxId?: string }) {
  const d = useData(), old = id ? store.get('tasks', id) : undefined, [err, setErr] = useState(''), [sub, setSub] = useState('');
  const [v, set, dirty] = useDraft('task', () => { const t: Partial<Task> = old ?? preset; return { title: t.title ?? '', projectId: t.projectId ?? '', goalId: t.goalId ?? '', status: t.status ?? 'todo', cat: t.cat ?? '', due: t.due ?? '', week: t.week ?? '', day: t.day ?? '', at: t.at ?? '', est: t.est ? String(Math.round((t.est / 60) * 100) / 100) : '', energy: t.energy ?? '', money: t.money ?? 0, lever: t.lever ?? 0, deps: t.deps ?? [], subs: t.subs ?? [], note: t.note ?? '', later: t.later ?? '' }; });
  const save = () => {
    if (!v.title.trim()) { setErr('請寫下任務。'); return; }
    const est = parseNum(v.est);
    if (Number.isNaN(est) || est < 0 || est > 200) { setErr('預估時數請填 0 到 200 的數字，例如 1.5。'); return; }
    // 直接指定日期時，自動算出是哪一週
    const doc: Partial<Task> = { ...v, title: v.title.trim(), est: Math.round(est * 60), week: v.day ? mondayOf(v.day) : v.week, doneAt: v.status === 'done' ? old?.doneAt || today() : '', subs: sub.trim() ? [...v.subs, { id: newId(), title: sub.trim(), done: false }] : v.subs };
    if (old) store.patch('tasks', old.id, doc); else { const t = store.add('tasks', doc); if (inboxId) settleInbox(inboxId, 'tasks', t.id); }
    closeDialog();
  };
  const addSub = () => { if (sub.trim()) { set({ subs: [...v.subs, { id: newId(), title: sub.trim(), done: false }] }); setSub(''); } };
  const reach = (from: string, to: string, seen = new Set<string>()): boolean => { if (from === to) return true; if (seen.has(from)) return false; seen.add(from); return (store.get('tasks', from)?.deps ?? []).some((x) => reach(x, to, seen)); };
  const others = d.tasks.filter((t) => t.id !== id && t.status !== 'done' && !v.deps.includes(t.id) && (!id || !reach(t.id, id))).sort((a, b) => +(b.projectId === v.projectId) - +(a.projectId === v.projectId));
  return (
    <Dialog title={old ? '編輯任務' : '新增任務'} onSubmit={save} dirty={dirty} wide foot={old && <><Btn kind="text" onClick={() => removeWithUndo('tasks', old.id, old.title, closeDialog)}>刪除</Btn><Btn kind="text" onClick={() => openDialog('log', { taskId: old.id })}>補記工時</Btn></>}>
      <div className="form">
        <Field label="任務" htmlFor="tk-title" wide><Input id="tk-title" autoFocus={!old} value={v.title} onChange={(title) => set({ title })} /></Field>
        <Field label="專案" htmlFor="tk-project"><Select id="tk-project" value={v.projectId} onChange={(projectId) => set({ projectId })} options={projectOptions(d)} /></Field>
        <Field label="支持哪個目標" htmlFor="tk-goal"><Select id="tk-goal" value={v.goalId} onChange={(goalId) => set({ goalId })} options={goalOptions(d, v.projectId ? '跟著專案' : '不連結目標', v.goalId)} /></Field>
        <Field label="截止日" htmlFor="tk-due"><Input id="tk-due" type="date" value={v.due} onChange={(due) => set({ due })} /></Field>
        <Field label="預估時數" htmlFor="tk-est" hint="例如 1.5"><Input id="tk-est" inputMode="decimal" value={v.est} onChange={(est) => set({ est })} /></Field>
        <Field label="排在哪一天做" htmlFor="tk-day"><Input id="tk-day" type="date" value={v.day} onChange={(day) => set({ day, week: day ? mondayOf(day) : v.week })} /></Field>
        <Field label="狀態" htmlFor="tk-status"><Select id="tk-status" value={v.status} onChange={(x) => set({ status: x as Task['status'] })} options={TASK_STATUS.map((s) => ({ value: s.id, label: s.label }))} /></Field>
        <div className="wide"><Chain d={d} t={v} /></div>
      </div>
      <details className="extra" open={!!old && (v.subs.length > 0 || v.deps.length > 0 || !!v.note)}><summary>幫排序更準的細節、子任務與備註</summary><div className="form">
        <Field label="需要的精力" htmlFor="tk-energy"><Select id="tk-energy" value={v.energy} onChange={(x) => set({ energy: x as Task['energy'] })} options={[{ value: '', label: '沒有標記' }, { value: 'low', label: '低，累的時候也能做' }, { value: 'mid', label: '中' }, { value: 'high', label: '高，需要狀態好' }]} /></Field>
        <Field label="財務影響" htmlFor="tk-money"><Select id="tk-money" value={String(v.money)} onChange={(x) => set({ money: +x })} options={SCALE} /></Field>
        <Field label="長期累積價值" htmlFor="tk-lever"><Select id="tk-lever" value={String(v.lever)} onChange={(x) => set({ lever: +x })} options={SCALE} /></Field>
        <Field label="使用哪種時間" htmlFor="tk-cat"><Select id="tk-cat" value={v.cat} onChange={(x) => set({ cat: x as Task['cat'] })} options={[{ value: '', label: v.projectId ? '跟著專案' : '副業（預設）' }, ...CATS.map((c) => ({ value: c.id, label: c.label }))]} /></Field>
        <Field label="幾點開始" htmlFor="tk-at"><Input id="tk-at" type="time" value={v.at} onChange={(at) => set({ at })} /></Field>
        <Field label="這天之前先不要提醒" htmlFor="tk-later"><Input id="tk-later" type="date" value={v.later} onChange={(later) => set({ later })} /></Field>
        <Field label="要先完成哪些任務" htmlFor="tk-dep" wide><Select id="tk-dep" value="" onChange={(x) => x && set({ deps: [...v.deps, x] })} options={[{ value: '', label: others.length ? '加入前置任務' : '沒有可以加入的任務' }, ...others.slice(0, 200).map((t) => ({ value: t.id, label: t.title }))]} />{v.deps.map((x) => <span className="tag" key={x}>{store.get('tasks', x)?.title ?? '已刪除的任務'}<button type="button" aria-label="移除前置任務" onClick={() => set({ deps: v.deps.filter((y) => y !== x) })}>移除</button></span>)}</Field>
        <Field label="子任務" htmlFor="tk-sub" wide>{v.subs.map((s) => <div className="subrow" key={s.id}><Check checked={s.done} onChange={(done) => set({ subs: v.subs.map((x) => (x.id === s.id ? { ...x, done } : x)) })}>{s.title}</Check><button type="button" className="icon" aria-label={`移除「${s.title}」`} onClick={() => set({ subs: v.subs.filter((x) => x.id !== s.id) })}><Trash2 size={17} /></button></div>)}<div className="joinrow"><input id="tk-sub" value={sub} placeholder="加一步" onChange={(e) => setSub(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addSub(); } }} /><Btn onClick={addSub}>加入</Btn></div></Field>
        <Field label="備註" htmlFor="tk-note" wide><textarea id="tk-note" rows={3} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
      </div></details>
      {err && <p className="bad" role="alert">{err}</p>}
    </Dialog>
  );
}

// ── 收支與工時 ──
function MoneyForm({ id, preset, inboxId }: { id?: string; preset: Partial<Money>; inboxId?: string }) {
  const d = useData(), old = id ? store.get('money', id) : undefined, [err, setErr] = useState('');
  const [v, set, dirty] = useDraft('money', () => { const m: Partial<Money> = old ?? preset; return { dir: m.dir ?? 'in', amount: m.amount ?? 0, date: m.date || today(), settled: m.settled ?? true, scope: m.scope ?? 'biz', brandId: m.brandId ?? '', projectId: m.projectId ?? '', who: m.who ?? '', note: m.note ?? '' }; });
  const save = () => {
    if (!(v.amount > 0)) { setErr('金額請填大於 0 的數字。'); return; }
    if (!v.date) { setErr('請選擇日期。'); return; }
    const doc = { ...v, brandId: v.brandId || store.get('projects', v.projectId)?.brandId || '' };
    if (old) store.patch('money', old.id, doc); else { const m = store.add('money', doc); if (inboxId) settleInbox(inboxId, 'money', m.id); }
    closeDialog();
  };
  const inn = v.dir === 'in';
  return (
    <Dialog title={`${old ? '編輯' : '新增'}${inn ? '收入' : '支出'}`} onSubmit={save} dirty={dirty} wide foot={old && <Btn kind="text" onClick={() => removeWithUndo('money', old.id, old.who || old.note || nt(old.amount), closeDialog)}>刪除</Btn>}>
      <div className="chips" role="group" aria-label="收入或支出"><button type="button" aria-pressed={inn} onClick={() => set({ dir: 'in' })}>收入</button><button type="button" aria-pressed={!inn} onClick={() => set({ dir: 'out' })}>支出</button></div>
      <div className="form">
        <Field label="金額（新台幣）" htmlFor="mn-amount"><Num id="mn-amount" value={v.amount} onChange={(amount) => set({ amount })} /></Field>
        <Field label={v.settled ? '日期' : inn ? '預計入帳日' : '預計付款日'} htmlFor="mn-date"><Input id="mn-date" type="date" value={v.date} onChange={(date) => set({ date })} /></Field>
        <div className="field wide"><Check id="mn-settled" checked={v.settled} onChange={(settled) => set({ settled })}>{inn ? '已經入帳' : '已經付款'}</Check></div>
        <Field label="歸類" htmlFor="mn-scope"><Select id="mn-scope" value={v.scope} onChange={(x) => set({ scope: x as Money['scope'] })} options={[{ value: 'biz', label: '事業' }, { value: 'me', label: '個人' }]} /></Field>
        <Field label={inn ? '付款人' : '付給誰'} htmlFor="mn-who"><Input id="mn-who" value={v.who} onChange={(who) => set({ who })} /></Field>
        <Field label="專案" htmlFor="mn-project"><Select id="mn-project" value={v.projectId} onChange={(projectId) => set({ projectId, brandId: store.get('projects', projectId)?.brandId || v.brandId })} options={projectOptions(d)} /></Field>
        <Field label="事業" htmlFor="mn-brand"><Select id="mn-brand" value={v.brandId} onChange={(brandId) => set({ brandId })} options={brandOptions(d)} /></Field>
        <Field label="說明" htmlFor="mn-note" wide><Input id="mn-note" value={v.note} onChange={(note) => set({ note })} /></Field>
      </div>
      {err && <p className="bad" role="alert">{err}</p>}
    </Dialog>
  );
}
function LogForm({ id, taskId, date, hint, min }: { id?: string; taskId?: string; date?: string; hint?: string; min: number }) {
  const d = useData(), old = id ? store.get('logs', id) : undefined, [err, setErr] = useState('');
  const [v, set, dirty] = useDraft('log', () => ({ taskId: old?.taskId ?? taskId ?? '', projectId: old?.projectId ?? '', cat: old?.cat ?? 'side', date: old?.date || date || today(), h: old ? String(Math.round((old.min / 60) * 100) / 100) : min ? String(min / 60) : '', note: old?.note ?? '' }));
  const task = store.get('tasks', v.taskId);
  const save = () => {
    const h = parseNum(v.h);
    if (!(h > 0) || h > 24) { setErr('時數請填 0 到 24 之間的數字，例如 1.5。'); return; }
    if (!v.date) { setErr('請選擇日期。'); return; }
    const m = Math.round(h * 60);
    if (old) store.patch('logs', old.id, { date: v.date, min: m, note: v.note, ...(task ? {} : { cat: v.cat as 'side', projectId: v.projectId, brandId: store.get('projects', v.projectId)?.brandId ?? '' }) });
    else if (task) addLog(task.id, m, v.date);
    else store.add('logs', { date: v.date, min: m, cat: v.cat as 'side', projectId: v.projectId, brandId: store.get('projects', v.projectId)?.brandId ?? '', note: v.note });
    closeDialog(); toast('已記錄工時');
  };
  return <Dialog title={old ? '編輯工時' : '記錄工時'} onSubmit={save} dirty={dirty} foot={old && <Btn kind="text" onClick={() => removeWithUndo('logs', old.id, task?.title || old.note || '工時', closeDialog)}>刪除</Btn>}>
    {hint && <p className="muted">{hint}</p>}
    {!old && !taskId && <Field label="任務" htmlFor="lg-task"><Select id="lg-task" value={v.taskId} onChange={(x) => set({ taskId: x })} options={[{ value: '', label: '不連結任務' }, ...d.tasks.filter((t) => t.status !== 'done').map((t) => ({ value: t.id, label: t.title }))]} /></Field>}
    {task ? <p>任務：{task.title}</p> : <div className="form"><Field label="專案" htmlFor="lg-project"><Select id="lg-project" value={v.projectId} onChange={(projectId) => set({ projectId, cat: store.get('projects', projectId)?.cat ?? v.cat })} options={projectOptions(d)} /></Field><Field label="類別" htmlFor="lg-cat"><Select id="lg-cat" value={v.cat} onChange={(cat) => set({ cat: cat as 'side' })} options={CATS.map((c) => ({ value: c.id, label: c.label }))} /></Field></div>}
    <div className="form"><Field label="時數" htmlFor="lg-h" hint="例如 1.5"><Input id="lg-h" autoFocus inputMode="decimal" value={v.h} onChange={(h) => set({ h })} /></Field><Field label="日期" htmlFor="lg-date"><Input id="lg-date" type="date" value={v.date} onChange={(x) => set({ date: x })} /></Field></div>
    {err && <p className="bad" role="alert">{err}</p>}
  </Dialog>;
}
export const newMilestone = (title: string, due: string): Milestone => ({ id: newId(), title, due, done: false });
export { inboxToMoney, inboxToTask };
