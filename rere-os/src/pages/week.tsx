import { useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { Bar as RBar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DragEvent } from 'react';
import type { Cat, Task, Week } from '../lib/model.ts';
import { CATS, catLabel } from '../lib/model.ts';
import { make, noHours } from '../lib/blank.ts';
import { store, useData } from '../lib/store.ts';
import { brandStats, leverMinutes, neglected, planOf, sixResources, trend, weekLoad, weekOf, weekSpace } from '../lib/calc.ts';
import { addDays, hrs, mondayOf, newId, nt, num, shortDate, today, weekday, weekDays } from '../lib/util.ts';
import { planTask } from '../ui/actions.ts';
import { Head, nameOf, PlanSelect, Sec, TaskRow, Tickbox } from '../ui/bits.tsx';
import { Btn, Check, href, Num, openDialog, toast } from '../ui/kit.tsx';

/** 第一次修改某一週時才建立週資料，平常沿用預設。 */
function patchWeek(monday: string, f: (w: Week) => Partial<Week>) {
  const cur = store.all('weeks').find((w) => w.monday === monday) ?? make('weeks', { id: `w${monday}`, monday, plan: { ...noHours(), ...store.meta().weekPlan } });
  store.put('weeks', { ...cur, ...f(cur) });
}
export function WeekPage() {
  const d = useData(), now = today(), [mon, setMon] = useState(mondayOf(now)), load = weekLoad(d, mon), space = weekSpace(d, mon), plan = planOf(d, mon), week = weekOf(d, mon), cur = mondayOf(now);
  const setPlan = (c: Cat, h: number) => patchWeek(mon, (w) => ({ plan: { ...w.plan, [c]: h } }));
  // 填的是總時數；扣掉已逐筆記錄的部分，剩下的才存成補登
  const setUsed = (c: Cat, h: number, logged: number) => patchWeek(mon, (w) => ({ extra: { ...w.extra, [c]: Math.max(0, h - logged) } }));
  const over = load.filter((l) => l.over > 0), same = CATS.every((c) => plan[c.id] === d.meta.weekPlan[c.id]), max = Math.max(...load.map((l) => Math.max(l.plan, l.load)), 60);
  return (
    <>
      <Head title="資源配置" about="先決定這週有多少時間，再決定放進什麼。留白不是浪費，不需要填滿。"><div className="pager"><button type="button" className="icon" aria-label="上一週" onClick={() => setMon(addDays(mon, -7))}><ChevronLeft /></button><strong>{shortDate(mon)} – {shortDate(addDays(mon, 6))}{mon === cur ? '，這週' : ''}</strong><button type="button" className="icon" aria-label="下一週" onClick={() => setMon(addDays(mon, 7))}><ChevronRight /></button>{mon !== cur && <Btn className="s" onClick={() => setMon(cur)}>回到這週</Btn>}</div></Head>
      <p className={`verdict ${over.length || space.open < 0 ? 'full' : ''}`} id="week-verdict">{!space.planned ? '先填每週大概的時數，之後會自動沿用。' : over.length ? `${over.map((l) => `${catLabel(l.cat)}超出 ${hrs(l.over)}`).join('，')}。可以把任務移到下週，或調整計畫。` : space.open < 0 ? `計畫比醒著的時間多 ${num(-space.open)} 小時，需要取捨。` : `這週沒有超額。醒著的時間裡還有 ${num(space.open)} 小時留白。`}</p>
      <Sec title="時間" act={space.planned > 0 && !same ? <Btn className="s" id="save-default" onClick={() => { store.setMeta({ weekPlan: { ...plan } }); toast('之後每週都會先帶入這份計畫'); }}>存成每週預設</Btn> : undefined}>
        <div className="alloc"><div className="ah"><span>類別</span><span>計畫</span><span>已投入</span><span className="g">已投入、已排定與計畫</span></div>
          {load.map((l) => { const logged = d.logs.filter((x) => x.cat === l.cat && x.date >= mon && x.date <= addDays(mon, 6)).reduce((n, x) => n + x.min, 0) / 60; return <div key={l.cat} className={`ar${l.over ? ' over' : ''}`}><span>{catLabel(l.cat)}</span><Num id={`plan-${l.cat}`} label={`${catLabel(l.cat)}計畫時數`} value={plan[l.cat]} onChange={(h) => setPlan(l.cat, h)} placeholder="0" /><Num id={`used-${l.cat}`} label={`${catLabel(l.cat)}已投入時數`} value={Math.round((l.used / 60) * 100) / 100} onChange={(h) => setUsed(l.cat, h, logged)} placeholder="0" min={0} /><div className="g"><div className="alloctrack"><i className="u" style={{ width: `${(l.used / max) * 100}%` }} /><i className="a" style={{ width: `${(l.ahead / max) * 100}%` }} />{l.plan > 0 && <b style={{ left: `${(l.plan / max) * 100}%` }} />}</div><small>{l.over ? `超出 ${hrs(l.over)}` : l.ahead ? `還排了 ${hrs(l.ahead)}` : ''}</small></div></div>; })}
        </div>
        <p className="key"><span><i className="u" />已投入</span><span><i className="a" />已排定、還沒做</span><span><i className="p" />計畫</span></p>
        <p className="muted">有計時或補記的工時會自動加進「已投入」，也可以直接改總數。一週 168 小時，扣掉睡眠 {num(d.meta.sleep)} 小時，計畫了 {num(space.planned)} 小時。</p>
      </Sec>
      <Sec title="六種資源" act={<a href={href('data')}>設定上限</a>}><ul className="six">{sixResources(d, mon, now).map((r) => <li key={r.id} className={r.over ? 'over' : ''}><h3>{r.label}</h3><p><b>{r.use}</b> / {r.have}</p><div className="track"><i style={{ width: `${Math.min(100, (r.ratio ?? 0) * 100)}%` }} /></div><small>{r.over ? '已經超過。' : ''}{r.note}</small></li>)}</ul></Sec>
      <Planner mon={mon} isNow={mon === cur} />
      <div className="duo"><People mon={mon} week={week} /><Returns /></div>
      <Trend />
      <Logs mon={mon} />
    </>
  );
}
function Planner({ mon, isNow }: { mon: string; isNow: boolean }) {
  const d = useData(), now = today(), [over, setOver] = useState(''), here = d.tasks.filter((t) => t.week === mon), days = weekDays(mon), parked = new Set(d.projects.filter((p) => ['hold', 'done', 'dropped'].includes(p.status)).map((p) => p.id));
  const back = d.tasks.filter((t) => t.status !== 'done' && !t.week && !parked.has(t.projectId) && !(t.later && t.later > addDays(mon, 6))).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')), left = isNow ? d.tasks.filter((t) => t.status !== 'done' && t.week && t.week < mon && !parked.has(t.projectId)) : [];
  const drop = (day: string) => ({ onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(day); }, onDragLeave: () => setOver(''), onDrop: (e: DragEvent) => { e.preventDefault(); setOver(''); planTask(e.dataTransfer.getData('text/plain'), mon, day === 'any' ? '' : day); } });
  const card = (t: Task) => <article key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} className={t.status === 'done' ? 'done' : ''}><div className="row"><Tickbox t={t} /><button type="button" className="name" onClick={() => openDialog('task', { id: t.id })}>{t.at && `${t.at} `}{t.title}</button></div><p className="meta">{t.projectId && <span>{nameOf('projects', t.projectId)}</span>}{t.est > 0 && <span>{hrs(t.est)}</span>}</p>{t.status !== 'done' && <PlanSelect t={t} />}</article>;
  const col = (key: string, title: string, rows: Task[]) => { const m = rows.filter((t) => t.status !== 'done').reduce((n, t) => n + t.est, 0); return <section key={key} className={`${over === key ? 'over ' : ''}${key === now ? 'now' : ''}${rows.length ? '' : ' none'}`} {...drop(key)}><h3>{title}<small>{m ? hrs(m) : ''}</small></h3>{[...rows].sort((a, b) => (a.at || '99').localeCompare(b.at || '99')).map(card)}</section>; };
  return <Sec title="排進這一週" act={<Btn className="s" onClick={() => openDialog('task', { week: mon })}>新增任務</Btn>}>
    {left.length > 0 && <div className="notice2"><p>有 {left.length} 件之前排的還沒做完：{left.slice(0, 3).map((t) => t.title).join('、')}</p><Btn className="s" onClick={() => left.forEach((t) => planTask(t.id, mon))}>都移到這週</Btn><Btn className="s" onClick={() => left.forEach((t) => planTask(t.id, ''))}>放回還沒排</Btn></div>}
    <div className="weekgrid">{days.map((x) => col(x, `週${weekday(x)} ${shortDate(x)}`, here.filter((t) => t.day === x)))}{col('any', '未定日', here.filter((t) => !days.includes(t.day)))}</div>
    <h3 className="mt-7">還沒排的任務</h3>{back.length ? <ul className="list">{back.slice(0, 30).map((t) => <li key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} className="dragrow"><TaskRowPlain t={t} mon={mon} /></li>)}</ul> : <p className="muted">沒有等著排的任務。</p>}{back.length > 30 && <p className="muted">還有 {back.length - 30} 件，可以到專案頁查看。</p>}
  </Sec>;
}
function TaskRowPlain({ t, mon }: { t: Task; mon: string }) {
  const d = useData();
  return <><ul className="contents"><TaskRow t={t} d={d} plan={mon === mondayOf(today())} /></ul>{mon !== mondayOf(today()) && <Btn className="s" onClick={() => planTask(t.id, mon)}>排進這週</Btn>}</>;
}
function People({ mon, week }: { mon: string; week?: Week }) {
  const [v, setV] = useState({ n: '', w: '' }), list = week?.people ?? [], add = () => { if (v.n.trim()) { patchWeek(mon, (w) => ({ people: [...w.people, { id: newId(), name: v.n.trim(), need: v.w.trim(), done: false }] })); setV({ n: '', w: '' }); } };
  return <Sec title="這週想連結的人"><p className="muted">人脈也是資源。這裡只記錄，不會替你發送任何訊息。</p><ul className="list">{list.map((p) => <li key={p.id} className="line"><Check checked={p.done} onChange={(done) => patchWeek(mon, (w) => ({ people: w.people.map((x) => (x.id === p.id ? { ...x, done } : x)) }))}>{p.name}{p.need && <small className="muted">　{p.need}</small>}</Check><button type="button" className="icon" aria-label={`移除「${p.name}」`} onClick={() => patchWeek(mon, (w) => ({ people: w.people.filter((x) => x.id !== p.id) }))}><Trash2 size={17} /></button></li>)}</ul><div className="joinrow"><input id="pp-name" aria-label="對象" placeholder="名字" value={v.n} onChange={(e) => setV({ ...v, n: e.target.value })} /><input aria-label="想聊什麼" placeholder="想請教或合作什麼" value={v.w} onChange={(e) => setV({ ...v, w: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }} /><Btn onClick={add} disabled={!v.n.trim()}>加入</Btn></div></Sec>;
}
function Returns() {
  const d = useData(), now = today(), rows = d.brands.map((b) => ({ b, s: brandStats(d, b, now) })).filter((r) => r.s.min90 || r.s.income || r.s.cost).sort((a, b) => b.s.min90 - a.s.min90), lev = leverMinutes(d, now), total = lev.high + lev.low + lev.unknown, quiet = neglected(d, now);
  return <Sec title="投入換來什麼">{rows.length ? <table className="table"><thead><tr><th>近 90 天</th><th className="r">工時</th><th className="r">獲利</th><th className="r">每小時</th></tr></thead><tbody>{rows.map(({ b, s }) => <tr key={b.id}><td className="name"><a href={href('brand', b.id)}>{b.name}</a></td><td className="r">{num(s.min90 / 60)}</td><td className="r">{nt(s.profit)}</td><td className="r">{s.perHour === null ? '—' : nt(s.perHour)}</td></tr>)}</tbody></table> : <p className="muted">有工時或收支連到事業後，這裡會比較每個事業的投入與產出。</p>}
    {total > 0 && <p>近四週的任務工時裡，{hrs(lev.high)}用在長期累積較高的事，{hrs(lev.low)}用在累積較低的事{lev.unknown > 0 && `，${hrs(lev.unknown)}還沒標記`}。</p>}
    {quiet.length > 0 && <p className="muted">四週沒有進展的領域：{quiet.map((a) => a.name).join('、')}。</p>}</Sec>;
}
function Trend() {
  const d = useData(), rows = trend(d, today()), any = rows.some((r) => r.work + r.life > 0);
  if (!any) return null;
  return <Sec title="八週的工作與生活"><div className="chart"><ResponsiveContainer width="100%" height={240}><BarChart data={rows} margin={{ top: 8, right: 0, bottom: 0, left: -14 }} barCategoryGap="38%"><CartesianGrid stroke="var(--line)" vertical={false} /><XAxis dataKey="label" stroke="var(--line2)" tickLine={false} tick={{ fill: 'var(--soft)', fontSize: 13 }} /><YAxis stroke="none" tick={{ fill: 'var(--soft)', fontSize: 13 }} unit="" /><Tooltip cursor={{ fill: 'var(--wash)' }} content={({ payload, label }) => (payload?.length ? <div className="tip"><strong>{label} 那週</strong>{payload.map((p) => <span key={String(p.name)}>{p.name} {num(Number(p.value))} 小時</span>)}</div> : null)} /><Legend iconType="square" align="left" verticalAlign="top" height={32} formatter={(v) => <span style={{ color: 'var(--ink)' }}>{v}</span>} /><RBar dataKey="work" name="正職、副業、創作、學習" stackId="a" fill="var(--c1)" stroke="var(--paper)" strokeWidth={2} maxBarSize={24} isAnimationActive={false} /><RBar dataKey="life" name="運動、關係、獨處、休息" stackId="a" fill="var(--c2)" stroke="var(--paper)" strokeWidth={2} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} /></BarChart></ResponsiveContainer></div><details className="extra"><summary>看數字</summary><table className="table"><thead><tr><th>週</th><th className="r">工作類</th><th className="r">生活類</th></tr></thead><tbody>{rows.map((r) => <tr key={r.monday}><td>{r.label}</td><td className="r">{num(r.work)}</td><td className="r">{num(r.life)}</td></tr>)}</tbody></table></details></Sec>;
}
function Logs({ mon }: { mon: string }) {
  const d = useData(), rows = d.logs.filter((l) => l.date >= mon && l.date <= addDays(mon, 6)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  return <Sec title="工時紀錄" act={<Btn className="s" id="add-log" onClick={() => openDialog('log', { date: today() < mon || today() > addDays(mon, 6) ? mon : today() })}>補記工時</Btn>}>{rows.length ? <ul className="list">{rows.map((l) => <li key={l.id} className="line"><button type="button" className="name" onClick={() => openDialog('log', { id: l.id })}>{store.get('tasks', l.taskId)?.title || l.note || catLabel(l.cat)}</button><span className="muted">週{weekday(l.date)}，{catLabel(l.cat)}</span><b>{hrs(l.min)}</b></li>)}</ul> : <p className="muted">這週還沒有逐筆紀錄。</p>}</Sec>;
}
