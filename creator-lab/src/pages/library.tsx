import { useMemo, useState } from 'react';
import type { Mark, Piece, Seg } from '../lib/model.ts';
import { MARK_TYPES, PIECE_STATUS, PIECE_TYPES, SOURCE_LABEL } from '../lib/model.ts';
import { epName, store, useAll } from '../lib/store.ts';
import { shortTime } from '../lib/transcript.ts';
import { byText, today } from '../lib/util.ts';
import { Btn, copy, download, Empty, Hl, href, openDialog, Search, Select, Tabs, toast } from '../ui/kit.tsx';
import { assetLabel, assetsCsv, removeDoc, type Asset } from '../ui/actions.ts';
import { focusOn, toPiece } from './transcript.tsx';

const PAGE = 60;
export function Library() {
  const marks = useAll('marks'), pieces = useAll('pieces'), shows = useAll('shows'), eps = useAll('episodes'), trs = useAll('transcripts');
  const [tab, setTab] = useState<'assets' | 'full'>('assets');
  const [q, setQ] = useState(''), [show, setShow] = useState(''), [type, setType] = useState(''), [tag, setTag] = useState(''), [use, setUse] = useState(''), [sort, setSort] = useState('new');
  const [max, setMax] = useState(PAGE);
  const all = useMemo<Asset[]>(() => [...marks.map((d) => ({ kind: 'marks' as const, d })), ...pieces.filter((p) => p.text.trim()).map((d) => ({ kind: 'pieces' as const, d }))], [marks, pieces]);
  const tags = useMemo(() => { const m = new Map<string, number>(); for (const a of all) for (const t of a.d.tags) m.set(t, (m.get(t) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }, [all]);
  const hit = byText(q);
  const E = new Map(eps.map((e) => [e.id, e]));
  const list = all.filter((a) => {
    const e = E.get(a.d.epId);
    return (!show || a.d.showId === show) && (!type || type === `${a.kind}/${a.d.type}`) && (!tag || a.d.tags.includes(tag))
      && (!use || (use === 'fresh' ? !a.d.uses.length : use === 'used' ? a.d.uses.length > 0 : use === 'fav' ? a.d.fav : a.kind === 'pieces' ? a.d.needsCheck : a.d.type === 'check'))
      && hit(a.d.text, a.d.title, a.d.tags.join(' '), a.kind === 'marks' ? a.d.note : a.d.platform, e?.title, e?.guest, e?.tags.join(' '), store.get('shows', a.d.showId)?.name);
  }).sort((a, b) => (sort === 'uses' ? b.d.uses.length - a.d.uses.length : 0) || b.d.createdAt - a.d.createdAt);
  const clear = () => { setQ(''); setShow(''); setType(''); setTag(''); setUse(''); };
  const md = () => list.map((a) => `## ${assetLabel(a)}${a.d.title ? `｜${a.d.title}` : ''}\n\n${a.d.text}\n\n> ${[store.get('shows', a.d.showId)?.name, epName(a.d.epId), a.kind === 'marks' ? a.d.a : a.d.evidence[0]?.time].filter(Boolean).join('，')}${a.d.tags.length ? `\n> 標籤：${a.d.tags.join('、')}` : ''}`).join('\n\n');
  return (
    <>
      <div className="head"><div><h1>內容資產庫</h1><p>每一集留下的精華、金句、貼文和知識卡都在這裡。可以跨節目搜尋、記錄用過幾次，再做成新內容。</p></div><Btn kind="solid" id="new-card" onClick={() => openDialog('piece', { preset: { type: 'knowledge', epId: '', showId: '' } })}>新增知識卡</Btn></div>
      <div style={{ padding: '0 var(--gut) 16px' }}><Tabs label="搜尋範圍" value={tab} onChange={setTab} items={[{ id: 'assets', label: '素材與內容', n: all.length }, { id: 'full', label: '逐字稿全文', n: trs.length }]} /></div>
      {tab === 'full' ? <FullText /> : <>
        {all.length > 0 && <div className="filters">
          <Search id="lib-q" value={q} onChange={(v) => { setQ(v); setMax(PAGE); }} placeholder="搜尋內容、來賓、標籤、單集" />
          <Select label="類別" value={type} onChange={setType} options={[{ value: '', label: '全部類別' }, ...MARK_TYPES.map((m) => ({ value: `marks/${m.id}`, label: `標記：${m.label}` })), ...PIECE_TYPES.map((p) => ({ value: `pieces/${p.id}`, label: `內容：${p.label}` }))]} />
          <Select label="節目" value={show} onChange={setShow} options={[{ value: '', label: '全部節目' }, ...shows.map((s) => ({ value: s.id, label: s.name }))]} />
          <Select label="使用狀況" value={use} onChange={setUse} options={[{ value: '', label: '不限使用狀況' }, { value: 'fresh', label: '還沒用過' }, { value: 'used', label: '用過' }, { value: 'fav', label: '收藏' }, { value: 'check', label: '待查證' }]} />
          <Select label="排序" value={sort} onChange={setSort} options={[{ value: 'new', label: '最新在前' }, { value: 'uses', label: '最常使用' }]} />
        </div>}
        {tags.length > 0 && <div className="filters">{tags.slice(0, 24).map(([t, n]) => <button type="button" key={t} className="btn s" aria-pressed={tag === t} onClick={() => setTag(tag === t ? '' : t)}>{t} {n}</button>)}</div>}
        <div className="sec">
          {!all.length ? <Empty title="資產庫還是空的"><p>在逐字稿標記精華，或在內容再製存下貼文與知識卡，就會自動出現在這裡。</p><Btn onClick={() => { location.hash = '#transcripts'; }}>打開逐字稿</Btn></Empty>
            : !list.length ? <Empty title="沒有符合的內容"><Btn onClick={clear}>清除條件</Btn></Empty>
            : <><div className="sechead"><p role="status">{list.length} 筆{list.length < all.length && `，共 ${all.length} 筆`}</p><span className="row">{list.length < all.length && <Btn kind="text" onClick={clear}>清除條件</Btn>}<Btn onClick={() => void download(`內容資產_${today()}.csv`, assetsCsv(list))}>匯出 CSV</Btn><Btn onClick={() => void download(`內容資產_${today()}.md`, md())}>匯出 Markdown</Btn></span></div>
              <div className="pieces">{list.slice(0, max).map((a) => <AssetCard key={a.d.id} a={a} q={q.trim()} setTag={setTag} />)}</div>
              {list.length > max && <p style={{ paddingTop: 24 }}><Btn onClick={() => setMax(max + PAGE)}>再顯示 {Math.min(PAGE, list.length - max)} 筆</Btn></p>}</>}
        </div>
      </>}
    </>
  );
}

function AssetCard({ a, q, setTag }: { a: Asset; q: string; setTag: (t: string) => void }) {
  const d = a.d as Mark | Piece;
  const e = store.get('episodes', d.epId);
  const seg = a.kind === 'marks' ? a.d.from : a.d.evidence[0]?.seg ?? 0, time = a.kind === 'marks' ? a.d.a : a.d.evidence[0]?.time ?? '';
  const toCard = () => openDialog('piece', { preset: { type: 'knowledge', epId: d.epId, showId: d.showId, title: d.title, text: d.text, tags: d.tags, evidence: a.kind === 'pieces' ? a.d.evidence : [{ seg: a.d.from, time: a.d.a, quote: a.d.text }] } });
  const color = store.get('shows', d.showId)?.color ?? 'var(--ink)';
  return <article className="piece" style={{ '--p': color } as React.CSSProperties}>
    <span className="row"><span className={`tag ${a.kind === 'marks' ? `t-${a.d.type}` : ''}`}>{assetLabel(a)}{a.kind === 'pieces' && a.d.platform && ` ${a.d.platform}`}</span>{a.kind === 'pieces' && <span className="small muted">{PIECE_STATUS[a.d.status]}</span>}{a.kind === 'pieces' && a.d.needsCheck && <span className="tag fail">待查證</span>}{d.source !== 'manual' && <span className="small muted">{SOURCE_LABEL[d.source]}</span>}</span>
    {d.title && <h3><Hl text={d.title} q={q} /></h3>}
    {d.type === 'quote' ? <blockquote><Hl text={d.text} q={q} /></blockquote> : <p className="clamp" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Hl text={d.text} q={q} /></p>}
    <p className="meta">{e ? <a href={href(seg ? 'transcript' : 'remix', d.epId)} onClick={() => { if (seg) focusOn(seg); }}>{store.get('shows', d.showId)?.name}，{epName(d.epId)}{time && `，${shortTime(time)}`}</a> : <span>不屬於特定單集</span>}<span>{d.uses.length ? `用過 ${d.uses.length} 次，最近 ${d.uses.at(-1)!.where}` : '還沒用過'}</span></p>
    {d.tags.length > 0 && <span className="row" style={{ gap: 6 }}>{d.tags.map((t) => <button type="button" className="tag" key={t} onClick={() => setTag(t)}>{t}</button>)}</span>}
    <span className="ops" style={{ justifyContent: 'flex-start' }}>
      <Btn kind="text" className="s" onClick={() => void copy(d.text)}>複製</Btn>
      <Btn kind="text" className="s" onClick={() => (a.kind === 'marks' ? store.patch('marks', d.id, { fav: !d.fav }) : store.patch('pieces', d.id, { fav: !d.fav }))}>{d.fav ? '取消收藏' : '收藏'}</Btn>
      <Btn kind="text" className="s" onClick={() => openDialog('use', { kind: a.kind, id: d.id })}>記錄使用</Btn>
      {a.kind === 'marks' ? <Btn kind="text" className="s" onClick={() => toPiece(a.d)}>做成內容</Btn> : <Btn kind="text" className="s" onClick={() => { const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = a.d; const n = store.add('pieces', { ...rest, status: 'draft', uses: [], fav: false }); toast('已複製成新的草稿'); openDialog('piece', { id: n.id }); }}>再製一則</Btn>}
      {d.type !== 'knowledge' && <Btn kind="text" className="s" onClick={toCard}>轉成知識卡</Btn>}
      <Btn kind="text" className="s" onClick={() => openDialog(a.kind === 'marks' ? 'mark' : 'piece', { id: d.id })}>編輯</Btn>
      <Btn kind="text" className="s" onClick={() => void removeDoc(a.kind, d.id, d.title || d.text)}>刪除</Btn>
    </span>
  </article>;
}

function FullText() {
  const trs = useAll('transcripts');
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ q: string; rows: { epId: string; s: Seg }[]; total: number } | null>(null);
  const run = async () => {
    const k = q.trim().toLowerCase();
    if (!k) return;
    setBusy(true);
    const rows: { epId: string; s: Seg }[] = [];
    let total = 0;
    try { for (const t of trs) for (const s of await store.segsNow(t.id)) if (s.t.toLowerCase().includes(k)) { total++; if (rows.length < 200) rows.push({ epId: t.id, s }); } setRes({ q: q.trim(), rows, total }); }
    catch { toast('有逐字稿讀取失敗，請再試一次。', { tone: 'bad' }); }
    setBusy(false);
  };
  return <div className="sec">
    <form className="row" onSubmit={(e) => { e.preventDefault(); void run(); }}><Search id="full-q" value={q} onChange={setQ} placeholder="在所有逐字稿裡找一個詞" /><Btn kind="solid" type="submit" disabled={busy || !q.trim() || !trs.length}>{busy ? '搜尋中…' : '搜尋全部逐字稿'}</Btn></form>
    {!trs.length && <Empty title="還沒有逐字稿"><p>匯入後就能跨集搜尋誰在哪一集說過什麼。</p><Btn onClick={() => openDialog('transcript')}>匯入逐字稿</Btn></Empty>}
    {res && <div style={{ paddingTop: 22 }}><p role="status">「{res.q}」在 {new Set(res.rows.map((r) => r.epId)).size} 集裡出現於 {res.total} 段{res.total > res.rows.length && `，先列出 ${res.rows.length} 段`}。</p><ul className="list" style={{ marginTop: 12 }}>{res.rows.map((r) => <li key={`${r.epId}${r.s.i}`} className="clip"><p>{r.s.s && <b>{r.s.s}：</b>}<Hl text={r.s.t} q={res.q} /></p><p className="meta"><a href={href('transcript', r.epId)} onClick={() => focusOn(r.s.i)}>{store.get('shows', store.get('episodes', r.epId)?.showId ?? '')?.name}，{epName(r.epId)}，{r.s.a ? shortTime(r.s.a) : `第 ${r.s.i} 段`}</a><button type="button" className="btn text s" onClick={() => void copy(r.s.t, '原文')}>複製</button></p></li>)}</ul></div>}
  </div>;
}
