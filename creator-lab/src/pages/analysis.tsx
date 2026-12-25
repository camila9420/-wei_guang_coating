import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Analysis, Finding, Seg, Source } from '../lib/model.ts';
import { MARK_TYPES, PIECE_TYPES, SOCIALS, SOURCE_LABEL, markLabel, pieceLabel } from '../lib/model.ts';
import { buildPrompt, parseReply, splitParts, verify, type Focus } from '../lib/analysis.ts';
import { store, useAll, useDoc } from '../lib/store.ts';
import { aiError, aiState, askClaude, onAi, type SampleError } from '../lib/platform.ts';
import { shortTime } from '../lib/transcript.ts';
import { countChars, stamp } from '../lib/util.ts';
import { Btn, Check, confirm, copy, Field, Select, Tabs, toast } from '../ui/kit.tsx';

const VERDICT = { pass: '原文比對相符', warn: '需要留意', fail: '找不到依據' } as const;

interface Job { epId: string; focus: Focus; text: string; ctl: AbortController; started: number }
// 分析在背景進行，切換頁面也不會中斷
let job: Job | null = null;
const jobSubs = new Set<() => void>();
const setJob = (j: Job | null) => { job = j; jobSubs.forEach((f) => f()); };
const useJob = () => useSyncExternalStore((f) => { jobSubs.add(f); return () => { jobSubs.delete(f); }; }, () => job);
export const useAi = () => useSyncExternalStore(onAi, aiState);

function saveReply(epId: string, focus: Focus, range: string, raw: string, segs: Seg[], source: Source): Analysis {
  const ep = store.get('episodes', epId)!;
  const reply = parseReply(raw);
  const { findings, skipped } = verify(reply, segs, store.get('shows', ep.showId), ep);
  if (!findings.length) throw new Error('這份結果裡沒有可用的項目。請確認 JSON 內有 marks 或 pieces。');
  const a = store.add('analyses', { epId, focus, range, source, findings, skipped });
  if (reply.truncated) toast('回覆不完整，已保留讀得到的項目。', { tone: 'bad' });
  return a;
}

export function AnalysisPanel({ epId, focus, segs }: { epId: string; focus: Focus; segs: Seg[] }) {
  const ep = useDoc('episodes', epId)!;
  const show = useDoc('shows', ep.showId);
  const ai = useAi();
  const running = useJob();
  const all = useAll('analyses');
  const [way, setWay] = useState<'ai' | 'paste' | null>(null);
  const mode = way ?? (ai === 'none' ? 'paste' : 'ai');
  const [types, setTypes] = useState<string[]>(focus === 'marks' ? ['highlight', 'quote', 'cut'] : ['short_title', 'hook', 'quote', 'post', 'summary', 'hashtag']);
  const [plats, setPlats] = useState<string[]>(['Instagram', 'Threads']);
  const [extra, setExtra] = useState('');
  const [deep, setDeep] = useState(false);
  const [part, setPart] = useState(0);
  const [raw, setRaw] = useState('');
  const [err, setErr] = useState('');
  const parts = useMemo(() => splitParts(segs), [segs]);
  const cur = parts[Math.min(part, parts.length - 1)] ?? [];
  const range = parts.length > 1 ? `第 ${part + 1} 部分，共 ${parts.length} 部分` : '全集';
  const history = all.filter((a) => a.epId === epId && a.focus === focus).sort((a, b) => b.createdAt - a.createdAt);
  const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));
  const ready = types.length > 0 && cur.length > 0 && (focus === 'marks' || !types.includes('post') || plats.length > 0);
  const prompt = () => buildPrompt(show, ep, cur, { focus, types, platforms: plats, extra });

  const run = async () => {
    setErr('');
    const mine: Job = { epId, focus, text: '', ctl: new AbortController(), started: Date.now() };
    setJob(mine);
    try {
      const r = await askClaude(prompt(), { deep, signal: mine.ctl.signal, onText: (text) => { if (job?.ctl === mine.ctl) setJob({ ...mine, text }); } });
      try {
        const a = saveReply(epId, focus, range, r.text, segs, 'ai');
        toast(`分析完成，共 ${a.findings.length} 項待你確認`);
      } catch (e) { setRaw(r.text); setWay('paste'); setErr(`${(e as Error).message} Claude 的原始回覆已放在下方，可以修正後匯入。`); }
    } catch (e) {
      const x = e as SampleError;
      if (x.code !== 'cancelled') { setErr(aiError(x)); if (x.text) { setRaw(x.text); } }
    } finally { if (job?.ctl === mine.ctl) setJob(null); }
  };
  const importRaw = () => {
    setErr('');
    try { const a = saveReply(epId, focus, '匯入結果', raw, segs, 'import'); setRaw(''); toast(`已匯入 ${a.findings.length} 項，請逐項確認`); } catch (e) { setErr((e as Error).message); }
  };
  if (!segs.length) return <p className="muted">匯入逐字稿後才能分析。</p>;
  const id = `an-${focus}`;
  return (
    <div className="ai">
      <Tabs label="分析方式" value={mode} onChange={setWay} items={[{ id: 'ai', label: '用 Claude 分析' }, { id: 'paste', label: '用其他 AI，貼回結果' }]} />
      <div className="field"><b>要找什麼</b><div className="checks">{(focus === 'marks' ? MARK_TYPES : PIECE_TYPES).map((t) => <Check key={t.id} checked={types.includes(t.id)} onChange={(on) => setTypes(toggle(types, t.id, on))}>{t.label}</Check>)}</div></div>
      {focus === 'pieces' && types.includes('post') && <div className="field"><b>貼文平台</b><div className="checks">{SOCIALS.map((s) => <Check key={s} checked={plats.includes(s)} onChange={(on) => setPlats(toggle(plats, s, on))}>{s}</Check>)}</div></div>}
      {parts.length > 1 && <Field label="分析範圍" htmlFor={`${id}-part`} hint="這集逐字稿較長，請分次分析"><Select id={`${id}-part`} value={String(part)} onChange={(v) => setPart(+v)} options={parts.map((p, k) => ({ value: String(k), label: `第 ${k + 1} 部分：${p[0].a ? shortTime(p[0].a) : `#${p[0].i}`} 到 ${p.at(-1)!.a ? shortTime(p.at(-1)!.a) : `#${p.at(-1)!.i}`}` }))} /></Field>}
      <Field label="補充要求（選填）" htmlFor={`${id}-extra`}><textarea id={`${id}-extra`} rows={2} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="例如 這次想主打創業的部分" /></Field>
      {mode === 'ai' ? <>
        {ai === 'checking' && <p className="muted">正在確認能不能呼叫 Claude…</p>}
        {ai === 'none' && <p className="flag"><span>這個畫面不能直接呼叫 Claude。請改用右邊的「用其他 AI，貼回結果」。</span></p>}
        {ai === 'ready' && (running ? <Progress j={running} here={running.epId === epId && running.focus === focus} /> : <>
          <Check checked={deep} onChange={setDeep}>用較深入的模型（較慢，也用掉較多額度）</Check>
          <div className="row"><Btn kind="solid" id={`${id}-run`} disabled={!ready} onClick={() => void run()}>開始分析</Btn></div>
          <p className="muted small">會把這段逐字稿與節目設定送給 Claude，使用你自己的 Claude 額度。結果會先回到逐字稿比對原文，通過後由你決定要不要採用。</p></>)}
      </> : <>
        <div className="field"><b>第一步：複製指令，貼到任一 AI 對話</b><div className="row"><Btn id={`${id}-copy`} disabled={!ready} onClick={() => void copy(prompt(), '分析指令')}>複製分析指令</Btn><span className="muted small">含逐字稿，約 {countChars(ready ? prompt() : '').toLocaleString()} 字</span></div></div>
        <Field label="第二步：把 AI 回覆的 JSON 貼回來" htmlFor={`${id}-raw`}><textarea id={`${id}-raw`} rows={6} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={focus === 'marks' ? '{"marks":[…]}' : '{"pieces":[…]}'} /></Field>
        <div className="row"><Btn kind="solid" id={`${id}-import`} disabled={!raw.trim()} onClick={importRaw}>匯入並比對原文</Btn></div>
      </>}
      {err && <p className="flag" role="alert"><span>{err}</span></p>}
      {history.map((a, k) => <Review key={a.id} a={a} open={k === 0} segs={segs} />)}
    </div>
  );
}

function Progress({ j, here }: { j: Job; here: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.floor((Date.now() - j.started) / 1000);
  return <div className="progress" role="status"><p>{here ? '' : '另一集的分析正在進行。'}{j.text ? `正在寫出結果，已收到 ${countChars(j.text).toLocaleString()} 字` : 'Claude 正在讀逐字稿'}，{s} 秒</p><Btn onClick={() => j.ctl.abort()}>停止</Btn></div>;
}

function Review({ a, open, segs }: { a: Analysis; open: boolean; segs: Seg[] }) {
  const left = a.findings.filter((f) => f.state === 'new');
  const good = left.filter((f) => f.verdict === 'pass');
  const box = useRef<HTMLDetailsElement>(null);
  const keep = (list: Finding[]) => {
    const ep = store.get('episodes', a.epId)!;
    for (const f of list) {
      const bad = f.verdict !== 'pass';
      if (f.group === 'mark') store.add('marks', { epId: a.epId, showId: ep.showId, type: f.verdict === 'fail' ? 'check' : f.markType, from: f.from, to: f.to, a: f.a, b: f.b, text: f.text, title: f.title, note: [f.reason, ...f.issues.map((i) => `待確認：${i}`)].filter(Boolean).join('\n'), source: a.source, tags: f.tags });
      else store.add('pieces', { epId: a.epId, showId: ep.showId, type: f.pieceType, platform: f.platform, title: f.title, text: f.text, evidence: f.evidence, source: a.source, tags: f.tags, needsCheck: bad, checkNote: f.issues.join('；') });
    }
    done(list, 'kept');
    toast(`已採用 ${list.length} 項`);
  };
  const done = (list: Finding[], state: Finding['state']) => { const ids = new Set(list.map((f) => f.id)); const now = store.get('analyses', a.id)!; store.put('analyses', { ...now, findings: now.findings.map((f) => (ids.has(f.id) ? { ...f, state } : f)) }); };
  const n = (v: Finding['verdict']) => a.findings.filter((f) => f.verdict === v).length;
  return (
    <details open={open && left.length > 0} ref={box} style={{ borderTop: '1px solid var(--ink)', paddingTop: 10 }}>
      <summary>{stamp(a.createdAt)}，{SOURCE_LABEL[a.source]}，{left.length ? `${left.length} 項待確認` : '已全部處理'}</summary>
      <p className="muted small" style={{ margin: '8px 0' }}>{a.range}。比對原文：相符 {n('pass')}、需留意 {n('warn')}、找不到依據 {n('fail')}{a.skipped ? `；格式不符略過 ${a.skipped}` : ''}。</p>
      <div className="row" style={{ marginBottom: 10 }}>
        {good.length > 0 && <Btn kind="solid" className="s" onClick={() => keep(good)}>採用 {good.length} 項相符的</Btn>}
        {left.length > 0 && <Btn className="s" onClick={() => done(left, 'dropped')}>其餘略過</Btn>}
        <Btn kind="text" className="s" onClick={() => confirm({ title: '刪除這次分析紀錄？', body: '已經採用的標記和內容不受影響。', yes: '刪除', run: () => void store.remove([{ kind: 'analyses', id: a.id }]) })}>刪除紀錄</Btn>
      </div>
      <ul className="list">{a.findings.map((f) => {
        const k = f.from ? segs.find((s) => s.i === f.from) : undefined;
        return <li key={f.id} className="finding" style={f.state === 'new' ? {} : { opacity: .55 }}>
          <span className="row"><span className={`tag ${f.group === 'mark' ? `t-${f.markType}` : ''}`}>{f.group === 'mark' ? markLabel(f.markType) : pieceLabel(f.pieceType)}{f.platform && ` ${f.platform}`}</span><span className={`tag ${f.verdict}`}>{VERDICT[f.verdict]}</span>{f.a ? <span className="num muted small">{shortTime(f.a)}{f.b && ` 到 ${shortTime(f.b)}`}</span> : k ? <span className="muted small">第 {f.from} 段</span> : null}</span>
          {f.title && <h3>{f.title}</h3>}
          <p className={f.group === 'mark' ? 'clamp' : ''} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{f.text}</p>
          {f.reason && <p className="muted small">{f.reason}</p>}
          {f.issues.length > 0 && <ul>{f.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
          {f.group === 'piece' && f.evidence.length > 0 && f.pieceType !== 'quote' && <details><summary className="small">依據 {f.evidence.length} 筆</summary>{f.evidence.map((e, x) => <p key={x} className="ev">{e.time && <span className="num">{shortTime(e.time)}　</span>}{e.quote}</p>)}</details>}
          {f.state === 'new' ? <span className="row"><Btn className="s" onClick={() => keep([f])}>{f.verdict === 'fail' ? '採用並標為待查證' : '採用'}</Btn><Btn kind="text" className="s" onClick={() => done([f], 'dropped')}>略過</Btn></span> : <span className="muted small">{f.state === 'kept' ? '已採用' : '已略過'}　<button type="button" className="btn text s" onClick={() => done([f], 'new')}>改回待確認</button></span>}
        </li>;
      })}</ul>
    </details>
  );
}
