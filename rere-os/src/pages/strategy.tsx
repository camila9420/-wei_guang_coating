import { useState } from 'react';
import type { Area, Goal } from '../lib/model.ts';
import { GOAL_LEVEL } from '../lib/model.ts';
import { store, useData } from '../lib/store.ts';
import { areaProgress, focusOf, goalProgress, neglected, reviewDue } from '../lib/calc.ts';
import { dateLabel, newId, periodLabel, quartersOf, today } from '../lib/util.ts';
import { removeWithUndo } from '../ui/actions.ts';
import { GoalLine, Head, Mandala, Sec, YearMandala } from '../ui/bits.tsx';
import { Area as Text, Btn, Empty, Field, go, href, Input, openDialog, Select } from '../ui/kit.tsx';

export function StrategyPage() {
  const d = useData(), now = today(), f = focusOf(now, d.meta.year), quiet = neglected(d, now), areas = [...d.areas].sort((a, b) => a.order - b.order);
  const month = d.goals.filter((g) => g.level === 'month' && g.period === f.month && g.status !== 'dropped').sort((a, b) => +b.focus - +a.focus);
  return (
    <>
      <Head title="人生戰略" about="中央是這一年的核心，八個方向各自往下拆成季度、月份與任務。點格子進入領域。"><Btn kind="solid" id="new-goal" onClick={() => openDialog('goal')}>新增目標</Btn></Head>
      <div className="split">
        <YearMandala />
        <div>
          <Sec title={`${d.meta.year} 四季的核心戰略`}><div className="quarters">{quartersOf(d.meta.year).map((q) => <Field key={q} label={`第 ${q.slice(-1)} 季${q === f.quarter ? (f.state === 'ahead' ? '（即將開始）' : '（現在）') : ''}`} htmlFor={`qf-${q}`}><Text id={`qf-${q}`} rows={1} placeholder="這一季最重要的一件事" value={d.meta.quarterFocus[q] ?? ''} onChange={(v) => store.setMeta({ quarterFocus: { ...store.meta().quarterFocus, [q]: v } })} /></Field>)}</div></Sec>
          <Sec title={periodLabel(f.month)} act={<button type="button" className="link" onClick={() => openDialog('goal', { level: 'month', period: f.month })}>新增月度行動</button>}>{month.length ? month.map((g) => <GoalLine key={g.id} g={g} d={d}><Btn className="s" pressed={g.focus} disabled={!g.focus && month.filter((x) => x.focus).length >= 3} title={!g.focus && month.filter((x) => x.focus).length >= 3 ? '一個月最多三個重點' : undefined} onClick={() => store.patch('goals', g.id, { focus: !g.focus })}>{g.focus ? '重點' : '設為重點'}</Btn></GoalLine>) : <p className="muted">從季度里程碑按「拆解」，或直接新增月度行動。</p>}</Sec>
        </div>
      </div>
      {quiet.length > 0 && <Sec title="最近四週比較安靜的領域"><p className="muted">這些領域有目標，但四週內沒有完成任務、工時或檢討。不一定要處理，只是讓你知道。</p><p className="tags">{quiet.map((a) => <a key={a.id} className="tag" href={href('area', a.id)}>{a.name}</a>)}</p></Sec>}
      <Sec title="所有領域" act={areas.length < 8 ? <button type="button" className="link" onClick={() => { const a = store.add('areas', { name: '新領域', order: areas.length }); go('area', a.id); }}>新增領域</button> : undefined}>
        <ul className="list">{areas.map((a) => { const p = areaProgress(d, a.id, d.meta.year, now), n = d.goals.filter((g) => g.areaId === a.id && g.level === 'year' && g.period === String(d.meta.year) && g.status !== 'dropped').length; return <li key={a.id} className="line"><a className="name" href={href('area', a.id)}>{a.name}</a><span className="muted">{n ? `${n} 個年度目標` : '還沒有年度目標'}{reviewDue(d, a.id, now) && '，可以檢討了'}</span><b>{p.pct === null ? '—' : `${p.pct}%`}</b></li>; })}</ul>
      </Sec>
    </>
  );
}

function Branch({ g, depth = 0 }: { g: Goal; depth?: number }) {
  const d = useData(), kids = d.goals.filter((x) => x.parentId === g.id && x.status !== 'dropped').sort((a, b) => a.period.localeCompare(b.period) || a.createdAt - b.createdAt), projects = d.projects.filter((p) => p.goalId === g.id && p.status !== 'dropped'), tasks = d.tasks.filter((t) => t.goalId === g.id && !t.projectId);
  if (depth > 3) return null;
  return (
    <li className={`branch ${g.level}`}>
      <GoalLine g={g} d={d} pre={g.level === 'year' ? GOAL_LEVEL.year : periodLabel(g.period)}><div className="row">{g.level !== 'month' && <Btn className="s" onClick={() => openDialog('split', { id: g.id })}>拆解</Btn>}<Btn className="s" onClick={() => openDialog('project', { goalId: g.id, status: 'idea' })}>加專案</Btn><Btn className="s" onClick={() => openDialog('task', { goalId: g.id })}>加任務</Btn></div></GoalLine>
      {(projects.length > 0 || tasks.length > 0) && <p className="tags">{projects.map((p) => <a key={p.id} className="tag" href={href('project', p.id)}>專案：{p.name}</a>)}{tasks.map((t) => <button type="button" key={t.id} className="tag" onClick={() => openDialog('task', { id: t.id })}>{t.status === 'done' ? '已完成' : '任務'}：{t.title}</button>)}</p>}
      {kids.length > 0 && <ul>{kids.map((k) => <Branch key={k.id} g={k} depth={depth + 1} />)}</ul>}
    </li>
  );
}
export function AreaPage({ id }: { id: string }) {
  const d = useData(), a = d.areas.find((x) => x.id === id), [note, setNote] = useState(''), now = today();
  if (!a) return <Empty title="找不到這個領域"><p>可能已經刪除。</p><Btn onClick={() => go('strategy')}>回到人生戰略</Btn></Empty>;
  const set = (p: Partial<Area>) => store.patch('areas', a.id, p), goals = d.goals.filter((g) => g.areaId === a.id && g.level === 'year' && g.period === String(d.meta.year) && g.status !== 'dropped').sort((x, y) => x.createdAt - y.createdAt);
  const loose = d.goals.filter((g) => g.areaId === a.id && g.level !== 'year' && g.period.startsWith(String(d.meta.year)) && g.status !== 'dropped' && !d.goals.some((x) => x.id === g.parentId));
  const add = () => openDialog('goal', { level: 'year', areaId: a.id }), sorted = [...d.areas].sort((x, y) => x.order - y.order), at = sorted.findIndex((x) => x.id === a.id);
  const save = () => { if (note.trim()) { set({ reviews: [{ id: newId(), date: now, text: note.trim() }, ...a.reviews] }); setNote(''); } };
  return (
    <>
      <p className="crumb"><a href={href('strategy')}>人生戰略</a></p>
      <div className="split">
        <Mandala label={`${a.name} 的九宮格`} center={{ top: String(d.meta.year), title: a.name, note: a.vision.split('\n')[0], onClick: () => go('strategy'), act: '回到全年' }} cells={[...goals.slice(0, 8).map((g) => { const p = goalProgress(d, g, now); return { id: g.id, title: g.title, pct: p.pct, why: p.why, onClick: () => openDialog('goal', { id: g.id }) }; }), ...(goals.length < 8 ? [{ id: 'add', title: '新增年度目標', pct: null, onClick: add, empty: true }] : [])]} />
        <div className="inlineform">
          <Field label="領域名稱" htmlFor="ar-name"><Input id="ar-name" value={a.name} onChange={(name) => set({ name })} className="title" /></Field>
          <Field label="長期願景" htmlFor="ar-vision"><Text id="ar-vision" rows={2} value={a.vision} onChange={(vision) => set({ vision })} placeholder="如果一切順利，這個領域會是什麼樣子" /></Field>
          <Field label="怎樣算成功" htmlFor="ar-metric"><Text id="ar-metric" rows={1} value={a.metric} onChange={(metric) => set({ metric })} /></Field>
          <Field label="需要的資源" htmlFor="ar-res"><Text id="ar-res" rows={1} value={a.resources} onChange={(resources) => set({ resources })} /></Field>
          <Field label="可能的阻礙" htmlFor="ar-obs"><Text id="ar-obs" rows={1} value={a.obstacles} onChange={(obstacles) => set({ obstacles })} /></Field>
        </div>
      </div>
      <Sec title="從年度到每一天" act={<Btn kind="solid" id="area-new-goal" onClick={add}>新增年度目標</Btn>}>
        {goals.length || loose.length ? <ul className="tree">{[...goals, ...loose].map((g) => <Branch key={g.id} g={g} />)}</ul> : <Empty title="還沒有年度目標"><p>先寫一個就好。建立後可以一次拆成四季。</p></Empty>}
      </Sec>
      <Sec title="定期檢討" act={<Select label="檢討頻率" className="mini" value={a.reviewEvery} onChange={(v) => set({ reviewEvery: v as 'month' })} options={[{ value: 'month', label: '每月' }, { value: 'quarter', label: '每季' }]} />}>
        <div className="joinrow"><textarea id="ar-review" aria-label="檢討內容" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="最近這個領域如何？想調整什麼？" /><Btn onClick={save} disabled={!note.trim()}>存下</Btn></div>
        <ul className="reviews">{a.reviews.map((r) => <li key={r.id}><small>{dateLabel(r.date)}</small><p>{r.text}</p><Btn kind="text" className="s" onClick={() => set({ reviews: a.reviews.filter((x) => x.id !== r.id) })}>刪除</Btn></li>)}</ul>
      </Sec>
      <div className="row endrow"><Btn disabled={at <= 0} onClick={() => { const b = sorted[at - 1]; set({ order: b.order }); store.patch('areas', b.id, { order: a.order === b.order ? a.order + 1 : a.order }); }}>九宮格往前移</Btn><Btn disabled={at >= sorted.length - 1} onClick={() => { const b = sorted[at + 1]; set({ order: b.order }); store.patch('areas', b.id, { order: a.order === b.order ? a.order - 1 : a.order }); }}>往後移</Btn><Btn kind="text" onClick={() => removeWithUndo('areas', a.id, a.name, () => go('strategy'))}>刪除領域</Btn></div>
    </>
  );
}
