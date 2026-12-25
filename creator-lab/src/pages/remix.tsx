import { useEffect, useState } from 'react';
import type { Piece, PieceType, Seg } from '../lib/model.ts';
import { LIMITS, PIECE_STATUS, PIECE_TYPES, SOCIALS, SOURCE_LABEL } from '../lib/model.ts';
import { store, useAll, useDoc, useSegs } from '../lib/store.ts';
import { shortTime } from '../lib/transcript.ts';
import { byText, countChars, speakSeconds, splitTags, weightedLen } from '../lib/util.ts';
import { Area, Btn, confirm, copy, Empty, href, Input, openDialog, Search, Select, Tabs, toast } from '../ui/kit.tsx';
import { exportPieces, removeDoc } from '../ui/actions.ts';
import { AnalysisPanel } from './analysis.tsx';
import { EpisodeHead, Missing } from './episodes.tsx';
import { focusOn, quoteOk } from './transcript.tsx';

export function RemixPage({ id }: { id: string }) {
  const ep = useDoc('episodes', id), tr = useDoc('transcripts', id);
  const { segs, state } = useSegs(id);
  const all = useAll('pieces');
  const [type, setType] = useState<PieceType | 'all'>('all');
  const [q, setQ] = useState(''), [status, setStatus] = useState('');
  const [ai, setAi] = useState(false);
  useEffect(() => { setAi(false); setQ(''); setStatus(''); setType('all'); }, [id]);
  if (!ep) return <Missing />;
  const mine = all.filter((p) => p.epId === id);
  const hit = byText(q);
  const list = mine.filter((p) => (!status || (status === 'check' ? p.needsCheck : p.status === status)) && hit(p.text, p.title, p.platform, p.tags.join(' '))).sort((a, b) => Number(b.fav) - Number(a.fav) || a.createdAt - b.createdAt);
  const add = (t: PieceType) => {
    // 直接在頁面上新增一格，不必經過表單
    const p = store.add('pieces', { epId: id, showId: ep.showId, type: t, platform: t === 'post' ? 'Instagram' : '', text: t === 'hashtag' ? (store.get('shows', ep.showId)?.hashtags ?? []).map((h) => `#${h}`).join(' ') : '' });
    setQ(''); setStatus('');
    setTimeout(() => document.getElementById(`pt-${p.id}`)?.focus(), 60);
  };
  return (
    <>
      <EpisodeHead ep={ep} tab="remix">
        <Btn kind="solid" id="remix-ai" onClick={() => setAi(!ai)}>{ai ? '收起 AI 產出' : '用 AI 產出內容'}</Btn>
        <Btn disabled={!mine.length} onClick={() => void exportPieces(ep, mine)}>匯出 Markdown</Btn>
      </EpisodeHead>
      {ai && <section className="sec" style={{ background: 'var(--wash)' }}>
        {tr ? state === 'ready' ? <div style={{ maxWidth: 860 }}><AnalysisPanel key={id} epId={id} focus="pieces" segs={segs} /></div> : <p className="muted">正在讀取逐字稿…</p>
          : <Empty title="需要逐字稿才能分析"><p>AI 只會依逐字稿產出內容，不會憑標題編寫。</p><Btn onClick={() => openDialog('transcript', { epId: id })}>匯入逐字稿</Btn></Empty>}
      </section>}
      <div className="filters" style={{ paddingTop: 18 }}><Search id="px-q" value={q} onChange={setQ} placeholder="搜尋這一集的內容" /><Select label="狀態" value={status} onChange={setStatus} options={[{ value: '', label: '全部狀態' }, ...Object.entries(PIECE_STATUS).map(([value, label]) => ({ value, label })), { value: 'check', label: '待查證' }]} /></div>
      <div style={{ padding: '0 var(--gut)' }}><Tabs label="內容類型" value={type} onChange={setType} items={[{ id: 'all', label: '全部', n: list.length }, ...PIECE_TYPES.map((t) => ({ id: t.id, label: t.label, n: list.filter((p) => p.type === t.id).length }))]} /></div>
      {PIECE_TYPES.filter((t) => type === 'all' || t.id === type).map((t) => {
        const rows = list.filter((p) => p.type === t.id);
        return <section className="lane" key={t.id}><header><h2>{t.label}</h2><p className="muted small">{t.hint}</p><Btn onClick={() => add(t.id)}>新增一{t.unit}</Btn></header>
          {rows.length ? <div className={`pieces ${['summary', 'post'].includes(t.id) && rows.length === 1 ? 'long' : ''}`}>{rows.map((p) => <PieceCard key={p.id} p={p} segs={segs} />)}</div> : <p className="muted">{mine.some((p) => p.type === t.id) ? '沒有符合條件的內容。' : `還沒有${t.label}。`}</p>}</section>;
      })}
    </>
  );
}

function PieceCard({ p, segs }: { p: Piece; segs: Seg[] }) {
  const set = (x: Partial<Piece>) => store.patch('pieces', p.id, x);
  const n = p.platform === 'X' ? weightedLen(p.text) : [...p.text].length;
  const limit = p.type === 'post' ? LIMITS[p.platform] : undefined;
  const sec = speakSeconds(p.text);
  const notes: string[] = [];
  if (p.type === 'short_title' && countChars(p.text) > 20) notes.push('超過 20 字，手機上可能換行');
  if (p.type === 'hook' && sec > 3) notes.push(`唸完約 ${sec} 秒，超過三秒`);
  if (limit && n > limit) notes.push(`超過 ${p.platform} 上限 ${n - limit} 字`);
  if (p.type === 'quote' && p.text && segs.length > 0 && !quoteOk(p.text, segs)) notes.push('和逐字稿原話不同');
  const big = p.type === 'short_title' || p.type === 'hook' || p.type === 'quote';
  const label = PIECE_TYPES.find((t) => t.id === p.type)!.label;
  const color = p.status === 'used' ? 'var(--line)' : p.status === 'ready' ? 'var(--cobalt)' : 'var(--ink)';
  return (
    <article className="piece" style={{ '--p': color } as React.CSSProperties}>
      <div className="row">
        <Select label="狀態" value={p.status} onChange={(s) => set({ status: s as Piece['status'] })} options={Object.entries(PIECE_STATUS).map(([value, l]) => ({ value, label: l }))} />
        {p.type === 'post' && <Select label="平台" value={p.platform} onChange={(platform) => set({ platform })} options={[{ value: '', label: '未指定平台' }, ...SOCIALS]} />}
        {p.source !== 'manual' && <span className="small muted">{SOURCE_LABEL[p.source]}</span>}
      </div>
      {p.needsCheck && <p className="flag"><span>待查證：{p.checkNote || '尚未確認'}</span><Btn className="s" onClick={() => confirm({ title: '確認已查證？', body: `${p.checkNote || '這則內容'}。請先回到原始錄音或逐字稿確認，再解除標示。`, yes: '已查證', run: () => set({ needsCheck: false }) })}>已查證</Btn></p>}
      {(p.type === 'knowledge' || (p.type === 'post' && p.title)) && <Input label="標題" placeholder="標題" value={p.title} onChange={(title) => set({ title })} />}
      <Area id={`pt-${p.id}`} label={label} className={big ? 'big' : ''} rows={p.type === 'post' || p.type === 'summary' ? 4 : 1} value={p.text} placeholder={`輸入${label}`} onChange={(text) => set({ text })} />
      <p className="meta"><span className={limit && n > limit ? 'bad' : ''}>{limit ? `${n}/${limit} 字` : p.type === 'hashtag' ? `${splitTags(p.text).length} 個標籤` : `${countChars(p.text)} 字`}</span>{(p.type === 'hook' || p.type === 'quote') && p.text && <span>口播約 {sec} 秒</span>}{p.uses.length > 0 && <span>用過 {p.uses.length} 次</span>}{notes.map((x) => <span key={x} className="bad">{x}</span>)}</p>
      {p.evidence.length > 0 && <details><summary className="small">節目依據 {p.evidence.length} 筆</summary>{p.evidence.map((e, k) => <p key={k} className="ev"><a href={href('transcript', p.epId)} onClick={() => focusOn(e.seg)}>{e.time ? shortTime(e.time) : `第 ${e.seg} 段`}</a>　{e.quote}</p>)}</details>}
      <div className="ops" style={{ justifyContent: 'flex-start' }}>
        <Btn kind="text" className="s" onClick={() => void copy(p.text, label)}>複製</Btn>
        <Btn kind="text" className="s" onClick={() => set({ fav: !p.fav })}>{p.fav ? '取消收藏' : '收藏'}</Btn>
        <Btn kind="text" className="s" onClick={() => openDialog('use', { kind: 'pieces', id: p.id })}>記錄使用</Btn>
        <Btn kind="text" className="s" onClick={() => { const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = p; store.add('pieces', { ...rest, status: 'draft', uses: [], fav: false }); toast('已複製成新的一則'); }}>再製一則</Btn>
        <Btn kind="text" className="s" onClick={() => openDialog('piece', { id: p.id })}>詳細</Btn>
        <Btn kind="text" className="s" onClick={() => void removeDoc('pieces', p.id, p.text || label)}>刪除</Btn>
      </div>
    </article>
  );
}
