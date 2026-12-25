import { useState } from 'react';
import { SHOW_KINDS, SHOW_STATUS, stageIndex } from '../lib/model.ts';
import { useAll, useDoc } from '../lib/store.ts';
import { byText, isHttp } from '../lib/util.ts';
import { Btn, copy, Empty, go, href, openDialog, Search, Select } from '../ui/kit.tsx';
import { removeDoc } from '../ui/actions.ts';
import { coverStyle } from '../ui/forms.tsx';
import { EpisodeRows } from './episodes.tsx';
import { Rack } from './home.tsx';

export function Shows() {
  const shows = useAll('shows'), eps = useAll('episodes');
  const [q, setQ] = useState(''), [kind, setKind] = useState(''), [status, setStatus] = useState('');
  const hit = byText(q);
  const list = shows.filter((s) => (!kind || s.kind === kind) && (!status || s.status === status) && hit(s.name, s.tagline, s.hosts, s.audience, s.description, s.hashtags.join(' '))).sort((a, b) => a.createdAt - b.createdAt);
  return (
    <>
      <div className="head"><div><h1>節目</h1><p>每個節目有自己的品牌色、受眾、語氣與發布平台，會一路帶到單集與 AI 分析。</p></div><Btn kind="solid" id="new-show" onClick={() => openDialog('show')}>新增節目</Btn></div>
      {shows.length > 0 && <div className="filters"><Search id="shows-q" value={q} onChange={setQ} placeholder="搜尋節目、主持人、受眾" /><Select label="類型" value={kind} onChange={setKind} options={[{ value: '', label: '全部類型' }, ...SHOW_KINDS]} /><Select label="狀態" value={status} onChange={setStatus} options={[{ value: '', label: '全部狀態' }, ...Object.entries(SHOW_STATUS).map(([value, label]) => ({ value, label }))]} /></div>}
      <div className="sec">{list.length ? <Rack shows={list} eps={eps} /> : shows.length ? <Empty title="沒有符合的節目"><Btn onClick={() => { setQ(''); setKind(''); setStatus(''); }}>清除條件</Btn></Empty> : <Empty title="還沒有節目"><p>先建立一個節目，填上受眾與語氣，後面的標題和貼文才有依據。</p><Btn kind="solid" onClick={() => openDialog('show')}>新增節目</Btn></Empty>}</div>
    </>
  );
}

export function ShowPage({ id }: { id: string }) {
  const s = useDoc('shows', id), eps = useAll('episodes');
  if (!s) return <div className="sec"><Empty title="找不到這個節目"><p>它可能已經被刪除。</p><Btn onClick={() => go('shows')}>回到節目</Btn></Empty></div>;
  const mine = eps.filter((e) => e.showId === id).sort((a, b) => a.createdAt - b.createdAt);
  const brand = [['受眾', s.audience], ['語氣', s.tone], ['避免', s.avoid], ['行動呼籲', s.cta], ['節目說明', s.description]].filter(([, v]) => v);
  return (
    <>
      <section className="cover split" style={coverStyle(s)}>
        <div className="lead">
          <p>{[s.kind, SHOW_STATUS[s.status], s.cadence].filter(Boolean).join('，')}</p>
          <h1>{s.name}</h1>
          {s.tagline && <p>{s.tagline}</p>}{s.hosts && <p>主持：{s.hosts}</p>}
          <div className="row"><Btn kind="solid" onClick={() => openDialog('episode', { showId: id })}>新增單集</Btn><Btn onClick={() => openDialog('show', { id })}>編輯節目</Btn><Btn kind="text" onClick={() => void removeDoc('shows', id, s.name, () => go('shows'))}>刪除</Btn></div>
        </div>
        <div className="wave big" aria-label="各集進度">{mine.slice(-24).map((e) => <a key={e.id} href={href('episode', e.id)} aria-label={e.title} title={e.title} style={{ flex: 1, maxWidth: 60, height: `${((stageIndex(e.stage) + 1) / 7) * 100}%`, background: 'var(--ca)' }} />)}</div>
      </section>
      <div className="sec cols w" style={{ paddingTop: 34 }}>
        <div><div className="sechead"><h2>單集</h2><span className="muted">{mine.length} 集</span></div>{mine.length ? <EpisodeRows eps={mine.toReversed()} /> : <Empty title="還沒有單集"><Btn kind="solid" onClick={() => openDialog('episode', { showId: id })}>新增單集</Btn></Empty>}</div>
        <aside style={{ display: 'grid', gap: 22, alignContent: 'start' }}>
          <h2>品牌設定</h2>
          {brand.length ? brand.map(([k, v]) => <div key={k}><h3>{k}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{v}</p></div>) : <p className="muted">還沒填受眾與語氣。填好後，AI 分析會照這個節目的口吻產出內容。</p>}
          {s.hashtags.length > 0 && <div><h3>固定 Hashtag</h3><p>{s.hashtags.map((h) => `#${h}`).join(' ')}</p><Btn kind="text" onClick={() => void copy(s.hashtags.map((h) => `#${h}`).join(' '), 'Hashtag')}>複製</Btn></div>}
          {s.platforms.length > 0 && <div><h3>發布平台</h3><ul>{s.platforms.map((p, k) => <li key={k}>{isHttp(p.url) ? <a href={p.url} target="_blank" rel="noreferrer">{p.name}</a> : p.name}</li>)}</ul></div>}
        </aside>
      </div>
    </>
  );
}
