import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { Mark, MarkType, Seg } from '../lib/model.ts';
import { MARK_TYPES, SOURCE_LABEL, markLabel } from '../lib/model.ts';
import { epName, marksOf, store, useAll, useDoc, useSegs } from '../lib/store.ts';
import { endMs, joinSegs, normalize, shortTime, timeToMs } from '../lib/transcript.ts';
import { byText, countChars, speakSeconds, stamp } from '../lib/util.ts';
import { Btn, copy, Dialog, Empty, Hl, href, openDialog, Search, Select, Tabs, toast, usePref } from '../ui/kit.tsx';
import { exportClipSrt, exportCutList, exportTranscript, removeDoc } from '../ui/actions.ts';
import { AnalysisPanel } from './analysis.tsx';
import { EpisodeHead, Missing } from './episodes.tsx';

export function Transcripts({ mode }: { mode: 'transcript' | 'remix' }) {
  const eps = useAll('episodes'), trs = useAll('transcripts'), shows = useAll('shows'), marks = useAll('marks'), pieces = useAll('pieces');
  const [q, setQ] = useState(''), [show, setShow] = useState(''), [has, setHas] = useState('');
  const hit = byText(q);
  const T = new Map(trs.map((t) => [t.id, t]));
  const list = eps.filter((e) => (!show || e.showId === show) && (!has || (has === 'y') === T.has(e.id)) && hit(e.title, e.no, e.guest, store.get('shows', e.showId)?.name)).sort((a, b) => Number(T.has(b.id)) - Number(T.has(a.id)) || b.createdAt - a.createdAt);
  const tr = mode === 'transcript';
  return (
    <>
      <div className="head"><div><h1>{tr ? '逐字稿' : '內容再製'}</h1><p>{tr ? '匯入 TXT、SRT、VTT，保留原始時間碼，找出精華、金句與切點。' : '把一集節目做成短影音標題、前三秒鉤子、金句、貼文、摘要與 Hashtag。先選一集。'}</p></div>{tr && <Btn kind="solid" id="import-tr" onClick={() => openDialog('transcript')}>匯入逐字稿</Btn>}</div>
      {eps.length > 0 && <div className="filters"><Search id="tr-q" value={q} onChange={setQ} placeholder="搜尋單集、來賓" /><Select label="節目" value={show} onChange={setShow} options={[{ value: '', label: '全部節目' }, ...shows.map((s) => ({ value: s.id, label: s.name }))]} /><Select label="逐字稿" value={has} onChange={setHas} options={[{ value: '', label: '不限逐字稿' }, { value: 'y', label: '已有逐字稿' }, { value: 'n', label: '還沒有逐字稿' }]} /></div>}
      <div className="sec">{!eps.length ? <Empty title="還沒有單集"><p>先建立單集，再把逐字稿放進去。</p><Btn kind="solid" onClick={() => openDialog(shows.length ? 'episode' : 'show')}>{shows.length ? '新增單集' : '新增節目'}</Btn></Empty>
        : !list.length ? <Empty title="沒有符合的單集"><Btn onClick={() => { setQ(''); setShow(''); setHas(''); }}>清除條件</Btn></Empty>
        : <ul className="list">{list.map((e) => { const t = T.get(e.id); const m = marks.filter((x) => x.epId === e.id).length, p = pieces.filter((x) => x.epId === e.id).length;
            return <li key={e.id} className="item"><span className="main"><a href={href(mode, e.id)}>{epName(e.id)}</a><span className="meta"><span>{store.get('shows', e.showId)?.name}</span>{t ? <><span>{t.format.toUpperCase()}，{t.segCount} 段，{t.chars.toLocaleString()} 字</span><span>{t.hasTime ? '有時間碼' : '沒有時間碼'}</span></> : <span>還沒有逐字稿</span>}{m > 0 && <span>標記 {m}</span>}{p > 0 && <span>內容 {p}</span>}</span></span>{!t && <Btn onClick={() => openDialog('transcript', { epId: e.id })}>匯入</Btn>}</li>; })}</ul>}</div>
    </>
  );
}

const Row = memo(function Row({ s, sel, mark, cur, q, onTime, onText }: { s: Seg; sel: boolean; mark: MarkType | ''; cur: boolean; q: string; onTime: (i: number, shift: boolean) => void; onText: (s: Seg) => void }) {
  return <li id={`seg-${s.i}`} data-i={s.i} className={`${mark ? `m-${mark}` : ''} ${sel ? 'sel' : ''} ${cur ? 'cur' : ''}`}><button type="button" className="tc" title={s.a ? `原始時間碼 ${s.a}${s.b ? ` 到 ${s.b}` : ''}` : `第 ${s.i} 段`} aria-pressed={sel} aria-label={`選取第 ${s.i} 段${s.a ? ` ${s.a}` : ''}`} onClick={(e) => onTime(s.i, e.shiftKey)}>{s.a ? shortTime(s.a) : `#${s.i}`}</button><div>{s.s && <b>{s.s}</b>}<div className="txt" onDoubleClick={() => onText(s)}><Hl text={s.t} q={q} /></div></div></li>;
});

export function TranscriptPage({ id }: { id: string }) {
  const ep = useDoc('episodes', id), tr = useDoc('transcripts', id);
  const { segs, state } = useSegs(id);
  const allMarks = useAll('marks');
  const marks = useMemo(() => marksOf(allMarks, id), [allMarks, id]);
  const [pane, setPane] = usePref<'text' | 'marks' | 'ai'>('trPane', 'text');
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [exact, setExact] = useState('');
  const [q, setQ] = useState(''), dq = useDeferredValue(q.trim());
  const [only, setOnly] = useState(false), [who, setWho] = useState(''), [mf, setMf] = useState('');
  const [at, setAt] = useState(0);
  const [edit, setEdit] = useState<Seg | null>(null);
  const audio = useRef<HTMLAudioElement>(null), stopAt = useRef(Infinity);
  const [src, setSrc] = useState('');
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => { setSel(null); setQ(''); setWho(''); setSrc(''); setOnly(false); }, [id]);

  const speakers = useMemo(() => [...new Set(segs.map((s) => s.s).filter(Boolean))], [segs]);
  const hits = useMemo(() => (dq ? segs.filter((s) => s.t.toLowerCase().includes(dq.toLowerCase()) || s.s.toLowerCase().includes(dq.toLowerCase())).map((s) => s.i) : []), [segs, dq]);
  const markAt = useMemo(() => { const m = new Map<number, MarkType>(); for (const x of marks.toReversed()) if (x.from) for (let i = x.from; i <= x.to; i++) m.set(i, x.type); return m; }, [marks]);
  const hitSet = useMemo(() => new Set(hits), [hits]);
  const view = segs.filter((s) => (!who || s.s === who) && (!only || !dq || hitSet.has(s.i)));
  const jump = useCallback((i: number) => { setPane('text'); requestAnimationFrame(() => document.getElementById(`seg-${i}`)?.scrollIntoView({ block: 'center' })); }, [setPane]);
  useEffect(() => { setAt(0); if (hits.length) document.getElementById(`seg-${hits[0]}`)?.scrollIntoView({ block: 'center' }); }, [hits]);
  // 從資產庫點過來時，直接捲到那一段
  useEffect(() => { if (state === 'ready' && focusSeg) { const i = focusSeg; focusSeg = 0; setSel([i, i]); jump(i); } }, [state, jump]);
  const step = (d: number) => { if (!hits.length) return; const n = (at + d + hits.length) % hits.length; setAt(n); jump(hits[n]); };
  const onTime = useCallback((i: number, shift: boolean) => {
    setExact('');
    setSel((s) => (!s ? [i, i] : s[0] === i && s[1] === i ? null : shift || s[0] === s[1] ? [Math.min(s[0], i), Math.max(s[1], i)] : i >= s[0] && i <= s[1] ? [i, i] : [Math.min(s[0], i), Math.max(s[1], i)]));
  }, []);
  const onText = useCallback((s: Seg) => setEdit(s), []);
  // 用滑鼠或手指反白文字，就以反白的原文建立標記
  useEffect(() => {
    const f = () => {
      const g = getSelection();
      if (!g || g.isCollapsed || !g.rangeCount) return;
      const li = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>('.script li[data-i]');
      const a = li(g.anchorNode), b = li(g.focusNode);
      if (!a || !b) return;
      const x = +a.dataset.i!, y = +b.dataset.i!;
      const text = g.toString();
      const lo = Math.min(x, y), hi = Math.max(x, y);
      setSel([lo, hi]);
      setExact(lo === hi && countChars(text) > 1 && segs[lo - 1]?.t.includes(text.trim()) ? text.trim() : '');
    };
    document.addEventListener('pointerup', f); document.addEventListener('touchend', f);
    return () => { document.removeEventListener('pointerup', f); document.removeEventListener('touchend', f); };
  }, [segs]);

  if (!ep) return <Missing />;
  if (!tr) return <><EpisodeHead ep={ep} tab="transcript" /><div className="sec"><Empty title="這一集還沒有逐字稿"><p>支援 TXT、SRT、VTT。SRT 和 VTT 會完整保留原始時間碼。</p><Btn kind="solid" onClick={() => openDialog('transcript', { epId: id })}>匯入逐字稿</Btn></Empty></div></>;

  const picked = sel ? segs.slice(sel[0] - 1, sel[1]) : [];
  const text = exact || joinSegs(picked);
  const span = sel && picked[0]?.a ? [timeToMs(picked[0].a), endMs(segs, sel[1] - 1)] : null;
  const preset = (type: MarkType): Partial<Mark> => ({ epId: id, showId: ep.showId, type, from: sel![0], to: sel![1], a: picked[0].a, b: picked.at(-1)!.b, text });
  const play = (from: number, to: number) => { const el = audio.current; if (!el) return; stopAt.current = to / 1000; el.currentTime = from / 1000; void el.play().catch(() => toast('瀏覽器無法播放這個音檔。', { tone: 'bad' })); };
  const playMark = (m: Mark) => { const k = segs.findIndex((s) => s.i === m.to); if (k >= 0) play(timeToMs(m.a), endMs(segs, k)); };
  const shown = marks.filter((m) => !mf || m.type === mf);
  return (
    <>
      <EpisodeHead ep={ep} tab="transcript">
        <Btn onClick={() => openDialog('transcript', { epId: id })}>重新匯入</Btn>
        {tr.hasTime && <Btn onClick={() => void exportTranscript(id, 'srt')}>匯出 SRT</Btn>}
        {tr.hasTime && <Btn onClick={() => void exportTranscript(id, 'vtt')}>匯出 VTT</Btn>}
        <Btn onClick={() => void exportTranscript(id, 'txt')}>匯出 TXT</Btn>
        <Btn kind="text" onClick={() => void removeDoc('transcripts', id, `${ep.title} 的逐字稿`)}>刪除逐字稿</Btn>
      </EpisodeHead>
      <div className="sec" style={{ paddingBottom: 6 }}>
        <p className="meta" style={{ marginBottom: 10 }}><span>{tr.fileName}</span><span>{tr.segCount} 段</span><span>{tr.chars.toLocaleString()} 字</span>{tr.durationMs > 0 && <span>長度 {shortTime(`${Math.floor(tr.durationMs / 60000)}:${String(Math.floor(tr.durationMs / 1000) % 60).padStart(2, '0')}`)}</span>}<span>{tr.hasTime ? '時間碼保留原檔' : '原檔沒有時間碼'}</span>{tr.edited > 0 && <span>修改過 {tr.edited} 處</span>}<span>匯入 {stamp(tr.createdAt)}</span></p>
        {state === 'ready' && segs.length > 8 && <Density segs={segs} markAt={markAt} jump={jump} />}
      </div>
      {state === 'loading' && <p className="sec muted" role="status">正在讀取逐字稿…</p>}
      {state === 'broken' && <div className="sec"><Empty title="逐字稿內文不完整"><p>可能還在從其他裝置同步，或當時匯入沒有完成。可以重新讀取，或重新匯入原檔。</p><Btn onClick={() => store.reloadSegs(id)}>重新讀取</Btn></Empty></div>}
      {state === 'ready' && <div className={`desk p-${pane}`}>
        <div className="only-narrow"><Tabs label="檢視" value={pane} onChange={setPane} items={[{ id: 'text', label: '逐字稿' }, { id: 'marks', label: '標記', n: marks.length }, { id: 'ai', label: 'AI 分析' }]} /></div>
        <div className="script">
          <div className="toolbar tr">
            <Search id="seg-q" value={q} onChange={setQ} placeholder="搜尋這份逐字稿" />
            {dq && <span className="row"><span className="num small" role="status">{hits.length ? `${at + 1}/${hits.length}` : '沒有結果'}</span><Btn className="s" disabled={!hits.length} onClick={() => step(-1)}>上一筆</Btn><Btn className="s" disabled={!hits.length} onClick={() => step(1)}>下一筆</Btn><Btn className="s" pressed={only} onClick={() => setOnly(!only)}>只看符合</Btn></span>}
            {speakers.length > 1 && <Select label="講者" value={who} onChange={setWho} options={[{ value: '', label: '全部講者' }, ...speakers]} />}
            <span className="row">{speakers.length > 0 && <Btn kind="text" className="s" onClick={() => openDialog('speaker', { epId: id, names: speakers })}>講者名稱</Btn>}<Btn kind="text" className="s" onClick={() => openDialog('replace', { epId: id })}>尋找取代</Btn></span>
          </div>
          {tr.hasTime && <div style={{ padding: '10px 0' }}>{src ? <audio ref={audio} controls src={src} onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= stopAt.current) { e.currentTarget.pause(); stopAt.current = Infinity; } }} onError={() => { setSrc(''); toast('這個音檔無法播放，請改用 MP3 或 WAV。', { tone: 'bad' }); }} /> : <label className="pickfile"><input type="file" id="tr-audio" accept="audio/*,video/mp4" onChange={(e) => { const f = e.target.files?.[0]; if (f) setSrc(URL.createObjectURL(f)); }} /><span className="btn s">載入音檔對聽</span><span className="small muted">只在這個分頁播放，不會上傳</span></label>}</div>}
          <p className="muted small" style={{ padding: '8px 0' }}>點時間碼選取段落，再點另一段可以選一整段。也可以直接反白文字。連點兩下文字可修改錯字。</p>
          <ol>{view.map((s) => <Row key={s.i} s={s} q={dq} sel={!!sel && s.i >= sel[0] && s.i <= sel[1]} mark={markAt.get(s.i) ?? ''} cur={hits[at] === s.i} onTime={onTime} onText={onText} />)}</ol>
          {sel && picked.length > 0 && <div className="pick" role="region" aria-label="已選取的段落">
            <p>{exact ? `反白 ${countChars(exact)} 字` : `第 ${sel[0]}${sel[1] > sel[0] ? ` 到 ${sel[1]}` : ''} 段`}{span && `，${shortTime(picked[0].a)} 起，${Math.max(1, Math.round((span[1] - span[0]) / 1000))} 秒`}</p>
            {MARK_TYPES.map((m) => <Btn key={m.id} onClick={() => { openDialog('mark', { preset: preset(m.id) }); setSel(null); setExact(''); }}>{m.label}</Btn>)}
            {src && span && <Btn onClick={() => play(span[0], span[1])}>試聽</Btn>}
            {sel[0] === sel[1] && <Btn onClick={() => setEdit(picked[0])}>改字</Btn>}
            <Btn onClick={() => void copy(text, '選取的文字')}>複製</Btn>
            <Btn kind="text" onClick={() => { setSel(null); setExact(''); }}>取消</Btn>
          </div>}
        </div>
        <aside className="side">
          <div className="side-tabs" style={{ paddingTop: 10 }}><SideTabs pane={pane} setPane={setPane} n={marks.length} /></div>
          {pane === 'ai' ? <AnalysisPanel key={id} epId={id} focus="marks" segs={segs} /> : <div style={{ display: 'grid', gap: 12, paddingTop: 14 }}>
            <div className="row"><Select label="標記類型" className="mf" value={mf} onChange={setMf} options={[{ value: '', label: `全部標記（${marks.length}）` }, ...MARK_TYPES.map((m) => ({ value: m.id, label: `${m.label}（${marks.filter((x) => x.type === m.id).length}）` }))]} /></div>
            {marks.length > 0 && <div><Btn onClick={() => void exportCutList(id)}>匯出剪輯單 CSV</Btn></div>}
            {shown.length ? <ul className="list">{shown.map((m) => <li key={m.id} className="clip">
              <span className="row"><span className={`tag t-${m.type}`}>{markLabel(m.type)}</span>{m.from ? <button type="button" className="btn text s num" onClick={() => { setSel([m.from, m.to]); jump(m.from); }}>{m.a ? shortTime(m.a) : `第 ${m.from} 段`}</button> : <span className="small bad">對不上目前的逐字稿</span>}{m.source !== 'manual' && <span className="small muted">{SOURCE_LABEL[m.source]}</span>}</span>
              {m.title && <h3>{m.title}</h3>}
              {m.type === 'quote' ? <blockquote>{m.text}</blockquote> : <p className="clamp">{m.text}</p>}
              {m.note && <p className="muted small" style={{ whiteSpace: 'pre-wrap' }}>{m.note}</p>}
              <span className="ops" style={{ justifyContent: 'flex-start' }}>{src && m.a && m.from > 0 && <Btn kind="text" className="s" onClick={() => playMark(m)}>試聽</Btn>}<Btn kind="text" className="s" onClick={() => void copy(m.text, '原文')}>複製</Btn><Btn kind="text" className="s" onClick={() => toPiece(m)}>做成內容</Btn>{m.a && m.from > 0 && <Btn kind="text" className="s" onClick={() => void exportClipSrt(m)}>片段字幕</Btn>}<Btn kind="text" className="s" onClick={() => openDialog('mark', { id: m.id })}>編輯</Btn><Btn kind="text" className="s" onClick={() => void removeDoc('marks', m.id, m.title || m.text)}>刪除</Btn></span>
            </li>)}</ul> : <Empty title={marks.length ? '沒有這種標記' : '還沒有標記'}><p>{marks.length ? '換一種類型看看。' : '在逐字稿點時間碼選取段落，再按「精華」或「金句」。也可以請 AI 先找一輪。'}</p>{!marks.length && <Btn onClick={() => setPane('ai')}>用 AI 找精華</Btn>}</Empty>}
          </div>}
        </aside>
      </div>}
      {edit && <EditSeg epId={id} s={edit} close={() => setEdit(null)} />}
    </>
  );
}
const SideTabs = ({ pane, setPane, n }: { pane: string; setPane: (p: 'marks' | 'ai') => void; n: number }) => <div className="only-wide"><Tabs label="側欄" value={pane === 'ai' ? 'ai' : 'marks'} onChange={setPane} items={[{ id: 'marks', label: '標記', n }, { id: 'ai', label: 'AI 分析' }]} /></div>;

let focusSeg = 0;
export const focusOn = (i: number) => { focusSeg = i; };

/** 把標記變成再製內容，原文與時間碼一起帶過去。 */
export function toPiece(m: Mark) {
  openDialog('piece', { preset: { epId: m.epId, showId: m.showId, type: m.type === 'quote' ? 'quote' : 'hook', text: m.type === 'quote' ? m.text : '', title: m.title, markId: m.id, tags: m.tags, evidence: [{ seg: m.from, time: m.a, quote: m.text }] } });
}

function EditSeg({ epId, s, close }: { epId: string; s: Seg; close: () => void }) {
  const [t, setT] = useState(s.t), [who, setWho] = useState(s.s);
  const save = async () => { if (!t.trim()) return; await store.editSegs(epId, (x) => (x.i === s.i ? { ...x, t: t.trim(), s: who.trim() } : x)); close(); toast('已修改，時間碼不變'); };
  return <Dialog title={`修改第 ${s.i} 段`} onSubmit={() => void save()} dirty={t !== s.t || who !== s.s} onClose={close}><p className="num muted">{s.a ? `${s.a}${s.b ? ` 到 ${s.b}` : ''}` : '沒有時間碼'}</p><label className="field"><b>講者</b><input id="sg-who" value={who} onChange={(e) => setWho(e.target.value)} /></label><label className="field"><b>內容</b><textarea id="sg-text" rows={5} value={t} onChange={(e) => setT(e.target.value)} /></label></Dialog>;
}

/** 說話密度圖：高的地方講得密，低的地方停頓多；顏色是標記位置。點一下跳過去。 */
function Density({ segs, markAt, jump }: { segs: Seg[]; markAt: Map<number, MarkType>; jump: (i: number) => void }) {
  const bars = useMemo(() => {
    const timed = segs.length > 0 && segs.every((s) => s.a);
    const N = Math.min(90, segs.length);
    const total = timed ? endMs(segs, segs.length - 1) : segs.length;
    const start = timed ? timeToMs(segs[0].a) : 0;
    const out = Array.from({ length: N }, () => ({ n: 0, i: 0, w: 0, m: '' as MarkType | '' }));
    const pos = (v: number) => Math.min(N, Math.max(0, ((v - start) / Math.max(1, total - start)) * N));
    segs.forEach((s, k) => {
      // 一段話橫跨多格時，字數按時間比例分攤
      const a = pos(timed ? timeToMs(s.a) : k), z = Math.max(a + 0.001, pos(timed ? endMs(segs, k) : k + 1)), n = countChars(s.t);
      for (let c = Math.min(N - 1, Math.floor(a)); c < Math.min(N, Math.ceil(z)); c++) {
        const b = out[c], part = Math.max(0, Math.min(z, c + 1) - Math.max(a, c));
        b.n += (n * part) / (z - a);
        const m = markAt.get(s.i);
        if (m && !b.m && part > 0.05) { b.m = m; b.i = s.i; b.w = 2; } // 有標記的段落優先，點柱子會跳到標記
        else if (!b.i || part > b.w) { b.i = s.i; b.w = part; }
      }
    });
    const max = Math.max(...out.map((b) => b.n), 1);
    let last = segs[0]?.i ?? 1;
    return out.map((b) => { if (b.i) last = b.i; return { h: b.n / max, i: b.i || last, m: b.m }; });
  }, [segs, markAt]);
  return <figure><div className="density" role="group" aria-label="說話密度與標記位置">{bars.map((b, k) => <button type="button" key={k} tabIndex={k % 10 ? -1 : 0} className={b.m ? `m-${b.m}` : ''} title={segs[b.i - 1]?.a ? shortTime(segs[b.i - 1].a) : `第 ${b.i} 段`} aria-label={`跳到第 ${b.i} 段`} onClick={() => jump(b.i)}><i style={{ height: `${Math.max(3, b.h * 100)}%` }} /></button>)}</div><figcaption className="muted small">柱子越高，那段時間說的字越多。黃色是精華、粉紅是金句、淺藍是切點、朱紅是待查證。點柱子跳過去。</figcaption></figure>;
}
export const quoteOk = (text: string, segs: Seg[]) => normalize(joinSegs(segs)).includes(normalize(text));
export const sayTime = (t: string) => `口播約 ${speakSeconds(t)} 秒`;
