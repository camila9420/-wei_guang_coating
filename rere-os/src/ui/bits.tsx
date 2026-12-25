import { Check as Tick, Clock, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Data, Goal, Task } from '../lib/model.ts';
import { store, useData } from '../lib/store.ts';
import { areaProgress, blockers, goalChain, goalIdOf, goalProgress, type Notice, type Progress } from '../lib/calc.ts';
import { addDays, dueLabel, hrs, mondayOf, shortDate, today, weekday, weekDays } from '../lib/util.ts';
import { planTask, startTimer, toggleTask } from './actions.ts';
import { go, href, openDialog, type Page } from './kit.tsx';

export function Bar({ p, label }: { p: Progress; label: string }) {
  return <div className="bar" title={p.why}><div className="track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.pct ?? undefined} aria-valuetext={p.pct === null ? p.why : `${p.pct}%`}><i style={{ width: `${p.pct ?? 0}%` }} /></div><b>{p.pct === null ? '—' : `${p.pct}%`}</b></div>;
}
export function Head({ title, about, children }: { title: string; about?: ReactNode; children?: ReactNode }) {
  return <header className="head"><div><h1>{title}</h1>{about && <p>{about}</p>}</div>{children && <div className="acts">{children}</div>}</header>;
}
export function Sec({ title, act, children, className = '', id }: { title: string; act?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return <section className={`sec ${className}`} id={id}><div className="sechead"><h2>{title}</h2>{act}</div>{children}</section>;
}
/** 任務所屬的目標路徑，由年度到月份。 */
export function Chain({ d, t }: { d: Data; t: Pick<Task, 'goalId' | 'projectId'> }) {
  const chain = goalChain(d, goalIdOf(d, t));
  return chain.length ? <span className="chain">{chain.map((g) => g.title).join(' → ')}</span> : null;
}

export function PlanSelect({ t }: { t: Task }) {
  const now = today(), mon = mondayOf(now), next = addDays(mon, 7);
  const value = !t.week ? '' : t.day || t.week;
  const opts = [{ v: '', l: '還沒排' }, ...weekDays(mon).map((x) => ({ v: x, l: x === now ? `今天（${weekday(x)}）` : `週${weekday(x)} ${shortDate(x)}` })), { v: 'w', l: '這週，未定日' }, { v: 'n', l: '下週' }];
  const cur = value === mon && !t.day ? 'w' : value === next && !t.day ? 'n' : value;
  if (cur && !opts.some((o) => o.v === cur)) opts.push({ v: cur, l: t.day ? shortDate(cur) : `${shortDate(cur)} 那週` });
  return <select className="mini" aria-label={`安排「${t.title}」的時間`} value={cur} onChange={(e) => { const v = e.target.value; if (v === '') planTask(t.id, ''); else if (v === 'w') planTask(t.id, mon); else if (v === 'n') planTask(t.id, next); else planTask(t.id, mondayOf(v), v); }}>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>;
}
export function Tickbox({ t }: { t: Task }) {
  return <button type="button" className="tick" role="checkbox" aria-checked={t.status === 'done'} aria-label={`完成「${t.title}」`} onClick={() => toggleTask(t)}>{t.status === 'done' && <Tick size={16} strokeWidth={3} />}</button>;
}
export function TaskRow({ t, d, showProject = true, plan = true }: { t: Task; d: Data; showProject?: boolean; plan?: boolean }) {
  const p = d.projects.find((x) => x.id === t.projectId), wait = blockers(d, t), late = t.due && t.due < today() && t.status !== 'done', on = d.meta.timerTask === t.id;
  return (
    <li className={`task ${t.status === 'done' ? 'done' : ''}`}>
      <Tickbox t={t} />
      <div className="main">
        <button type="button" className="name" onClick={() => openDialog('task', { id: t.id })}>{t.title || '未命名任務'}</button>
        <p className="meta">{showProject && p && <a href={href('project', p.id)}>{p.name}</a>}{t.due && <span className={late ? 'late' : ''}>{shortDate(t.due)} 到期{t.status !== 'done' && `，${dueLabel(t.due)}`}</span>}{t.est > 0 && <span>{hrs(t.est)}</span>}{t.status === 'waiting' && <span>等別人</span>}{wait.length > 0 && t.status !== 'done' && <span>要先完成「{wait[0].title}」</span>}{t.subs.length > 0 && <span>子任務 {t.subs.filter((s) => s.done).length}/{t.subs.length}</span>}</p>
      </div>
      {t.status !== 'done' && <div className="row tail">{plan && <PlanSelect t={t} />}<button type="button" className="icon" aria-label={on ? '計時中' : `開始計時「${t.title}」`} disabled={on} onClick={() => startTimer(t.id)}>{on ? <Clock size={18} /> : <Play size={18} />}</button></div>}
    </li>
  );
}
export function Notices({ list, empty }: { list: Notice[]; empty: string }) {
  if (!list.length) return <p className="muted">{empty}</p>;
  return <ul className="notices">{list.map((n) => <li key={n.id} className={n.tone}><a href={href(n.to.page as Page, n.to.id)}>{n.text}</a><small>{n.why}</small></li>)}</ul>;
}

/** 曼陀羅九宮格：中央是核心，外圍依序環繞。cell 由底部往上填滿代表進度。 */
export interface Cell { id: string; title: string; note?: string; pct: number | null; why?: string; onClick: () => void; empty?: boolean }
export function Mandala({ center, cells, label, small }: { center: { top: string; title: string; note?: string; onClick?: () => void; act?: string }; cells: Cell[]; label: string; small?: boolean }) {
  const eight = cells.slice(0, 8);
  const cell = (c: Cell | undefined, i: number) => c
    ? <button type="button" key={c.id} className={`cell${c.empty ? ' add' : ''}`} onClick={c.onClick} title={c.why}><i className="fill" style={{ height: `${c.pct ?? 0}%` }} /><span className="t">{c.title}</span>{!small && c.note && <span className="v">{c.note}</span>}{!c.empty && <span className="p">{c.pct === null ? (small ? '' : '未開始') : `${c.pct}%`}</span>}</button>
    : <span key={i} className="cell blank" />;
  const mid = <><span className="y">{center.top}</span><strong>{center.title}</strong>{!small && center.note && <span className="v">{center.note}</span>}{center.act && <span className="act">{center.act}</span>}</>;
  return <div className={`mandala${small ? ' small' : ''}`} role="group" aria-label={label}>{[0, 1, 2, 3].map((i) => cell(eight[i], i))}{center.onClick ? <button type="button" className="cell core" onClick={center.onClick}>{mid}</button> : <div className="cell core">{mid}</div>}{[4, 5, 6, 7].map((i) => cell(eight[i], i))}</div>;
}
export function YearMandala({ small }: { small?: boolean }) {
  const d = useData(), now = today(), areas = [...d.areas].sort((a, b) => a.order - b.order);
  return <Mandala small={small} label={`${d.meta.year} 年度九宮格`} center={{ top: String(d.meta.year), title: d.meta.star || '寫下年度核心', note: d.meta.starNote.split('\n')[0], onClick: () => openDialog('star'), act: small ? undefined : '編輯' }}
    cells={areas.map((a) => { const p = areaProgress(d, a.id, d.meta.year, now); return { id: a.id, title: a.name, note: a.vision.split('\n')[0], pct: p.pct, why: p.why, onClick: () => go('area', a.id) }; })} />;
}
export function GoalLine({ g, d, children, pre }: { g: Goal; d: Data; children?: ReactNode; pre?: string }) {
  const p = goalProgress(d, g, today());
  return <div className="goal"><div className="main"><button type="button" className="name" onClick={() => openDialog('goal', { id: g.id })}>{g.title}</button><Bar p={p} label={g.title} /><small>{pre && `${pre}，`}{p.why}</small></div>{children}</div>;
}
export const projectOptions = (d: Data, none = '不屬於專案') => [{ value: '', label: none }, ...[...d.projects].filter((p) => p.status !== 'dropped').sort((a, b) => a.name.localeCompare(b.name, 'zh-TW')).map((p) => ({ value: p.id, label: p.name }))];
export const brandOptions = (d: Data, none = '不連結事業') => [{ value: '', label: none }, ...[...d.brands].sort((a, b) => a.order - b.order).map((b) => ({ value: b.id, label: b.name }))];
export function goalOptions(d: Data, none = '不連結目標', keep = '') {
  const lv = { year: '年', quarter: '季', month: '月' };
  const list = d.goals.filter((g) => (g.status === 'active' && g.period.startsWith(String(d.meta.year))) || g.id === keep);
  const out: { value: string; label: string }[] = [{ value: '', label: none }];
  const walk = (parent: string, depth: number) => { for (const g of list.filter((x) => (parent ? x.parentId === parent : !list.some((y) => y.id === x.parentId))).sort((a, b) => a.period.localeCompare(b.period) || a.createdAt - b.createdAt)) if (!out.some((o) => o.value === g.id)) { out.push({ value: g.id, label: `${'　'.repeat(depth)}${lv[g.level]}｜${g.title}` }); walk(g.id, depth + 1); } };
  walk('', 0);
  return out;
}
export const nameOf = (kind: 'projects' | 'brands', id: string) => store.get(kind, id)?.name ?? '';
