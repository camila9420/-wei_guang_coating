import { useState, type ReactNode } from 'react';
import type { CheckItem, Episode, Stage } from '../lib/model.ts';
import { PLATFORM_OPTIONS, STAGES, stageIndex, stageLabel } from '../lib/model.ts';
import { store, useAll, useDoc } from '../lib/store.ts';
import { byText, dateLabel, dueLabel, isHttp, newId, speakSeconds, splitTags, stamp, toCsv, today } from '../lib/util.ts';
import { Area, Btn, Check, copy, download, Empty, Field, go, href, Input, openDialog, Search, Select, Tabs, usePref } from '../ui/kit.tsx';
import { moveStage, removeDoc } from '../ui/actions.ts';
import { coverStyle } from '../ui/forms.tsx';

const Dot = ({ showId }: { showId: string }) => { const s = store.get('shows', showId); return s ? <span><span className="dot" style={{ '--d': s.color } as React.CSSProperties} />{s.name}</span> : null; };

export function EpisodeRows({ eps }: { eps: Episode[] }) {
  return <ul className="list">{eps.map((e) => {
    const late = e.stage !== 'done' && e.publishDate && e.publishDate < today();
    return <li key={e.id} className="item"><span className="main"><a href={href('episode', e.id)}>{e.no && `EP${e.no} `}{e.title || '未命名單集'}</a><span className="meta"><Dot showId={e.showId} />{e.guest && <span>來賓 {e.guest}</span>}{e.publishDate && <span className={late ? 'bad' : ''}>{dateLabel(e.publishDate)}上線{e.stage !== 'done' && `，${dueLabel(e.publishDate)}`}</span>}{e.tags.map((t) => <span key={t}>#{t}</span>)}</span></span>
      <Select label={`${e.title} 的階段`} className="stage-sel" value={e.stage} onChange={(s) => moveStage(e, s as Stage)} options={STAGES.map((s) => ({ value: s.id, label: s.label }))} /></li>;
  })}</ul>;
}

export function Episodes() {
  const eps = useAll('episodes'), shows = useAll('shows');
  const [q, setQ] = useState(''), [show, setShow] = useState(''), [stage, setStage] = useState('');
  const [view, setView] = usePref<'board' | 'list'>('epView', 'board');
  const [sort, setSort] = usePref<'date' | 'new'>('epSort', 'date');
  const [over, setOver] = useState<Stage | null>(null);
  const hit = byText(q);
  const list = eps.filter((e) => (!show || e.showId === show) && (!stage || e.stage === stage) && hit(e.title, e.no, e.guest, e.angle, e.tags.join(' '), store.get('shows', e.showId)?.name))
    .sort((a, b) => (sort === 'date' ? (a.publishDate || '9999').localeCompare(b.publishDate || '9999') : 0) || b.createdAt - a.createdAt);
  const csv = () => download(`單集清單_${today()}.csv`, toCsv([['節目', '集數', '標題', '階段', '來賓', '錄音日期', '上線日期', '長度', '標籤', '切角'], ...list.map((e) => [store.get('shows', e.showId)?.name ?? '', e.no, e.title, stageLabel(e.stage), e.guest, e.recordDate, e.publishDate, e.duration, e.tags.join('、'), e.angle])]));
  return (
    <>
      <div className="head"><div><h1>單集製作</h1><p>從企劃到上線的每一步。拖曳到其他欄，或用選單改階段。</p></div><Btn kind="solid" id="new-ep" onClick={() => openDialog('episode')}>新增單集</Btn></div>
      {eps.length > 0 && <div className="filters">
        <Search id="eps-q" value={q} onChange={setQ} placeholder="搜尋標題、來賓、標籤" />
        <Select label="節目" value={show} onChange={setShow} options={[{ value: '', label: '全部節目' }, ...shows.map((s) => ({ value: s.id, label: s.name }))]} />
        <Select label="階段" value={stage} onChange={setStage} options={[{ value: '', label: '全部階段' }, ...STAGES.map((s) => ({ value: s.id, label: s.label }))]} />
        <Select label="排序" value={sort} onChange={(v) => setSort(v as 'date')} options={[{ value: 'date', label: '依上線日' }, { value: 'new', label: '依建立時間' }]} />
        <span className="row"><Btn pressed={view === 'board'} onClick={() => setView('board')}>看板</Btn><Btn pressed={view === 'list'} onClick={() => setView('list')}>清單</Btn><Btn kind="text" onClick={() => void csv()}>匯出 CSV</Btn></span>
      </div>}
      {!eps.length ? <div className="sec"><Empty title="還沒有單集"><p>{shows.length ? '新增第一集，就能開始寫企劃和訪綱。' : '先建立節目，再新增單集。'}</p><Btn kind="solid" onClick={() => openDialog(shows.length ? 'episode' : 'show')}>{shows.length ? '新增單集' : '新增節目'}</Btn></Empty></div>
        : !list.length ? <div className="sec"><Empty title="沒有符合的單集"><Btn onClick={() => { setQ(''); setShow(''); setStage(''); }}>清除條件</Btn></Empty></div>
        : view === 'list' ? <div className="sec"><EpisodeRows eps={list} /></div>
        : <div className="board">{STAGES.filter((s) => !stage || s.id === stage).map((s) => {
            const col = list.filter((e) => e.stage === s.id);
            return <section key={s.id} className={over === s.id ? 'over' : ''} onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); setOver(null); const ep = store.get('episodes', e.dataTransfer.getData('text/plain')); if (ep) moveStage(ep, s.id); }}>
              <h3>{s.label} <span className="muted small">{col.length}</span></h3>
              {col.map((e) => <article key={e.id} draggable onDragStart={(d) => { d.dataTransfer.setData('text/plain', e.id); d.dataTransfer.effectAllowed = 'move'; }}>
                <a className="title-link" href={href('episode', e.id)} draggable={false}>{e.no && `EP${e.no} `}{e.title || '未命名單集'}</a>
                <span className="meta"><Dot showId={e.showId} /></span>
                {e.publishDate && <span className={`small ${e.stage !== 'done' && e.publishDate < today() ? 'bad' : 'muted'}`}>{dateLabel(e.publishDate)}{e.stage !== 'done' && `，${dueLabel(e.publishDate)}`}</span>}
                <Select label={`${e.title} 的階段`} value={e.stage} onChange={(v) => moveStage(e, v as Stage)} options={STAGES.map((x) => ({ value: x.id, label: x.label }))} />
              </article>)}
            </section>;
          })}</div>}
    </>
  );
}

/** 單集三個工作面共用的刊頭。 */
export function EpisodeHead({ ep, tab, children }: { ep: Episode; tab: 'episode' | 'transcript' | 'remix'; children?: ReactNode }) {
  const s = store.get('shows', ep.showId);
  const t = useDoc('transcripts', ep.id);
  const n = useAll('pieces').filter((p) => p.epId === ep.id).length;
  return (
    <>
      <section className="cover" style={{ ...(s ? coverStyle(s) : {}), paddingBlock: 'clamp(20px, 2.6vw, 34px)' }}>
        <p className="crumb">{s && <a href={href('show', s.id)}>{s.name}</a>}{ep.no && `　第 ${ep.no} 集`}{ep.guest && `　來賓 ${ep.guest}`}</p>
        <h1 style={{ fontSize: 'clamp(26px, 3.4vw, 42px)' }}>{ep.title || '未命名單集'}</h1>
        {children && <div className="row" style={{ marginTop: 16 }}>{children}</div>}
      </section>
      <nav className="tabs scroll" style={{ padding: '6px var(--gut) 0' }} aria-label="單集工作面">
        <a href={href('episode', ep.id)} aria-current={tab === 'episode' ? 'page' : undefined}>製作</a>
        <a href={href('transcript', ep.id)} aria-current={tab === 'transcript' ? 'page' : undefined}>逐字稿{t && <span className="n">{t.segCount} 段</span>}</a>
        <a href={href('remix', ep.id)} aria-current={tab === 'remix' ? 'page' : undefined}>內容再製<span className="n">{n}</span></a>
      </nav>
    </>
  );
}
export const Missing = () => <div className="sec"><Empty title="找不到這一集"><p>它可能已經被刪除。</p><Btn onClick={() => go('episodes')}>回到單集</Btn></Empty></div>;

export function EpisodePage({ id }: { id: string }) {
  const ep = useDoc('episodes', id);
  const [pick, setPick] = useState<{ id: string; stage: Stage } | null>(null);
  if (!ep) return <Missing />;
  const view = pick?.id === id ? pick.stage : ep.stage;
  const at = stageIndex(ep.stage);
  const set = (p: Partial<Episode>) => store.patch('episodes', id, p);
  const nextStage = STAGES[at + 1];
  const checks = ep.checks[view] ?? [];
  const setChecks = (list: CheckItem[]) => set({ checks: { ...store.get('episodes', id)!.checks, [view]: list } });
  return (
    <>
      <EpisodeHead ep={ep} tab="episode">
        {nextStage && <Btn kind="solid" id="advance" onClick={() => { moveStage(ep, nextStage.id); setPick(null); }}>{nextStage.id === 'done' ? '標記為已上線' : `完成${stageLabel(ep.stage)}，進入${nextStage.label}`}</Btn>}
        <Btn onClick={() => openDialog('episode', { id })}>編輯單集</Btn>
        <Btn kind="text" onClick={() => void removeDoc('episodes', id, ep.title, () => go('episodes'))}>刪除</Btn>
      </EpisodeHead>
      <div className="sec" style={{ paddingTop: 26 }}>
        <div className="rail">{STAGES.map((s, k) => { const c = ep.checks[s.id] ?? []; return <button type="button" key={s.id} className={k < at ? 'past' : k === at ? 'now' : ''} aria-pressed={view === s.id} onClick={() => setPick({ id, stage: s.id })}>{s.label}<small>{k === at ? '進行中' : c.length ? `${c.filter((x) => x.done).length}/${c.length} 完成` : s.verb}</small></button>; })}</div>
      </div>
      <div className="sec cols w">
        <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}><StagePanel ep={ep} stage={view} set={set} /></div>
        <aside style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <h2>{stageLabel(view)}檢查表</h2>
          {view === 'done' ? <p className="muted">上線後可以到「內容再製」把這一集做成短影音與貼文。</p> : <>
            <ul className="list">{checks.map((c) => <li key={c.id} className="item" style={{ padding: '6px 0' }}><span className="main"><Check checked={c.done} onChange={(done) => setChecks(checks.map((x) => (x.id === c.id ? { ...x, done } : x)))}>{c.text}</Check></span><Btn kind="text" className="s" onClick={() => setChecks(checks.filter((x) => x.id !== c.id))}>移除</Btn></li>)}</ul>
            <AddLine id="ck-add" label="加入檢查項目" onAdd={(text) => setChecks([...checks, { id: newId(), text, done: false }])} />
          </>}
          <h3 style={{ marginTop: 14 }}>主題標籤</h3>
          <Input label="主題標籤" value={ep.tags.join('、')} onChange={(v) => set({ tags: splitTags(v) })} placeholder="用空白或頓號分隔" />
          {ep.stageLog.length > 0 && <details><summary>階段紀錄</summary><ul className="small">{ep.stageLog.toReversed().map((l, k) => <li key={k} className="num">{stamp(l.at)}　{stageLabel(l.stage)}</li>)}</ul></details>}
        </aside>
      </div>
    </>
  );
}

function AddLine({ id, label, onAdd }: { id: string; label: string; onAdd: (t: string) => void }) {
  const [v, setV] = useState('');
  return <form className="row" style={{ flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onAdd(v.trim()); setV(''); } }}><input id={id} aria-label={label} placeholder={label} value={v} onChange={(e) => setV(e.target.value)} /><Btn type="submit">加入</Btn></form>;
}

function StagePanel({ ep, stage, set }: { ep: Episode; stage: Stage; set: (p: Partial<Episode>) => void }) {
  const F = (label: string, key: 'angle' | 'goal' | 'refs' | 'opening' | 'closing' | 'recordPlace' | 'recordNote' | 'audioFile' | 'editNote' | 'duration' | 'masterUrl' | 'reviewer' | 'showNotes', o: { rows?: number; hint?: ReactNode; ph?: string; line?: boolean } = {}) => (
    <Field label={label} hint={o.hint} htmlFor={`f-${key}`}>{o.line ? <Input id={`f-${key}`} value={ep[key]} placeholder={o.ph} onChange={(v) => set({ [key]: v })} /> : <Area id={`f-${key}`} rows={o.rows ?? 3} value={ep[key]} placeholder={o.ph} onChange={(v) => set({ [key]: v })} />}</Field>
  );
  const D = (label: string, key: 'recordDate' | 'publishDate') => <Field label={label} htmlFor={`f-${key}`}><Input id={`f-${key}`} type="date" value={ep[key]} onChange={(v) => set({ [key]: v })} /></Field>;
  const link = isHttp(ep.masterUrl) && <a href={ep.masterUrl} target="_blank" rel="noreferrer">開啟連結</a>;
  switch (stage) {
    case 'plan': return <><h2>企劃</h2>{F('切角', 'angle', { ph: '這個題目別人都講過了，這集要從哪裡切進去？' })}{F('聽完能帶走什麼', 'goal', { ph: '聽眾聽完會知道、感受到或做到的一件事' })}{F('參考資料', 'refs', { rows: 4, ph: '連結、書目、過去的相關單集' })}</>;
    case 'outline': return <Outline ep={ep} set={set} F={F} />;
    case 'record': return <><h2>錄音</h2><div className="form">{D('錄音日期', 'recordDate')}{F('地點或錄音方式', 'recordPlace', { line: true, ph: '例如 自家錄音室、遠端連線' })}</div>{F('原始檔名與存放位置', 'audioFile', { line: true, ph: '檔案留在你的硬碟，這裡只記位置' })}{F('現場筆記', 'recordNote', { rows: 6, ph: '需要重錄、可以剪掉、特別精彩的時間點' })}{ep.questions.length > 0 && <><h3>訪綱進度</h3><ul>{ep.questions.map((q, k) => <li key={q.id}><Check checked={q.asked} onChange={(asked) => set({ questions: ep.questions.map((x) => (x.id === q.id ? { ...x, asked } : x)) })}>{k + 1}. {q.text || '未填題目'}</Check></li>)}</ul></>}</>;
    case 'edit': return <><h2>剪輯</h2>{F('剪輯說明', 'editNote', { rows: 6, ph: '結構調整、配樂、要拿掉的段落' })}<div className="form">{F('成品長度', 'duration', { line: true, ph: '例如 42:18' })}{F('成品檔連結', 'masterUrl', { line: true, hint: link || '雲端硬碟或剪輯協作平台' })}</div><p><a href={href('transcript', ep.id)}>到逐字稿標切點並輸出剪輯單</a></p></>;
    case 'review': return <><h2>審稿</h2><div className="form">{F('審稿人', 'reviewer', { line: true })}{F('試聽連結', 'masterUrl', { line: true, hint: link || undefined })}</div><h3>修改意見</h3>
      {ep.reviews.length > 0 && <ul className="list">{ep.reviews.map((r) => <li key={r.id} className="item"><span className="main"><Check checked={r.resolved} onChange={(resolved) => set({ reviews: ep.reviews.map((x) => (x.id === r.id ? { ...x, resolved } : x)) })}>{r.at && <span className="num">{r.at}　</span>}<span style={r.resolved ? { textDecoration: 'line-through' } : {}}>{r.text}</span></Check></span><Btn kind="text" className="s" onClick={() => set({ reviews: ep.reviews.filter((x) => x.id !== r.id) })}>刪除</Btn></li>)}</ul>}
      <AddLine id="rv-add" label="加入意見，可在開頭寫時間，例如 12:30 這句重複" onAdd={(t) => { const m = /^((?:\d+:)?\d{1,3}:\d{2})\s*(.*)$/.exec(t); set({ reviews: [...ep.reviews, { id: newId(), at: m && m[2] ? m[1] : '', text: m && m[2] ? m[2] : t, resolved: false }] }); }} /></>;
    case 'publish': case 'done': return <><h2>{stage === 'done' ? '上線紀錄' : '發布'}</h2><div className="form">{D('上線日期', 'publishDate')}</div>
      <h3>平台檢查表</h3>
      {ep.publishes.length > 0 && <ul className="list">{ep.publishes.map((p) => { const up = (x: Partial<typeof p>) => set({ publishes: ep.publishes.map((y) => (y.id === p.id ? { ...y, ...x } : y)) }); return <li key={p.id} className="item"><span style={{ flex: '0 1 170px' }}><Check checked={p.done} onChange={(done) => up({ done })}>{p.platform}</Check></span><span style={{ flex: '1 1 200px' }}><Input label={`${p.platform} 單集網址`} inputMode="url" placeholder="單集網址" value={p.url} onChange={(url) => up({ url })} /></span>{isHttp(p.url) && <Btn kind="text" className="s" onClick={() => void copy(p.url, '網址')}>複製</Btn>}<Btn kind="text" className="s" onClick={() => set({ publishes: ep.publishes.filter((y) => y.id !== p.id) })}>移除</Btn></li>; })}</ul>}
      <div style={{ maxWidth: 260 }}><Select label="加入平台" value="" onChange={(platform) => platform && set({ publishes: [...ep.publishes, { id: newId(), platform, url: '', done: false }] })} options={[{ value: '', label: '加入平台…' }, ...PLATFORM_OPTIONS.filter((o) => !ep.publishes.some((p) => p.platform === o))]} /></div>
      {F('節目說明', 'showNotes', { rows: 7, ph: '上架用的完整說明。可以到「內容再製」產出摘要後貼過來。' })}<div><Btn onClick={() => void copy(ep.showNotes, '節目說明')}>複製節目說明</Btn></div></>;
  }
}

function Outline({ ep, set, F }: { ep: Episode; set: (p: Partial<Episode>) => void; F: (l: string, k: 'opening' | 'closing', o?: { ph?: string; hint?: ReactNode }) => ReactNode }) {
  const [tab, setTab] = useState<'edit' | 'read'>('edit');
  const qs = ep.questions;
  const up = (id: string, p: object) => set({ questions: qs.map((q) => (q.id === id ? { ...q, ...p } : q)) });
  const move = (k: number, d: number) => { const n = [...qs]; [n[k], n[k + d]] = [n[k + d], n[k]]; set({ questions: n }); };
  const s = store.get('shows', ep.showId);
  const text = [
    [`${s?.name ?? ''}｜${ep.title} 訪綱`, ep.guest && `來賓：${ep.guest}`, ep.recordDate && `錄音：${dateLabel(ep.recordDate, true)}${ep.recordPlace ? ` ${ep.recordPlace}` : ''}`].filter(Boolean).join('\n'),
    ep.opening && `開場\n${ep.opening}`,
    qs.map((q, k) => `${k + 1}. ${q.text}${q.note ? `\n   （${q.note}）` : ''}`).join('\n'),
    ep.closing && `收尾\n${ep.closing}`,
  ].filter(Boolean).join('\n\n');
  return (
    <>
      <div className="sechead"><h2>訪綱</h2><span className="row"><Btn onClick={() => void copy(text, '訪綱')}>複製整份</Btn><Btn kind="text" onClick={() => void download(`訪綱_${ep.title}.txt`, text)}>下載 TXT</Btn></span></div>
      <Tabs label="訪綱檢視" value={tab} onChange={setTab} items={[{ id: 'edit', label: '編輯', n: qs.length }, { id: 'read', label: '預覽' }]} />
      {tab === 'read' ? <div className="prose" style={{ whiteSpace: 'pre-wrap' }}>{text}</div> : <>
        {F('開場', 'opening', { ph: '前 30 秒怎麼讓人留下來？', hint: ep.opening ? `口播約 ${speakSeconds(ep.opening)} 秒` : undefined })}
        <div><h3>題目</h3><ol className="qs">{qs.map((q, k) => <li key={q.id}><span className="no">{k + 1}</span><span style={{ display: 'grid', gap: 6 }}><Area label={`第 ${k + 1} 題`} rows={1} value={q.text} placeholder="題目" onChange={(t) => up(q.id, { text: t })} /><Area label={`第 ${k + 1} 題備註`} rows={1} value={q.note} placeholder="追問方向或背景（選填）" onChange={(note) => up(q.id, { note })} /></span>
          <span className="ops"><Btn kind="text" className="s" disabled={!k} onClick={() => move(k, -1)}>上移</Btn><Btn kind="text" className="s" disabled={k === qs.length - 1} onClick={() => move(k, 1)}>下移</Btn><Btn kind="text" className="s" onClick={() => set({ questions: qs.filter((x) => x.id !== q.id) })}>刪除</Btn></span></li>)}</ol>
          <AddLine id="q-add" label="加入題目" onAdd={(t) => set({ questions: [...qs, { id: newId(), text: t, note: '', asked: false }] })} /></div>
        {F('收尾', 'closing', { ph: '一句話總結、下集預告、行動呼籲' })}
      </>}
    </>
  );
}
