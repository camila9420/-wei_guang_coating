import { useState } from 'react';
import { Play } from 'lucide-react';
import type { Mode } from '../lib/model.ts';
import { CATS, MODES } from '../lib/model.ts';
import { store, useData } from '../lib/store.ts';
import { canWait, energyNow, focusOf, growthActive, monthMoney, notices, projectProgress, rank, receivables, weekLoad, yearProgress } from '../lib/calc.ts';
import { loadDemo } from '../lib/demo.ts';
import { addDays, dateLabel, dueLabel, hrs, mondayOf, monthOf, nt, periodLabel, shortDate, today } from '../lib/util.ts';
import { startTimer } from '../ui/actions.ts';
import { Bar, Chain, GoalLine, Notices, Sec, Tickbox, YearMandala } from '../ui/bits.tsx';
import { Btn, go, href, openDialog, toast } from '../ui/kit.tsx';

export function HomePage() {
  const d = useData(), now = today(), [all, setAll] = useState(false);
  if (!d.meta.star && !d.areas.length) return <Welcome />;
  const f = focusOf(now, d.meta.year), yp = yearProgress(now), mode = d.meta.mode, mon = mondayOf(now), ranked = rank(d, now), top = ranked.slice(0, 3), wait = canWait(d, now, ranked), notes = notices(d, now), load = weekLoad(d, mon);
  const work = load.filter((l) => l.cat === 'side' || l.cat === 'create'), plan = work.reduce((n, l) => n + l.plan, 0), used = work.reduce((n, l) => n + l.load, 0);
  const mm = monthMoney(d, monthOf(now)), owed = receivables(d), grow = growthActive(d), active = d.projects.filter((p) => p.status === 'active');
  const monthGoals = d.goals.filter((g) => g.level === 'month' && g.period === f.month && g.status !== 'dropped').sort((a, b) => +b.focus - +a.focus).slice(0, 3);
  const soon = [...d.tasks.filter((t) => t.status !== 'done' && t.due && t.due <= addDays(now, 14)).map((t) => ({ id: t.id, date: t.due, text: t.title, sub: '任務', open: () => openDialog('task', { id: t.id }) })), ...owed.filter((m) => m.date && m.date <= addDays(now, 14)).map((m) => ({ id: m.id, date: m.date, text: `${m.who || m.note || '待收款'} ${nt(m.amount)}`, sub: '待收款', open: () => openDialog('money', { id: m.id }) })), ...d.projects.flatMap((p) => (p.status === 'active' ? p.milestones.filter((m) => !m.done && m.due && m.due <= addDays(now, 14)).map((m) => ({ id: m.id, date: m.due, text: m.title, sub: p.name, open: () => go('project', p.id) })) : []))].sort((a, b) => a.date.localeCompare(b.date));
  const ideas = d.inbox.filter((i) => i.type === 'idea' && i.state !== 'done').sort((a, b) => b.createdAt - a.createdAt).slice(0, 4), energy = energyNow(d, now);
  const tiny = <p className="yearline">{dateLabel(now, true)}<span>{f.state === 'ahead' ? `${d.meta.year} 年度還有 ${f.daysToStart} 天開始` : f.state === 'past' ? `${d.meta.year} 年度已結束` : `今年第 ${yp.day} 天，過了 ${yp.pct}%`}</span></p>;
  return (
    <>
      <section className={`field-top ${mode}`}>
        <div className="topline">{tiny}<div className="modes" role="group" aria-label="工作模式">{MODES.map((m) => <button type="button" key={m.id} aria-pressed={mode === m.id} title={m.about} onClick={() => store.setMeta({ mode: m.id as Mode })}>{m.label}</button>)}</div></div>
        <div className="lead">
          <div className="three">
            <h1>{top.length ? (top.length === 1 ? '今天先做這一件' : `今天先做這${top.length === 2 ? '兩' : '三'}件`) : '今天沒有待辦'}</h1>
            <p className="about">{MODES.find((m) => m.id === mode)!.about}<label className="energy">今天的精力<select id="energy" value={energy} onChange={(e) => store.setMeta({ energy: e.target.value as 'low', energyDate: now })}><option value="low">低</option><option value="mid">普通</option><option value="high">好</option></select></label></p>
            <ol>{top.map(({ task: t, reasons, pinned, score }) => <li key={t.id} data-id={t.id}><Tickbox t={t} /><div><button type="button" className="big" onClick={() => openDialog('task', { id: t.id })}>{t.title}</button><p className="why" title={`排序分數 ${score}`}>{reasons.length ? reasons.join('，') : '目前沒有其他更急的事'}</p><div className="row"><button type="button" onClick={() => startTimer(t.id)} disabled={d.meta.timerTask === t.id}><Play size={15} />{d.meta.timerTask === t.id ? '計時中' : '開始'}</button><button type="button" onClick={() => { store.patch('tasks', t.id, { later: addDays(now, 1), pin: '' }); toast('今天先放下，明天再出現', { action: { label: '復原', run: () => store.patch('tasks', t.id, { later: t.later, pin: t.pin }) } }); }}>今天不做</button>{pinned && <button type="button" onClick={() => store.patch('tasks', t.id, { pin: '' })}>取消指定</button>}</div></div></li>)}</ol>
            {!top.length && <div className="row"><Btn kind="solid" id="home-new-task" onClick={() => openDialog('task')}>新增任務</Btn><Btn onClick={() => go('inbox')}>整理收件匣</Btn></div>}
            {ranked.length > 3 && <button type="button" className="under" aria-expanded={all} onClick={() => setAll(!all)}>{all ? '收起' : `看其餘 ${ranked.length - 3} 件，或自己指定`}</button>}
          </div>
          <div className="north"><YearMandala small /></div>
        </div>
      </section>
      {all && <Sec title="其他任務的順序" act={<a href={href('data')}>調整排序規則</a>}><ul className="list">{ranked.slice(3, 23).map(({ task: t, reasons, score }) => <li key={t.id} className="task"><Tickbox t={t} /><div className="main"><button type="button" className="name" onClick={() => openDialog('task', { id: t.id })}>{t.title}</button><p className="meta"><span>{reasons.join('，') || '沒有期限也沒有連到目標'}</span><span>{score} 分</span></p><Chain d={d} t={t} /></div><Btn className="s" onClick={() => { store.patch('tasks', t.id, { pin: now }); setAll(false); scrollTo(0, 0); }}>今天要做</Btn></li>)}</ul></Sec>}

      <dl className="now">
        <div><dt>這週副業與創作</dt><dd>{plan ? <>{hrs(Math.max(0, plan - used))}<small>還可以安排，計畫 {hrs(plan)}</small></> : <a href={href('week')}>設定可用時間</a>}</dd></div>
        <div><dt>{+now.slice(5, 7)} 月已入帳</dt><dd>{nt(mm.in)}<small>{mm.any ? `扣掉已付支出是 ${nt(mm.net)}` : '還沒有收支紀錄'}</small></dd></div>
        <div><dt>等待入帳</dt><dd>{nt(owed.reduce((n, m) => n + m.amount, 0))}<small>{owed.length ? `${owed.length} 筆，最近一筆 ${owed[0].date ? shortDate(owed[0].date) : '未定'}` : '目前沒有待收款'}</small></dd></div>
        <div><dt>成長型專案</dt><dd>{grow.length} / {d.meta.growthLimit}<small>{grow.length < d.meta.growthLimit ? '還有餘裕，不急著填滿' : '注意力已經滿了'}</small></dd></div>
      </dl>

      <div className="duo">
        <Sec title="正往哪裡前進" act={<a href={href('strategy')}>人生戰略</a>}>
          <button type="button" className="focusline" onClick={() => go('strategy')}><small>{periodLabel(f.quarter)}的核心戰略</small>{d.meta.quarterFocus[f.quarter] || '還沒寫下，點這裡設定'}</button>
          <h3>{+f.month.slice(5)} 月的優先目標</h3>
          {monthGoals.length ? monthGoals.map((g) => <GoalLine key={g.id} g={g} d={d} />) : <p className="muted">還沒有這個月的目標。<button type="button" className="link" onClick={() => openDialog('goal', { level: 'month', period: f.month, focus: true })}>新增一個</button></p>}
          {active.length > 0 && <><h3>進行中的專案</h3>{active.slice(0, 5).map((p) => { const pr = projectProgress(d, p); return <div className="goal" key={p.id}><div className="main"><a className="name" href={href('project', p.id)}>{p.name}</a><Bar p={pr} label={p.name} /></div></div>; })}</>}
        </Sec>
        <div>
          <Sec title="需要處理的風險"><Notices list={notes} empty="目前沒有需要特別留意的事。" /></Sec>
          <Sec title="可以先不做">{wait.length ? <ul className="wait">{wait.map(({ task: t, why }) => <li key={t.id}><div><strong>{t.title}</strong><small>{why}</small></div><Btn className="s" onClick={() => { store.patch('tasks', t.id, { later: addDays(mon, 7), week: '', day: '' }); toast('已移到下週再看', { action: { label: '復原', run: () => store.patch('tasks', t.id, { later: t.later, week: t.week, day: t.day }) } }); }}>下週再看</Btn></li>)}</ul> : <p className="muted">任務還不多，目前不需要取捨。</p>}</Sec>
        </div>
      </div>

      <div className="tri">
        <Sec title="本週生活平衡" act={<a href={href('week')}>資源配置</a>}>{load.some((l) => l.plan || l.used) ? <ul className="balance">{CATS.map((c, i) => { const l = load[i], max = Math.max(l.plan, l.used, 1); return <li key={c.id}><span>{c.label}</span><div className="track"><i style={{ width: `${(l.used / max) * 100}%` }} /></div><small>{hrs(l.used).replace(' 小時', '')}{l.plan ? ` / ${hrs(l.plan)}` : ' 小時'}</small></li>; })}</ul> : <p className="muted">設定每週時間後，這裡會顯示工作、關係與休息各用了多少。</p>}</Sec>
        <Sec title="接下來兩週">{soon.length ? <ul className="soon">{soon.slice(0, 7).map((x) => <li key={x.id}><b>{dueLabel(x.date)}</b><button type="button" onClick={x.open}>{x.text}</button><small>{x.sub}</small></li>)}</ul> : <p className="muted">兩週內沒有期限。</p>}</Sec>
        <Sec title="最近的靈感" act={<button type="button" className="link" onClick={() => openDialog('capture', { type: 'idea' })}>記一個</button>}>{ideas.length ? <ul className="ideas">{ideas.map((i) => <li key={i.id}><a href={href('inbox')}>{i.text}</a></li>)}</ul> : <p className="muted">還沒有靈感。想到什麼就按「快速收集」。</p>}</Sec>
      </div>
    </>
  );
}
function Welcome() {
  return <section className="field-top grow welcome"><div className="lead"><div className="three"><h1>先寫下這一年，<br />你想成為什麼樣的人</h1><p className="about">一句話就能開始。八個人生領域會先幫你排好，名稱都可以改。其他設定等你需要時再填。</p><div className="row"><Btn kind="solid" id="start" onClick={() => openDialog('star')}>寫下年度核心</Btn><Btn onClick={() => go('data')}>匯入資料</Btn><button type="button" className="under" id="demo" onClick={() => { loadDemo(); toast('已載入示範資料，可在「設定與備份」清除'); }}>先用示範資料看看</button></div></div><div className="north" aria-hidden="true"><div className="mandala small">{Array.from({ length: 9 }, (_, i) => <span key={i} className={`cell ${i === 4 ? 'core' : 'blank'}`} />)}</div></div></div></section>;
}
