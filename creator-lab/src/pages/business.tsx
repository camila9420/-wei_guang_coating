import { useEffect, useState } from 'react';
import type { Project } from '../lib/model.ts';
import { PROJECT_STATUS, TASKS } from '../lib/model.ts';
import { projectStats, sumStats, type Stats } from '../lib/money.ts';
import { store, useAll, useDoc, useMeta } from '../lib/store.ts';
import { byText, dateLabel, dueLabel, hours, nt, safeName, toCsv, today } from '../lib/util.ts';
import { Btn, download, Empty, go, href, openDialog, Search, Select, toast } from '../ui/kit.tsx';
import { removeDoc } from '../ui/actions.ts';

const statusLabel = (p: Project) => PROJECT_STATUS.find((s) => s.id === p.status)?.label ?? p.status;

export function Business() {
  const projects = useAll('projects'), logs = useAll('timelogs'), money = useAll('money');
  const [q, setQ] = useState(''), [st, setSt] = useState(''), [year, setYear] = useState(''), [sort, setSort] = useState('due');
  const hit = byText(q);
  const years = [...new Set(projects.map((p) => p.startDate.slice(0, 4)).filter(Boolean))].sort().reverse();
  const rows = projects.filter((p) => (!st || (st === 'unpaid' ? projectStats(p, logs, money).unpaid > 0 : p.status === st)) && (!year || p.startDate.startsWith(year)) && hit(p.name, p.client, p.type, p.note))
    .map((p) => ({ p, s: projectStats(p, logs, money) }))
    .sort((a, b) => (sort === 'due' ? (a.p.dueDate || '9999').localeCompare(b.p.dueDate || '9999') : sort === 'real' ? b.s.real - a.s.real : b.s.unpaid - a.s.unpaid) || b.p.createdAt - a.p.createdAt);
  const t = sumStats(rows.map((r) => r.s));
  const quote = rows.filter((r) => !['lead', 'lost'].includes(r.p.status)).reduce((n, r) => n + r.p.quote, 0);
  const csv = () => download(`專案損益_${today()}.csv`, toCsv([['專案', '客戶', '類型', '狀態', '報價', '含稅方式', '已收', '報價未收', '成本', '工時（小時）', '時薪成本', '工時成本', '現金利潤', '實際利潤', '每小時實賺', '開始', '交付'], ...rows.map(({ p, s }) => [p.name, p.client, p.type, statusLabel(p), p.quote, p.tax, s.received, s.unpaid, s.cost, Math.round(s.minutes / 6) / 10, p.rate, Math.round(s.labor), Math.round(s.cash), Math.round(s.real), s.perHour === null ? '' : Math.round(s.perHour), p.startDate, p.dueDate])]));
  return (
    <>
      <div className="head"><div><h1>商業管理</h1><p>報價不等於賺到的錢。把成本和自己的工時算進去，才看得出哪種案子值得接。</p></div><Btn kind="solid" id="new-project" onClick={() => openDialog('project')}>新增專案</Btn></div>
      {!projects.length ? <div className="sec"><Empty title="還沒有專案"><p>新增第一個專案，記下報價，再陸續補上收入、成本和工時。</p><Btn kind="solid" onClick={() => openDialog('project')}>新增專案</Btn></Empty></div> : <>
        <Timer />
        <div className="filters"><Search id="biz-q" value={q} onChange={setQ} placeholder="搜尋專案、客戶、備註" /><Select label="狀態" value={st} onChange={setSt} options={[{ value: '', label: '全部狀態' }, { value: 'unpaid', label: '還有款項沒收' }, ...PROJECT_STATUS.map((s) => ({ value: s.id, label: s.label }))]} /><Select label="年度" value={year} onChange={setYear} options={[{ value: '', label: '全部年度' }, ...years.map((y) => ({ value: y, label: `${y} 年` }))]} /><Select label="排序" value={sort} onChange={setSort} options={[{ value: 'due', label: '依交付日' }, { value: 'real', label: '依實際利潤' }, { value: 'unpaid', label: '依未收款' }]} /><Btn kind="text" onClick={() => void csv()}>匯出 CSV</Btn></div>
        <section className="cover" style={{ '--c': '#1233c4', '--ci': '#ffc2d1' } as React.CSSProperties}><dl className="figures"><div><dt>成案報價</dt><dd>{nt(quote)}</dd></div><div><dt>已收</dt><dd>{nt(t.received)}</dd></div><div><dt>報價未收</dt><dd>{nt(t.unpaid)}</dd></div><div><dt>成本</dt><dd>{nt(t.cost)}</dd></div><div><dt>工時</dt><dd>{hours(t.minutes)}</dd></div><div><dt>實際利潤</dt><dd>{nt(t.real)}</dd></div></dl></section>
        <div className="sec">{rows.length ? <table className="ledger stack"><thead><tr><th>專案</th><th>狀態</th><th>交付</th><th className="r">報價</th><th className="r">已收</th><th className="r">成本</th><th className="r">工時</th><th className="r">實際利潤</th></tr></thead><tbody>{rows.map(({ p, s }) => <tr key={p.id}><td className="full"><a className="title-link" href={href('project', p.id)}>{p.name}</a><span className="meta">{[p.client, p.type].filter(Boolean).join('，')}</span></td><td>{statusLabel(p)}</td><td data-l="交付">{p.dueDate ? <span className={p.dueDate < today() && ['quoted', 'active'].includes(p.status) ? 'bad' : ''}>{dateLabel(p.dueDate)}</span> : '未定'}</td><td className="r num" data-l="報價">{nt(p.quote)}</td><td className="r num" data-l="已收">{nt(s.received)}</td><td className="r num" data-l="成本">{nt(s.cost)}</td><td className="r num" data-l="工時">{hours(s.minutes)}</td><td className="r num" data-l="實際利潤"><b className={s.real < 0 ? 'bad' : ''}>{nt(s.real)}</b></td></tr>)}</tbody></table> : <Empty title="沒有符合的專案"><Btn onClick={() => { setQ(''); setSt(''); setYear(''); }}>清除條件</Btn></Empty>}
          <p className="muted small" style={{ marginTop: 14 }}>實際利潤＝已入帳收入 − 成本 − 工時 × 自己的時薪成本。還沒入帳的錢不計入。這是經營參考，不能取代報稅或會計帳。</p></div>
      </>}
    </>
  );
}

function useNow(on: boolean) { const [, f] = useState(0); useEffect(() => { if (!on) return; const t = setInterval(() => f((n) => n + 1), 1000); return () => clearInterval(t); }, [on]); }
/** 計時器存成文件，關掉頁面或換裝置都會繼續算。 */
function Timer({ projectId }: { projectId?: string }) {
  const { timer } = useMeta(), projects = useAll('projects');
  const live = projects.filter((p) => !['closed', 'lost'].includes(p.status));
  const [pid, setPid] = useState(projectId ?? ''), [task, setTask] = useState('剪輯');
  useNow(!!timer);
  if (timer) {
    const p = store.get('projects', timer.projectId), sec = Math.max(0, Math.floor((Date.now() - timer.startedAt) / 1000));
    const stop = (save: boolean) => {
      const minutes = Math.max(1, Math.round((Date.now() - timer.startedAt) / 60000));
      store.setMeta({ timer: null });
      if (save && p) { const d = new Date(timer.startedAt); const t = store.add('timelogs', { projectId: p.id, minutes, task: timer.task, date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }); toast(`已記錄 ${minutes} 分鐘`, { action: { label: '修改', run: () => openDialog('time', { id: t.id, projectId: p.id }) } }); }
    };
    return <div className="notice" role="timer"><p><b className="num">{Math.floor(sec / 3600)}:{String(Math.floor(sec / 60) % 60).padStart(2, '0')}:{String(sec % 60).padStart(2, '0')}</b>　{p?.name ?? '已刪除的專案'}，{timer.task}</p>{p && <Btn onClick={() => stop(true)}>停止並記錄</Btn>}<Btn kind="text" onClick={() => stop(false)}>不記錄</Btn></div>;
  }
  if (!live.length && !projectId) return null;
  return <div className="filters"><b>工時計時</b>{!projectId && <Select label="計時專案" value={pid} onChange={setPid} options={[{ value: '', label: '選擇專案' }, ...live.map((p) => ({ value: p.id, label: p.name }))]} />}<Select label="工作內容" value={task} onChange={setTask} options={TASKS} /><Btn id="timer-start" disabled={!pid} onClick={() => store.setMeta({ timer: { projectId: pid, task, startedAt: Date.now() } })}>開始計時</Btn></div>;
}

function Bars({ p, s }: { p: Project; s: Stats }) {
  const rows = [['報價', p.quote, 'var(--line)'], ['已收', s.received, 'var(--cobalt)'], ['成本', s.cost, 'var(--hot)'], ['工時成本', s.labor, '#ff9db5'], ['實際利潤', s.real, s.real < 0 ? 'var(--hot)' : 'var(--ink)']] as const;
  const max = Math.max(...rows.map((r) => Math.abs(r[1])), 1);
  return <div className="money-bars">{rows.map(([l, v, c]) => <div key={l}><span>{l}</span><i style={{ width: `${(Math.abs(v) / max) * 100}%`, '--k': c } as React.CSSProperties} /><b className={`num ${v < 0 ? 'bad' : ''}`}>{nt(v)}</b></div>)}</div>;
}

export function ProjectPage({ id }: { id: string }) {
  const p = useDoc('projects', id), logs = useAll('timelogs'), money = useAll('money');
  if (!p) return <div className="sec"><Empty title="找不到這個專案"><Btn onClick={() => go('business')}>回到商業管理</Btn></Empty></div>;
  const s = projectStats(p, logs, money);
  const L = logs.filter((t) => t.projectId === id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const M = money.filter((m) => m.projectId === id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const over = p.estHours > 0 ? s.minutes / 60 / p.estHours : 0;
  const csv = () => download(`${safeName(p.name)}_明細.csv`, toCsv([['類別', '日期', '項目', '金額', '小時', '狀態', '備註'], ...M.map((m) => [m.dir === 'in' ? '收入' : '成本', m.date, m.category, m.amount, '', m.dir === 'in' ? (m.settled ? '已入帳' : '未入帳') : m.settled ? '已付' : '未付', m.note]), ...L.map((t) => ['工時', t.date, t.task, '', Math.round((t.minutes / 60) * 100) / 100, '', t.note])]));
  const ledger = (dir: 'in' | 'out') => { const rows = M.filter((m) => m.dir === dir); return <section><div className="sechead"><h2>{dir === 'in' ? '收入' : '成本'}</h2><Btn id={`add-${dir}`} onClick={() => openDialog('money', { projectId: id, dir })}>新增{dir === 'in' ? '收入' : '成本'}</Btn></div>{rows.length ? <ul className="list">{rows.map((m) => <li key={m.id} className="item"><span className="main"><b className="num">{nt(m.amount)}</b>　{m.category}<span className="meta"><span>{dateLabel(m.date)}</span>{!m.settled && <span className="bad">{dir === 'in' ? `未入帳，${dueLabel(m.date)}` : '未付款'}</span>}{m.note && <span>{m.note}</span>}</span></span>{!m.settled && <Btn className="s" onClick={() => { store.patch('money', m.id, { settled: true, date: today() }); toast(dir === 'in' ? '已標記入帳' : '已標記付款'); }}>{dir === 'in' ? '已入帳' : '已付款'}</Btn>}<Btn kind="text" className="s" onClick={() => openDialog('money', { id: m.id, projectId: id, dir })}>編輯</Btn><Btn kind="text" className="s" onClick={() => void removeDoc('money', m.id, `${m.category} ${nt(m.amount)}`)}>刪除</Btn></li>)}</ul> : <p className="muted">還沒有紀錄。</p>}</section>; };
  return (
    <>
      <section className="cover split" style={{ '--c': '#1233c4', '--ci': '#ffc2d1' } as React.CSSProperties}>
        <div className="lead"><p className="crumb"><a href={href('business')}>商業管理</a></p><h1>{p.name}</h1><p>{[p.client, p.type, statusLabel(p), p.dueDate && `${dateLabel(p.dueDate)}交付`].filter(Boolean).join('，')}</p><div className="row"><Btn kind="solid" onClick={() => openDialog('project', { id })}>編輯專案</Btn><Btn onClick={() => void csv()}>匯出明細</Btn><Btn kind="text" onClick={() => void removeDoc('projects', id, p.name, () => go('business'))}>刪除</Btn></div></div>
        <dl className="figures"><div><dt>實際利潤</dt><dd>{nt(s.real)}</dd></div><div><dt>報價未收</dt><dd>{nt(s.unpaid)}</dd></div><div><dt>每小時實賺</dt><dd>{s.perHour === null ? '還沒有工時' : nt(s.perHour)}</dd></div></dl>
      </section>
      <div style={{ paddingTop: 18 }}><Timer projectId={id} /></div>
      <div className="sec cols">
        <section><h2 style={{ marginBottom: 14 }}>錢去了哪裡</h2><Bars p={p} s={s} /><p className="muted small" style={{ marginTop: 14 }}>報價{p.tax}。若報價全數收到，扣掉目前成本與工時後是 {nt(s.expected)}。{s.incoming > 0 && `另有 ${nt(s.incoming)} 已登記但未入帳。`}{p.estHours > 0 && `預估 ${p.estHours} 小時，已用 ${Math.round(over * 100)}%。`}</p>{over > 1 && <p className="flag" style={{ marginTop: 10 }}><span>工時已超過預估，考慮調整下次報價或範圍。</span></p>}{p.contact && <p style={{ marginTop: 12 }}>聯絡：{p.contact}</p>}{p.note && <p style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{p.note}</p>}</section>
        <section><div className="sechead"><h2>工時</h2><Btn id="add-time" onClick={() => openDialog('time', { projectId: id })}>新增工時</Btn></div>{L.length ? <ul className="list">{L.map((t) => <li key={t.id} className="item"><span className="main"><b className="num">{Math.round((t.minutes / 60) * 100) / 100} 小時</b>　{t.task}<span className="meta"><span>{dateLabel(t.date)}</span>{t.note && <span>{t.note}</span>}</span></span><Btn kind="text" className="s" onClick={() => openDialog('time', { id: t.id, projectId: id })}>編輯</Btn><Btn kind="text" className="s" onClick={() => void removeDoc('timelogs', t.id, `${t.task}工時`)}>刪除</Btn></li>)}</ul> : <p className="muted">還沒有紀錄。</p>}</section>
        {ledger('in')}{ledger('out')}
      </div>
    </>
  );
}
