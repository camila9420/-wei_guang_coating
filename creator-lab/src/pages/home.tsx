import type { Episode, Show } from '../lib/model.ts';
import { STAGES, stageIndex, stageLabel } from '../lib/model.ts';
import { store, useAll, useMeta } from '../lib/store.ts';
import { projectStats, sumStats } from '../lib/money.ts';
import { contrast, dateLabel, dayDiff, dueLabel, hours, nt, today } from '../lib/util.ts';
import { loadDemo } from '../lib/demo.ts';
import { Btn, go, href, openDialog, toast } from '../ui/kit.tsx';
import { coverStyle } from '../ui/forms.tsx';

const PINK = '#ffc2d1';

export function Equalizer({ eps, shows, bg = PINK }: { eps: Episode[]; shows: Show[]; bg?: string }) {
  const by = new Map(shows.map((s) => [s.id, s]));
  return (
    <div className="eq">
      <div className="lines" aria-hidden="true">{[...STAGES].reverse().map((s) => <span key={s.id}>{s.label}</span>)}</div>
      <div className="bars" role="list" aria-label="各單集製作進度">
        {eps.map((e) => {
          const s = by.get(e.showId);
          const c = s ? [s.color, s.accent, '#1233C4'].find((x) => contrast(x, bg) >= 1.6)! : '#1233C4';
          const text = contrast(c, '#FFFFFF') >= 3.2 ? '#FFFFFF' : '#10121F';
          return <a role="listitem" key={e.id} href={href('episode', e.id)} title={`${s?.name ?? ''} ${e.title}，${stageLabel(e.stage)}`} aria-label={`${s?.name ?? ''} 第 ${e.no} 集 ${e.title}，${stageLabel(e.stage)}`}><i style={{ height: `${((stageIndex(e.stage) + 1) / 7) * 100}%`, background: c, color: text }}>{e.no}</i></a>;
        })}
      </div>
      <p className="cap">{eps.length ? '一根柱子是一集，越高越接近上線。點柱子開啟單集。' : '這裡會出現你的進度聲譜：每一集是一根柱子，越高越接近上線。'}</p>
    </div>
  );
}

export function Home() {
  const shows = useAll('shows'), eps = useAll('episodes'), marks = useAll('marks'), pieces = useAll('pieces');
  const projects = useAll('projects'), logs = useAll('timelogs'), money = useAll('money'), meta = useMeta();
  const now = today();
  const open = eps.filter((e) => e.stage !== 'done').sort((a, b) => (a.publishDate || '9999').localeCompare(b.publishDate || '9999') || a.createdAt - b.createdAt);
  const recent = eps.filter((e) => e.stage === 'done').sort((a, b) => b.publishDate.localeCompare(a.publishDate)).slice(0, Math.max(0, 14 - open.length));
  const late = open.filter((e) => e.publishDate && e.publishDate < now);
  const week = open.filter((e) => e.publishDate && dayDiff(now, e.publishDate) >= 0 && dayDiff(now, e.publishDate) <= 7);
  const title = !shows.length ? '從第一個節目開始' : !eps.length ? '排下第一集' : late.length ? `${late.length} 集過了上線日還沒發布` : week.length ? `七天內有 ${week.length} 集要上線` : open.length ? `${open.length} 集正在製作` : '手上的單集都上線了';
  const next = late[0] ?? open[0];

  const due = [
    ...open.filter((e) => e.recordDate && stageIndex(e.stage) <= 2).map((e) => ({ id: `r${e.id}`, date: e.recordDate, what: '錄音', title: e.title, to: href('episode', e.id), show: e.showId })),
    ...open.filter((e) => e.publishDate).map((e) => ({ id: `p${e.id}`, date: e.publishDate, what: '上線', title: e.title, to: href('episode', e.id), show: e.showId })),
    ...projects.filter((p) => p.dueDate && ['quoted', 'active'].includes(p.status)).map((p) => ({ id: p.id, date: p.dueDate, what: '交付', title: p.name, to: href('project', p.id), show: p.showId })),
    ...money.filter((m) => m.dir === 'in' && !m.settled && m.date).map((m) => ({ id: m.id, date: m.date, what: '收款', title: `${store.get('projects', m.projectId)?.name ?? ''} ${nt(m.amount)}`, to: href('project', m.projectId), show: '' })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  const fresh = [...pieces.filter((p) => p.status === 'ready' && !p.uses.length && !p.needsCheck), ...marks.filter((m) => (m.fav || m.type === 'quote') && !m.uses.length && !pieces.some((p) => p.markId === m.id))].slice(0, 4);
  const sum = sumStats(projects.map((p) => projectStats(p, logs, money)));
  const backupDays = meta.lastBackupAt ? Math.floor((Date.now() - meta.lastBackupAt) / 864e5) : null;

  return (
    <>
      <section className={`cover split ${shows.length ? '' : 'full'}`}>
        <div className="lead">
          <p>{dateLabel(now, true)}</p>
          <h1>{title}</h1>
          {next ? <p>最近一集是{store.get('shows', next.showId)?.name && `《${store.get('shows', next.showId)!.name}》`}<a href={href('episode', next.id)}>{next.title}</a>，目前在{stageLabel(next.stage)}{next.publishDate && `，${dateLabel(next.publishDate)}上線`}。</p>
            : !shows.length ? <p>建立節目後，就能排單集、匯入逐字稿，把每一集變成短影音、貼文和可以重複使用的素材。</p> : <p>新增單集後，從企劃一路追到上線。</p>}
          <div className="row">
            {shows.length ? <Btn kind="solid" id="home-new-ep" onClick={() => openDialog('episode')}>新增單集</Btn> : <Btn kind="solid" id="home-new-show" onClick={() => openDialog('show')}>新增節目</Btn>}
            {shows.length > 0 && <Btn onClick={() => openDialog('transcript')}>匯入逐字稿</Btn>}
            {!shows.length && <Btn onClick={() => go('backup')}>匯入備份</Btn>}
            {!shows.length && <Btn kind="text" id="home-demo" onClick={() => void loadDemo().then(() => toast('已載入示範資料，可在「備份與設定」移除'))}>先用示範資料試試</Btn>}
          </div>
        </div>
        <Equalizer eps={[...open, ...recent].slice(0, 14)} shows={shows} />
      </section>

      {shows.length > 0 && <>
        <section className="sec cols" style={{ paddingTop: 40 }}>
          <div>
            <h2 style={{ marginBottom: 14 }}>接下來的日程</h2>
            {due.length ? <ul className="list">{due.map((d) => <li key={d.id} className="item"><span className="num" style={{ width: 92 }}><b className={d.date < now ? 'bad' : ''}>{dueLabel(d.date)}</b></span><span className="main"><a href={d.to}>{d.title}</a><span className="meta"><span>{d.what}</span><span>{dateLabel(d.date)}</span>{store.get('shows', d.show) && <span>{store.get('shows', d.show)!.name}</span>}</span></span></li>)}</ul>
              : <div className="empty"><p>目前沒有排定的日期。在單集裡填上錄音日或上線日，就會出現在這裡。</p></div>}
          </div>
          <div>
            <h2 style={{ marginBottom: 14 }}>做好了還沒用的素材</h2>
            {fresh.length ? <ul className="list">{fresh.map((f) => <li key={f.id} className="clip"><blockquote className="clamp">{f.text}</blockquote><div className="item"><span className="main meta"><span>{store.get('episodes', f.epId)?.title}</span></span><Btn kind="text" onClick={() => openDialog('use', { kind: 'epId' in f && 'evidence' in f ? 'pieces' : 'marks', id: f.id })}>記錄使用</Btn></div></li>)}</ul>
              : <div className="empty"><p>標成「可發布」的內容，或在逐字稿標記的金句，還沒用過的會集中在這裡。</p><Btn onClick={() => go(eps.length ? 'transcripts' : 'episodes')}>{eps.length ? '打開逐字稿' : '看單集'}</Btn></div>}
          </div>
        </section>
        <section className="sec">
          <div className="sechead"><h2>節目</h2><a href={href('shows')}>全部節目</a></div>
          <Rack shows={shows.filter((s) => s.status === 'active').slice(0, 4)} eps={eps} />
        </section>
        {projects.length > 0 && <section className="sec">
          <div className="sechead"><h2>商業現況</h2><a href={href('business')}>全部專案</a></div>
          <dl className="figures"><div><dt>已收</dt><dd>{nt(sum.received)}</dd></div><div><dt>報價未收</dt><dd>{nt(sum.unpaid)}</dd></div><div><dt>扣掉成本與工時</dt><dd>{nt(sum.real)}</dd></div><div><dt>累計工時</dt><dd>{hours(sum.minutes)}</dd></div></dl>
        </section>}
        <section className="sec"><p className="muted small">{backupDays === null ? '還沒有下載過備份。' : backupDays ? `上次備份是 ${backupDays} 天前。` : '今天已經備份過。'} <a href={href('backup')}>備份與設定</a></p></section>
      </>}
    </>
  );
}

export function Rack({ shows, eps }: { shows: Show[]; eps: Episode[] }) {
  return <div className="rack">{shows.map((s) => {
    const mine = eps.filter((e) => e.showId === s.id).sort((a, b) => a.createdAt - b.createdAt);
    return <a key={s.id} href={href('show', s.id)} style={coverStyle(s)}><h3>{s.name}</h3>{s.tagline && <p>{s.tagline}</p>}<div className="wave" aria-hidden="true">{mine.slice(-16).map((e) => <i key={e.id} style={{ height: `${((stageIndex(e.stage) + 1) / 7) * 100}%` }} />)}</div><div className="info"><span>{s.kind}</span><span>{mine.length} 集</span></div></a>;
  })}</div>;
}
