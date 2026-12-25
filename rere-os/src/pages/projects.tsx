import { useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import type { Data, Project, ProjectStatus, Task, TaskStatus } from '../lib/model.ts';
import { PROJECT_STATUS, TASK_STATUS } from '../lib/model.ts';
import { store, useData } from '../lib/store.ts';
import { goalChain, growthActive, projectProgress } from '../lib/calc.ts';
import { addDays, addMonths, byText, dateLabel, dayDiff, hrs, isHttp, mondayOf, monthOf, newId, nt, shortDate, today, weekday } from '../lib/util.ts';
import { exportCsv, setProjectStatus, toggleTask } from '../ui/actions.ts';
import { Bar, brandOptions, Head, nameOf, Sec, TaskRow } from '../ui/bits.tsx';
import { newMilestone } from '../ui/forms.tsx';
import { Area as Text, Btn, Check, Empty, Field, go, href, openDialog, Search, Select, Tabs, usePref } from '../ui/kit.tsx';

type View = 'list' | 'board' | 'time' | 'cal';
const label = (s: ProjectStatus) => PROJECT_STATUS.find((x) => x.id === s)!.label;
export function ProjectsPage() {
  const d = useData(), [view, setView] = usePref<View>('pview', 'list'), [q, setQ] = useState(''), [status, setStatus] = useState('open'), [brand, setBrand] = useState(''), [sort, setSort] = usePref<string>('psort', 'due');
  const m = byText(q), list = d.projects.filter((p) => m(p.name, p.client, p.notes, nameOf('brands', p.brandId)) && (!brand || p.brandId === brand) && (view === 'board' || status === 'all' || (status === 'open' ? !['done', 'dropped'].includes(p.status) : p.status === status)))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name, 'zh-TW') : sort === 'new' ? b.createdAt - a.createdAt : (a.due || '9').localeCompare(b.due || '9')));
  const grow = growthActive(d).length;
  return (
    <>
      <Head title="專案" about={<>成長型專案進行中 {grow} 個，上限 {d.meta.growthLimit} 個。{grow > d.meta.growthLimit && '已經超過上限，可以先暫停一個。'}</>}><Btn onClick={() => exportCsv('RERE任務', [['任務', '專案', '事業', '狀態', '截止日', '排定日', '預估小時', '完成日'], ...d.tasks.map((t) => { const p = store.get('projects', t.projectId); return [t.title, p?.name ?? '', nameOf('brands', p?.brandId ?? ''), TASK_STATUS.find((x) => x.id === t.status)!.label, t.due, t.day || t.week, t.est / 60, t.doneAt]; })])}>匯出任務 CSV</Btn><Btn onClick={() => openDialog('task')}>新增任務</Btn><Btn kind="solid" id="new-project" onClick={() => openDialog('project')}>新增專案</Btn></Head>
      <Tabs label="檢視方式" value={view} onChange={setView} items={[{ id: 'list', label: '清單' }, { id: 'board', label: '看板' }, { id: 'time', label: '時間軸' }, { id: 'cal', label: '行事曆' }]} />
      {view !== 'cal' && <div className="toolbar"><Search id="pj-q" value={q} onChange={setQ} placeholder="搜尋專案、客戶、筆記" />{view !== 'board' && <Select label="狀態" value={status} onChange={setStatus} options={[{ value: 'open', label: '未結束' }, { value: 'all', label: '全部狀態' }, ...PROJECT_STATUS.map((s) => ({ value: s.id, label: s.label }))]} />}<Select label="事業" value={brand} onChange={setBrand} options={brandOptions(d, '全部事業')} />{view === 'list' && <Select label="排序" value={sort} onChange={setSort} options={[{ value: 'due', label: '依截止日' }, { value: 'new', label: '最新建立' }, { value: 'name', label: '依名稱' }]} />}</div>}
      {view === 'cal' ? <Calendar d={d} /> : !d.projects.length ? <Empty title="還沒有專案"><p>可以從範本開始，例如 Podcast 單集、活動主持或短影音，會先帶入常見步驟。</p><Btn kind="solid" onClick={() => openDialog('project')}>建立第一個專案</Btn></Empty>
        : view === 'board' ? <Board list={list} d={d} /> : !list.length ? <p className="muted">沒有符合條件的專案。</p> : view === 'time' ? <Timeline list={list} /> : <ul className="list">{list.map((p) => <Row key={p.id} p={p} d={d} />)}</ul>}
      {view === 'list' && <Loose d={d} q={q} />}
    </>
  );
}
function Row({ p, d }: { p: Project; d: Data }) {
  const next = d.tasks.filter((t) => t.projectId === p.id && t.status !== 'done').sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))[0];
  return <li className="proj"><div className="main"><a className="name" href={href('project', p.id)}>{p.name}</a><p className="meta">{p.brandId && <span>{nameOf('brands', p.brandId)}</span>}{p.growth && <span>成長型</span>}{p.due && <span>{shortDate(p.due)} 截止</span>}{next && <span>下一步：{next.title}</span>}</p></div><Bar p={projectProgress(d, p)} label={p.name} /><StatusPick p={p} /></li>;
}
const StatusPick = ({ p }: { p: Project }) => <Select label={`「${p.name}」的狀態`} className="mini" value={p.status} onChange={(s) => setProjectStatus(p, s as ProjectStatus)} options={PROJECT_STATUS.map((s) => ({ value: s.id, label: s.label }))} />;
function Loose({ d, q }: { d: Data; q: string }) {
  const m = byText(q), rows = d.tasks.filter((t) => !store.get('projects', t.projectId) && t.status !== 'done' && m(t.title, t.note));
  return rows.length ? <Sec title="沒有專案的任務"><ul className="list">{rows.map((t) => <TaskRow key={t.id} t={t} d={d} />)}</ul></Sec> : null;
}
function Board({ list, d }: { list: Project[]; d: Data }) {
  const [over, setOver] = useState('');
  return <div className="board">{PROJECT_STATUS.map((s) => { const rows = list.filter((p) => p.status === s.id); return <section key={s.id} className={over === s.id ? 'over' : ''} onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver('')} onDrop={(e) => { e.preventDefault(); setOver(''); const p = store.get('projects', e.dataTransfer.getData('text/plain')); if (p && p.status !== s.id) setProjectStatus(p, s.id); }}><h3>{s.label}<small>{rows.length}</small></h3>{rows.map((p) => <article key={p.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}><a className="name" href={href('project', p.id)}>{p.name}</a><p className="meta">{p.brandId && <span>{nameOf('brands', p.brandId)}</span>}{p.due && <span>{shortDate(p.due)}</span>}</p><Bar p={projectProgress(d, p)} label={p.name} /><StatusPick p={p} /></article>)}</section>; })}</div>;
}
function Timeline({ list }: { list: Project[] }) {
  const now = today(), rows = list.filter((p) => p.start || p.due);
  if (!rows.length) return <p className="muted">替專案填上開始或截止日，就會出現在時間軸。</p>;
  const dates = [now, ...rows.flatMap((p) => [p.start, p.due, ...p.milestones.map((m) => m.due)])].filter(Boolean).sort(), a = `${monthOf(dates[0])}-01`, b = `${addMonths(monthOf(dates.at(-1)!), 1)}-01`, total = dayDiff(a, b), at = (x: string) => (dayDiff(a, x) / total) * 100;
  const months: string[] = []; for (let m = monthOf(a); m < monthOf(b); m = addMonths(m, 1)) months.push(m);
  return <div className="scroll"><div className="timeline" style={{ minWidth: Math.max(640, months.length * 110) }}><div className="tl-head">{months.map((m, i) => <span key={m} style={{ left: `${at(`${m}-01`)}%` }}>{i === 0 || m.endsWith('-01') ? `${m.slice(0, 4)} 年 ` : ''}{+m.slice(5)} 月</span>)}</div><i className="tl-now" style={{ left: `${at(now)}%` }}><b>今天</b></i>
    {rows.map((p) => { const s = p.start || p.due, e = p.due || p.start; return <div className="tl-row" key={p.id}><a className={`tl-bar ${p.status}`} href={href('project', p.id)} style={{ left: `${at(s)}%`, width: `${Math.max(0.8, ((dayDiff(s, e) + 1) / total) * 100)}%` }} aria-label={`${p.name}，${dateLabel(s)} 到 ${dateLabel(e)}`} />{p.milestones.filter((m) => m.due).map((m) => <i key={m.id} className={`tl-ms ${m.done ? 'done' : ''}`} style={{ left: `${at(m.due)}%` }} title={`${m.title} ${shortDate(m.due)}`} />)}<span style={{ left: `${Math.min(at(s), 78)}%` }}>{p.name}</span></div>; })}</div></div>;
}
interface Ev { id: string; text: string; kind: 'task' | 'plan' | 'mile' | 'proj' | 'cash'; done: boolean; open: () => void }
function Calendar({ d }: { d: Data }) {
  const now = today(), [month, setMonth] = useState(monthOf(now)), first = `${month}-01`, start = mondayOf(first), weeks = Math.ceil((dayDiff(start, `${addMonths(month, 1)}-01`)) / 7), days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const map = new Map<string, Ev[]>(), put = (date: string, e: Ev) => { if (date) map.set(date, [...(map.get(date) ?? []), e]); };
  for (const p of d.projects) { if (p.status === 'dropped') continue; const open = () => go('project', p.id); put(p.due, { id: `p${p.id}`, text: `${p.name} 截止`, kind: 'proj', done: p.status === 'done', open }); for (const m of p.milestones) put(m.due, { id: m.id, text: `${m.title}（${p.name}）`, kind: 'mile', done: m.done, open }); }
  for (const t of d.tasks) { const open = () => openDialog('task', { id: t.id }); if (t.day) put(t.day, { id: `d${t.id}`, text: `${t.at ? `${t.at} ` : ''}${t.title}`, kind: 'plan', done: t.status === 'done', open }); if (t.due && t.due !== t.day) put(t.due, { id: t.id, text: `${t.title} 截止`, kind: 'task', done: t.status === 'done', open }); }
  for (const m of d.money) if (!m.settled) put(m.date, { id: m.id, text: `${m.dir === 'in' ? '待收' : '待付'} ${nt(m.amount)}`, kind: 'cash', done: false, open: () => openDialog('money', { id: m.id }) });
  const any = days.some((x) => monthOf(x) === month && map.has(x));
  return <><div className="pager"><button type="button" className="icon" aria-label="上個月" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></button><h2>{+month.slice(0, 4)} 年 {+month.slice(5)} 月</h2><button type="button" className="icon" aria-label="下個月" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></button>{month !== monthOf(now) && <Btn className="s" onClick={() => setMonth(monthOf(now))}>回到本月</Btn>}</div>
    <div className="cal">{['一', '二', '三', '四', '五', '六', '日'].map((x) => <b key={x} className="dow">{x}</b>)}{days.map((x) => { const ev = map.get(x) ?? [], out = monthOf(x) !== month; return <div key={x} className={`day${out ? ' out' : ''}${x === now ? ' now' : ''}${ev.length ? '' : ' none'}`}><span className="d"><em>{+x.slice(8)}</em><i>週{weekday(x)}</i></span>{ev.map((e) => <button type="button" key={e.id} className={`ev ${e.kind}${e.done ? ' done' : ''}`} onClick={e.open}>{e.text}</button>)}</div>; })}</div>{!any && <p className="muted calnone">這個月還沒有排定的事。</p>}</>;
}

export function ProjectPage({ id }: { id: string }) {
  const d = useData(), p = d.projects.find((x) => x.id === id), [title, setTitle] = useState(''), [ms, setMs] = useState({ t: '', d: '' }), [link, setLink] = useState({ l: '', u: '' }), [view, setView] = usePref<'list' | 'board'>('tview', 'list'), [bad, setBad] = useState('');
  if (!p) return <Empty title="找不到這個專案"><p>可能已經刪除。</p><Btn onClick={() => go('projects')}>回到專案</Btn></Empty>;
  const set = (x: Partial<Project>) => store.patch('projects', p.id, x), tasks = d.tasks.filter((t) => t.projectId === p.id).sort((a, b) => +(a.status === 'done') - +(b.status === 'done') || (a.due || '9').localeCompare(b.due || '9') || a.createdAt - b.createdAt), chain = goalChain(d, p.goalId), pr = projectProgress(d, p);
  const money = d.money.filter((m) => m.projectId === p.id).sort((a, b) => b.date.localeCompare(a.date)), sum = (dir: 'in' | 'out', settled?: boolean) => money.filter((m) => m.dir === dir && (settled === undefined || m.settled === settled)).reduce((n, m) => n + m.amount, 0), logs = d.logs.filter((l) => l.projectId === p.id).sort((a, b) => b.date.localeCompare(a.date)), min = logs.reduce((n, l) => n + l.min, 0), est = tasks.reduce((n, t) => n + t.est, 0);
  const add = () => { if (title.trim()) { store.add('tasks', { title: title.trim(), projectId: p.id }); setTitle(''); } };
  const addLink = () => { if (!isHttp(link.u.trim())) { setBad('連結要以 http:// 或 https:// 開頭。'); return; } set({ links: [...p.links, { id: newId(), label: link.l.trim() || link.u.trim(), url: link.u.trim() }] }); setLink({ l: '', u: '' }); setBad(''); };
  return (
    <>
      <p className="crumb"><a href={href('projects')}>專案</a>{p.brandId && <a href={href('brand', p.brandId)}>{nameOf('brands', p.brandId)}</a>}{chain.length > 0 ? <a href={href('area', chain[0].areaId)}>{chain.map((g) => g.title).join(' → ')}</a> : <button type="button" className="link" onClick={() => openDialog('project', { id: p.id })}>連結到目標</button>}</p>
      <Head title={p.name} about={<>{label(p.status)}{p.growth && '，成長型'}{p.client && `，${p.client}`}{p.due && `，${dateLabel(p.due)} 截止`}</>}><StatusPick p={p} /><Btn id="edit-project" onClick={() => openDialog('project', { id: p.id })}>編輯專案</Btn></Head>
      <div className="wideprog"><Bar p={pr} label={p.name} /><small>{pr.why}</small></div>
      <dl className="now"><div><dt>已投入</dt><dd>{hrs(min)}<small>{est ? `預估 ${hrs(est)}` : '任務還沒有預估'}</small></dd></div><div><dt>收入</dt><dd>{nt(sum('in', true))}<small>{sum('in', false) ? `待收 ${nt(sum('in', false))}` : '沒有待收'}</small></dd></div><div><dt>成本</dt><dd>{nt(sum('out'))}<small>{p.budget > 0 && `預算 ${nt(p.budget)}，`}{sum('out', false) ? `其中待付 ${nt(sum('out', false))}` : '都已付清'}</small></dd></div><div><dt>每小時實得</dt><dd>{min >= 30 ? nt((sum('in', true) - sum('out', true)) / (min / 60)) : '—'}<small>已入帳扣掉已付成本</small></dd></div></dl>
      <Sec title="任務" act={<Tabs label="任務檢視" value={view} onChange={setView} items={[{ id: 'list', label: '清單' }, { id: 'board', label: '看板' }]} />}>
        <div className="joinrow"><input id="quick-task" aria-label="新增任務" placeholder="寫下一件任務，按 Enter 加入" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }} /><Btn onClick={add} disabled={!title.trim()}>加入</Btn></div>
        {view === 'list' ? <ul className="list">{tasks.map((t) => <TaskRow key={t.id} t={t} d={d} showProject={false} />)}</ul> : <TaskBoard tasks={tasks} />}
      </Sec>
      <div className="duo">
        <Sec title="里程碑"><ul className="list">{[...p.milestones].sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).map((m) => <li key={m.id} className="line"><Check checked={m.done} onChange={(done) => set({ milestones: p.milestones.map((x) => (x.id === m.id ? { ...x, done } : x)) })}>{m.title}</Check><input type="date" className="mini" aria-label={`「${m.title}」的日期`} value={m.due} onChange={(e) => set({ milestones: p.milestones.map((x) => (x.id === m.id ? { ...x, due: e.target.value } : x)) })} /><button type="button" className="icon" aria-label={`刪除里程碑「${m.title}」`} onClick={() => set({ milestones: p.milestones.filter((x) => x.id !== m.id) })}><Trash2 size={17} /></button></li>)}</ul>
          <div className="joinrow"><input id="ms-title" aria-label="里程碑名稱" placeholder="新的里程碑" value={ms.t} onChange={(e) => setMs({ ...ms, t: e.target.value })} /><input type="date" aria-label="里程碑日期" value={ms.d} onChange={(e) => setMs({ ...ms, d: e.target.value })} /><Btn disabled={!ms.t.trim()} onClick={() => { set({ milestones: [...p.milestones, newMilestone(ms.t.trim(), ms.d)] }); setMs({ t: '', d: '' }); }}>加入</Btn></div></Sec>
        <Sec title="筆記與檔案"><Text id="pj-notes" label="專案筆記" rows={4} value={p.notes} onChange={(notes) => set({ notes })} placeholder="想法、決定、會議重點" />
          <ul className="list">{p.links.map((l) => <li key={l.id} className="line">{isHttp(l.url) ? <a className="name" href={l.url} target="_blank" rel="noreferrer">{l.label}</a> : <span>{l.label}</span>}<button type="button" className="icon" aria-label={`移除連結「${l.label}」`} onClick={() => set({ links: p.links.filter((x) => x.id !== l.id) })}><Trash2 size={17} /></button></li>)}</ul>
          <div className="joinrow"><input aria-label="連結名稱" placeholder="檔案名稱" value={link.l} onChange={(e) => setLink({ ...link, l: e.target.value })} /><input id="link-url" aria-label="連結網址" placeholder="https://" inputMode="url" value={link.u} onChange={(e) => setLink({ ...link, u: e.target.value })} /><Btn disabled={!link.u.trim()} onClick={addLink}>加入</Btn></div>{bad && <p className="bad" role="alert">{bad}</p>}</Sec>
        <Sec title="收入與成本" act={<span className="row"><Btn className="s" onClick={() => openDialog('money', { dir: 'in', projectId: p.id, brandId: p.brandId })}>加收入</Btn><Btn className="s" id="add-cost" onClick={() => openDialog('money', { dir: 'out', projectId: p.id, brandId: p.brandId })}>加成本</Btn></span>}>{money.length ? <ul className="list">{money.map((m) => <li key={m.id} className="line"><button type="button" className="name" onClick={() => openDialog('money', { id: m.id })}>{m.note || m.who || (m.dir === 'in' ? '收入' : '成本')}</button><span className="muted">{shortDate(m.date)}{!m.settled && (m.dir === 'in' ? '，待收' : '，待付')}</span><b>{m.dir === 'in' ? '' : '−'}{nt(m.amount)}</b></li>)}</ul> : <p className="muted">還沒有收支。</p>}</Sec>
        <Sec title="工時" act={<Btn className="s" onClick={() => openDialog('log')}>補記工時</Btn>}>{logs.length ? <ul className="list">{logs.slice(0, 12).map((l) => <li key={l.id} className="line"><button type="button" className="name" onClick={() => openDialog('log', { id: l.id })}>{store.get('tasks', l.taskId)?.title || l.note || '工時'}</button><span className="muted">{shortDate(l.date)}</span><b>{hrs(l.min)}</b></li>)}</ul> : <p className="muted">在任務旁按開始計時，或事後補記。</p>}</Sec>
      </div>
      <details className="extra" open={p.status === 'done' || !!(p.went || p.hard || p.learned || p.after)}><summary>專案復盤</summary><div className="form">{([['went', '什麼做得好'], ['hard', '什麼比預期困難'], ['learned', '學到什麼，下次會怎麼做'], ['after', '還能延伸成什麼']] as const).map(([k, l]) => <Field key={k} label={l} htmlFor={`rv-${k}`}><Text id={`rv-${k}`} rows={2} value={p[k]} onChange={(v) => set({ [k]: v })} /></Field>)}</div></details>
    </>
  );
}
function TaskBoard({ tasks }: { tasks: Task[] }) {
  const move = (t: Task, s: TaskStatus) => { if (s === 'done') toggleTask(t); else store.patch('tasks', t.id, { status: s, doneAt: '' }); }, [over, setOver] = useState('');
  return <div className="board four">{TASK_STATUS.map((s) => <section key={s.id} className={over === s.id ? 'over' : ''} onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver('')} onDrop={(e) => { e.preventDefault(); setOver(''); const t = store.get('tasks', e.dataTransfer.getData('text/plain')); if (t && t.status !== s.id) move(t, s.id); }}><h3>{s.label}<small>{tasks.filter((t) => t.status === s.id).length}</small></h3>{tasks.filter((t) => t.status === s.id).map((t) => <article key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}><button type="button" className="name" onClick={() => openDialog('task', { id: t.id })}>{t.title}</button><p className="meta">{t.due && <span>{shortDate(t.due)}</span>}{t.est > 0 && <span>{hrs(t.est)}</span>}</p><Select label={`「${t.title}」的狀態`} className="mini" value={t.status} onChange={(v) => move(t, v as TaskStatus)} options={TASK_STATUS.map((x) => ({ value: x.id, label: x.label }))} /></article>)}</section>)}</div>;
}
