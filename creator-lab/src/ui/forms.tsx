import { useMemo, useState } from 'react';
import type { Episode, Mark, MarkType, Money, Piece, PieceType, Project, Show, TimeLog } from '../lib/model.ts';
import { IN_CATS, MARK_TYPES, OUT_CATS, PALETTE, PIECE_TYPES, PLATFORM_OPTIONS, PROJECT_STATUS, PROJECT_TYPES, SHOW_KINDS, SHOW_STATUS, SOCIALS, STAGES, TASKS, TAX_OPTIONS } from '../lib/model.ts';
import { defaultChecks, make } from '../lib/blank.ts';
import { store, useAll, useMeta, epName } from '../lib/store.ts';
import { decodeText, parseTranscript, shortTime, type Parsed } from '../lib/transcript.ts';
import { contrast, inkOn, isHttp, newId, splitTags, today } from '../lib/util.ts';
import { Area, Btn, Check, closeDialog, Dialog, Field, go, Input, ManualCopy, Select, toast, useDraft, useUi } from './kit.tsx';

const tagText = (t: string[]) => t.join('、');
/** 金額與時數欄位以文字編輯，存檔時才轉數字。 */
const toNum = (s: string) => { const n = Number(s.replace(/[,，\s]/g, '').normalize('NFKC')); return Number.isFinite(n) ? n : NaN; };
const showOptions = (shows: Show[], none?: string) => [...(none !== undefined ? [{ value: '', label: none }] : []), ...shows.map((s) => ({ value: s.id, label: s.name }))];

function ShowForm({ id }: { id?: string }) {
  const [v, set, dirty] = useDraft<Show & { tagsRaw: string }>(`show${id ?? ''}`, () => { const s = (id && store.get('shows', id)) || make('shows', { platforms: [{ name: 'Apple Podcasts', url: '' }, { name: 'Spotify', url: '' }] }); return { ...s, tagsRaw: tagText(s.hashtags) }; });
  const save = () => {
    if (!v.name.trim()) return;
    const { tagsRaw, ...s } = v;
    store.put('shows', { ...s, name: v.name.trim(), hashtags: splitTags(tagsRaw), platforms: v.platforms.filter((p) => p.name) });
    closeDialog(); toast(id ? '節目資料已更新' : `已建立「${v.name.trim()}」`);
    if (!id) go('show', v.id);
  };
  const plat = (k: number, p: Partial<{ name: string; url: string }>) => set({ platforms: v.platforms.map((x, n) => (n === k ? { ...x, ...p } : x)) });
  return (
    <Dialog title={id ? '編輯節目' : '新增節目'} onSubmit={save} dirty={dirty} wide>
      <div className="form">
        <Field label="節目名稱" htmlFor="sh-name"><Input id="sh-name" required autoFocus={!id} value={v.name} onChange={(name) => set({ name })} /></Field>
        <Field label="一句話介紹" htmlFor="sh-tag"><Input id="sh-tag" value={v.tagline} onChange={(tagline) => set({ tagline })} /></Field>
        <Field label="類型" htmlFor="sh-kind"><Select id="sh-kind" value={v.kind} onChange={(kind) => set({ kind })} options={SHOW_KINDS} /></Field>
        <Field label="狀態" htmlFor="sh-status"><Select id="sh-status" value={v.status} onChange={(s) => set({ status: s as Show['status'] })} options={Object.entries(SHOW_STATUS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="主持人" htmlFor="sh-hosts"><Input id="sh-hosts" value={v.hosts} onChange={(hosts) => set({ hosts })} /></Field>
        <Field label="更新頻率" htmlFor="sh-cad"><Input id="sh-cad" placeholder="例如 每週三早上七點" value={v.cadence} onChange={(cadence) => set({ cadence })} /></Field>
        <h3>品牌色</h3>
        <div className="field wide">
          <div className="swatches">{PALETTE.map((p) => <button type="button" key={p.name} title={p.name} aria-label={p.name} aria-pressed={v.color === p.color && v.accent === p.accent} style={{ '--a': p.color, '--b': p.accent } as React.CSSProperties} onClick={() => set({ color: p.color, accent: p.accent })} />)}</div>
          <small>用在節目封面、進度圖和各頁的節目標示。也可以自訂：</small>
        </div>
        <Field label="主色" htmlFor="sh-c1"><Input id="sh-c1" type="color" value={v.color} onChange={(color) => set({ color })} /></Field>
        <Field label="撞色" htmlFor="sh-c2" hint={contrast(v.color, v.accent) < 1.6 ? '這兩個顏色太接近，封面上會看不清楚' : undefined}><Input id="sh-c2" type="color" value={v.accent} onChange={(accent) => set({ accent })} /></Field>
        <h3>受眾與語氣</h3>
        <p className="muted small">這幾欄會寫進 AI 分析指令，讓標題與貼文符合這個節目的口吻。</p>
        <Field label="受眾" htmlFor="sh-aud" wide><Area id="sh-aud" placeholder="誰在聽？他們在什麼情境下聽、想得到什麼？" value={v.audience} onChange={(audience) => set({ audience })} /></Field>
        <Field label="語氣" htmlFor="sh-tone"><Area id="sh-tone" placeholder="例如 像朋友聊天，溫和但有觀點" value={v.tone} onChange={(tone) => set({ tone })} /></Field>
        <Field label="避免的用語或寫法" htmlFor="sh-avoid"><Area id="sh-avoid" placeholder="例如 農場標題、過多驚嘆號" value={v.avoid} onChange={(avoid) => set({ avoid })} /></Field>
        <Field label="固定行動呼籲" htmlFor="sh-cta"><Area id="sh-cta" placeholder="例如 完整內容請搜尋節目名稱" value={v.cta} onChange={(cta) => set({ cta })} /></Field>
        <Field label="固定 Hashtag" htmlFor="sh-ht" hint="用空白或頓號分隔，不必打 #"><Area id="sh-ht" value={v.tagsRaw} onChange={(tagsRaw) => set({ tagsRaw })} /></Field>
        <Field label="節目說明" htmlFor="sh-desc" wide><Area id="sh-desc" rows={3} value={v.description} onChange={(description) => set({ description })} /></Field>
        <h3>發布平台</h3>
        <div className="wide" style={{ display: 'grid', gap: 10 }}>
          {v.platforms.map((p, k) => (
            <div className="row" key={k} style={{ flexWrap: 'nowrap' }}>
              <Select label={`平台 ${k + 1}`} value={p.name} onChange={(name) => plat(k, { name })} options={PLATFORM_OPTIONS} />
              <Input label={`${p.name} 網址`} inputMode="url" placeholder="節目頁網址（選填）" value={p.url} onChange={(url) => plat(k, { url })} />
              <Btn kind="text" onClick={() => set({ platforms: v.platforms.filter((_, n) => n !== k) })}>移除</Btn>
            </div>
          ))}
          <div><Btn onClick={() => set({ platforms: [...v.platforms, { name: PLATFORM_OPTIONS.find((o) => !v.platforms.some((p) => p.name === o)) ?? '網站', url: '' }] })}>加入平台</Btn></div>
          <small className="muted">新增單集時，會依這份清單建立發布檢查表。</small>
        </div>
      </div>
    </Dialog>
  );
}

function EpisodeForm({ id, showId }: { id?: string; showId?: string }) {
  const shows = useAll('shows');
  const [v, set, dirty] = useDraft<Episode & { tagsRaw: string }>(`ep${id ?? ''}`, () => {
    const pick = showId || shows.find((s) => s.status === 'active')?.id || shows[0]?.id || '';
    const e = (id && store.get('episodes', id)) || make('episodes', { showId: pick, no: nextNo(pick) });
    return { ...e, tagsRaw: tagText(e.tags) };
  });
  const save = () => {
    if (!v.title.trim() || !v.showId) return;
    const { tagsRaw, ...e } = v;
    const show = store.get('shows', v.showId);
    const next: Episode = { ...e, title: v.title.trim(), tags: splitTags(tagsRaw) };
    if (!id) {
      next.checks = defaultChecks();
      next.stageLog = [{ stage: next.stage, at: Date.now() }];
      next.publishes = (show?.platforms ?? []).map((p) => ({ id: newId(), platform: p.name, url: '', done: false }));
    } else {
      const old = store.get('episodes', id);
      // 以最新資料為底，只覆蓋這張表單上的欄位
      if (old) Object.assign(next, { ...old, showId: v.showId, no: v.no, title: next.title, guest: v.guest, recordDate: v.recordDate, publishDate: v.publishDate, tags: next.tags });
      if (old && old.showId !== v.showId) for (const k of ['marks', 'pieces', 'transcripts'] as const) for (const d of store.all(k)) if (('epId' in d ? d.epId : d.id) === id) store.patch(k, d.id, { showId: v.showId });
    }
    store.put('episodes', next);
    closeDialog(); toast(id ? '單集資料已更新' : '已建立單集');
    if (!id) go('episode', next.id);
  };
  if (!shows.length) return <Dialog title="先建立節目" foot={<Btn kind="solid" onClick={() => { closeDialog(); go('shows'); }}>前往節目</Btn>}><p>單集要放在節目底下。請先新增一個節目。</p></Dialog>;
  return (
    <Dialog title={id ? '編輯單集' : '新增單集'} onSubmit={save} dirty={dirty}>
      <div className="form">
        <Field label="節目" htmlFor="ep-show"><Select id="ep-show" value={v.showId} onChange={(s) => set(id ? { showId: s } : { showId: s, no: nextNo(s) })} options={showOptions(shows)} /></Field>
        <Field label="集數" htmlFor="ep-no"><Input id="ep-no" value={v.no} onChange={(no) => set({ no })} /></Field>
        <Field label="單集標題" htmlFor="ep-title" wide hint="還沒定案可以先寫暫定題目"><Input id="ep-title" required autoFocus={!id} value={v.title} onChange={(title) => set({ title })} /></Field>
        <Field label="來賓" htmlFor="ep-guest"><Input id="ep-guest" value={v.guest} onChange={(guest) => set({ guest })} /></Field>
        <Field label="主題標籤" htmlFor="ep-tags" hint="用空白或頓號分隔"><Input id="ep-tags" value={v.tagsRaw} onChange={(tagsRaw) => set({ tagsRaw })} /></Field>
        <Field label="錄音日期" htmlFor="ep-rec"><Input id="ep-rec" type="date" value={v.recordDate} onChange={(recordDate) => set({ recordDate })} /></Field>
        <Field label="上線日期" htmlFor="ep-pub"><Input id="ep-pub" type="date" value={v.publishDate} onChange={(publishDate) => set({ publishDate })} /></Field>
        {!id && <Field label="目前階段" htmlFor="ep-stage"><Select id="ep-stage" value={v.stage} onChange={(s) => set({ stage: s as Episode['stage'] })} options={STAGES.map((s) => ({ value: s.id, label: s.label }))} /></Field>}
      </div>
    </Dialog>
  );
}
function nextNo(showId: string): string {
  const nums = store.all('episodes').filter((e) => e.showId === showId).map((e) => parseInt(e.no, 10)).filter(Number.isFinite);
  return String(nums.length ? Math.max(...nums) + 1 : 1);
}

function ImportTranscript({ epId }: { epId?: string }) {
  const eps = useAll('episodes'), shows = useAll('shows');
  const [target, setTarget] = useState(epId ?? '');
  const [draft, setDraft, dirty] = useDraft('transcript', () => ({ name: '', text: '' }));
  const [enc, setEnc] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const parsed = useMemo<Parsed | null>(() => (draft.text.trim() ? parseTranscript(draft.name || '貼上內容.txt', draft.text) : null), [draft]);
  const old = target ? store.get('transcripts', target) : undefined;
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(txt|srt|vtt)$/i.test(f.name)) { setErr('只支援 TXT、SRT、VTT 檔。Word 檔請先另存成純文字。'); return; }
    const d = decodeText(await f.arrayBuffer());
    setErr(''); setEnc(d.encoding); setDraft({ name: f.name, text: d.text });
  };
  const save = async () => {
    const ep = store.get('episodes', target);
    if (!ep || !parsed?.segs.length || busy) return;
    setBusy(true);
    try {
      const lost = await store.saveTranscript(ep.id, ep.showId, draft.name || '貼上內容.txt', parsed);
      closeDialog(); go('transcript', ep.id);
      toast(lost ? `已匯入。有 ${lost} 筆舊標記對不上新內容，文字已保留。` : `已匯入 ${parsed.segs.length} 段`);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog title="匯入逐字稿" onSubmit={save} submit={busy ? '儲存中…' : old ? '取代現有逐字稿' : '匯入'} dirty={dirty} wide>
      <Field label="放到哪一集" htmlFor="tr-ep"><Select id="tr-ep" value={target} onChange={setTarget} options={[{ value: '', label: '請選擇單集' }, ...eps.toSorted((a, b) => b.createdAt - a.createdAt).map((e) => ({ value: e.id, label: `${shows.find((s) => s.id === e.showId)?.name ?? ''}｜${epName(e.id)}` }))]} /></Field>
      <Field label="選擇檔案（TXT、SRT、VTT）" htmlFor="tr-file" hint="可辨識 UTF-8、UTF-16 與 Big5 編碼。檔案只在你的瀏覽器裡解析。">
        <input id="tr-file" type="file" accept=".txt,.srt,.vtt,text/plain,text/vtt" onChange={(e) => void pick(e.target.files?.[0])} onDragOver={(e) => e.preventDefault()} />
      </Field>
      <Field label="或直接貼上內容" htmlFor="tr-text"><textarea id="tr-text" rows={7} value={draft.text} onChange={(e) => setDraft({ text: e.target.value })} placeholder={'1\n00:00:01,000 --> 00:00:04,200\n主持人：歡迎收聽…'} /></Field>
      {err && <p className="bad" role="alert">{err}</p>}
      {parsed && (parsed.segs.length
        ? <div className="prose">
            <h3>讀到 {parsed.segs.length} 段，{parsed.hasTime ? '含時間碼' : '沒有時間碼'}</h3>
            <p className="meta"><span>格式 {parsed.format.toUpperCase()}</span>{enc && <span>編碼 {enc}</span>}{parsed.hasTime && <span>原始時間碼 {parsed.segs[0].a} 到 {parsed.segs.at(-1)!.b || parsed.segs.at(-1)!.a}</span>}<span>講者 {[...new Set(parsed.segs.map((s) => s.s).filter(Boolean))].slice(0, 6).join('、') || '未標示'}</span></p>
            {parsed.warnings.map((w) => <p key={w} className="flag"><span>{w}</span></p>)}
            <ul className="list" style={{ paddingLeft: 0, listStyle: 'none' }}>{parsed.segs.slice(0, 3).map((s) => <li key={s.i} className="small"><span className="num muted">{s.a ? shortTime(s.a) : `#${s.i}`}</span>　{s.s && <b>{s.s}：</b>}{s.t}</li>)}</ul>
          </div>
        : <p className="bad" role="alert">讀不到任何段落。請確認檔案內容不是空的，SRT 要有「00:00:01,000 --&gt; 00:00:04,000」這樣的時間行。</p>)}
      {old && <p className="flag"><span>這一集已有逐字稿（{old.fileName}，{old.segCount} 段{old.edited ? `，修改過 ${old.edited} 處` : ''}）。匯入後會取代它，既有標記會依文字重新對位。</span></p>}
      {parsed?.segs.length && !target ? <p className="bad">請先選擇單集。</p> : null}
    </Dialog>
  );
}

function MarkForm({ id, preset }: { id?: string; preset?: Partial<Mark> }) {
  const [v, set, dirty] = useDraft<Mark & { tagsRaw: string }>(`mark${id ?? ''}`, () => { const m = (id && store.get('marks', id)) || make('marks', preset); return { ...m, tagsRaw: tagText(m.tags) }; });
  const save = () => { const { tagsRaw, ...m } = v; store.put('marks', { ...m, tags: splitTags(tagsRaw) }); closeDialog(); toast(id ? '標記已更新' : '已加入標記'); };
  return (
    <Dialog title={id ? '編輯標記' : '加入標記'} onSubmit={save} dirty={dirty}>
      <p className="meta"><span>{epName(v.epId)}</span>{v.a && <span className="num">{v.a}{v.b && ` 到 ${v.b}`}</span>}</p>
      <blockquote className="clamp">{v.text}</blockquote>
      <div className="form">
        <Field label="類型" htmlFor="mk-type" hint={MARK_TYPES.find((m) => m.id === v.type)?.hint}><Select id="mk-type" value={v.type} onChange={(t) => set({ type: t as MarkType })} options={MARK_TYPES.map((m) => ({ value: m.id, label: m.label }))} /></Field>
        <Field label="標題或代號" htmlFor="mk-title"><Input id="mk-title" value={v.title} onChange={(title) => set({ title })} /></Field>
        <Field label="備註" htmlFor="mk-note" wide><Area id="mk-note" placeholder="給剪輯師或自己的說明" value={v.note} onChange={(note) => set({ note })} /></Field>
        <Field label="標籤" htmlFor="mk-tags" wide hint="用空白或頓號分隔，之後可在資產庫依標籤找到"><Input id="mk-tags" value={v.tagsRaw} onChange={(tagsRaw) => set({ tagsRaw })} /></Field>
      </div>
    </Dialog>
  );
}

function PieceForm({ id, preset }: { id?: string; preset?: Partial<Piece> }) {
  const eps = useAll('episodes'), shows = useAll('shows');
  const [v, set, dirty] = useDraft<Piece & { tagsRaw: string }>(`piece${id ?? ''}`, () => { const p = (id && store.get('pieces', id)) || make('pieces', preset); return { ...p, tagsRaw: tagText(p.tags) }; });
  const save = () => {
    if (!v.text.trim()) return;
    const { tagsRaw, ...p } = v;
    store.put('pieces', { ...p, showId: store.get('episodes', v.epId)?.showId ?? v.showId, tags: splitTags(tagsRaw) });
    closeDialog(); toast(id ? '內容已更新' : '已加入內容');
  };
  const type = PIECE_TYPES.find((t) => t.id === v.type)!;
  return (
    <Dialog title={id ? '編輯內容' : `新增${type.label}`} onSubmit={save} dirty={dirty}>
      <div className="form">
        <Field label="類型" htmlFor="pc-type" hint={type.hint}><Select id="pc-type" value={v.type} onChange={(t) => set({ type: t as PieceType })} options={PIECE_TYPES.map((p) => ({ value: p.id, label: p.label }))} /></Field>
        <Field label="來自哪一集" htmlFor="pc-ep"><Select id="pc-ep" value={v.epId} onChange={(epId) => set({ epId })} options={[{ value: '', label: '不屬於特定單集' }, ...eps.map((e) => ({ value: e.id, label: `${shows.find((s) => s.id === e.showId)?.name ?? ''}｜${epName(e.id)}` }))]} /></Field>
        {(v.type === 'knowledge' || v.type === 'post') && <Field label="標題" htmlFor="pc-title" wide><Input id="pc-title" value={v.title} onChange={(title) => set({ title })} /></Field>}
        <Field label="內容" htmlFor="pc-text" wide><Area id="pc-text" rows={4} value={v.text} onChange={(text) => set({ text })} /></Field>
        {v.type === 'post' && <Field label="平台" htmlFor="pc-plat"><Select id="pc-plat" value={v.platform} onChange={(platform) => set({ platform })} options={[{ value: '', label: '未指定' }, ...SOCIALS]} /></Field>}
        <Field label="標籤" htmlFor="pc-tags" hint="用空白或頓號分隔"><Input id="pc-tags" value={v.tagsRaw} onChange={(tagsRaw) => set({ tagsRaw })} /></Field>
      </div>
    </Dialog>
  );
}

function UseForm({ kind, id }: { kind: 'marks' | 'pieces'; id: string }) {
  const [v, set, dirty] = useDraft('use', () => ({ date: today(), where: '', note: '' }));
  const doc = store.get(kind, id);
  if (!doc) return null;
  const save = () => {
    if (!v.where.trim()) return;
    const uses = [...doc.uses, { id: newId(), ...v }];
    if (kind === 'pieces') store.patch('pieces', id, { uses, status: 'used' }); else store.patch('marks', id, { uses });
    closeDialog(); toast('已記錄使用');
  };
  return (
    <Dialog title="記錄使用" onSubmit={save} dirty={dirty}>
      <blockquote className="clamp">{doc.text}</blockquote>
      <div className="form">
        <Field label="用在哪裡" htmlFor="us-where"><><input id="us-where" list="us-list" required autoFocus value={v.where} onChange={(e) => set({ where: e.target.value })} /><datalist id="us-list">{[...SOCIALS, '下一集節目', '課程講義', '客戶提案'].map((s) => <option key={s} value={s} />)}</datalist></></Field>
        <Field label="日期" htmlFor="us-date"><Input id="us-date" type="date" value={v.date} onChange={(date) => set({ date })} /></Field>
        <Field label="備註或連結" htmlFor="us-note" wide><Input id="us-note" value={v.note} onChange={(note) => set({ note })} /></Field>
      </div>
      {doc.uses.length > 0 && <><h3>使用紀錄</h3><ul className="list">{doc.uses.map((u) => <li key={u.id} className="item"><span className="main">{u.date}　{u.where}{u.note && (isHttp(u.note) ? <>　<a href={u.note} target="_blank" rel="noreferrer">開啟連結</a></> : `　${u.note}`)}</span><Btn kind="text" onClick={() => { const cur = store.get(kind, id)!; store.patch(kind, id, { uses: cur.uses.filter((x) => x.id !== u.id) }); }}>刪除</Btn></li>)}</ul></>}
    </Dialog>
  );
}

function ProjectForm({ id }: { id?: string }) {
  const shows = useAll('shows'), meta = useMeta();
  const [v, set, dirty] = useDraft(`pj${id ?? ''}`, () => { const p = (id && store.get('projects', id)) || make('projects', { rate: meta.rate, startDate: today() }); return { ...p, q: p.quote ? String(p.quote) : '', h: p.estHours ? String(p.estHours) : '', r: String(p.rate) }; });
  const bad = [v.q, v.h, v.r].some((x) => Number.isNaN(toNum(x)) || toNum(x) < 0);
  const save = () => {
    if (!v.name.trim() || bad) return;
    const { q, h, r, ...p } = v;
    store.put('projects', { ...(p as Project), name: v.name.trim(), quote: toNum(q), estHours: toNum(h), rate: toNum(r) });
    closeDialog(); toast(id ? '專案已更新' : '已建立專案'); if (!id) go('project', v.id);
  };
  return (
    <Dialog title={id ? '編輯專案' : '新增專案'} onSubmit={save} dirty={dirty}>
      <div className="form">
        <Field label="專案名稱" htmlFor="pj-name" wide><Input id="pj-name" required autoFocus={!id} value={v.name} onChange={(name) => set({ name })} /></Field>
        <Field label="客戶" htmlFor="pj-client"><Input id="pj-client" value={v.client} onChange={(client) => set({ client })} /></Field>
        <Field label="聯絡方式" htmlFor="pj-contact"><Input id="pj-contact" value={v.contact} onChange={(contact) => set({ contact })} /></Field>
        <Field label="類型" htmlFor="pj-type"><Select id="pj-type" value={v.type} onChange={(type) => set({ type })} options={PROJECT_TYPES} /></Field>
        <Field label="狀態" htmlFor="pj-status"><Select id="pj-status" value={v.status} onChange={(s) => set({ status: s as Project['status'] })} options={PROJECT_STATUS.map((s) => ({ value: s.id, label: s.label }))} /></Field>
        <Field label="報價（新台幣）" htmlFor="pj-quote"><Input id="pj-quote" inputMode="numeric" value={v.q} onChange={(q) => set({ q })} /></Field>
        <Field label="報價含稅方式" htmlFor="pj-tax"><Select id="pj-tax" value={v.tax} onChange={(tax) => set({ tax })} options={TAX_OPTIONS} /></Field>
        <Field label="預估工時（小時）" htmlFor="pj-h"><Input id="pj-h" inputMode="decimal" value={v.h} onChange={(h) => set({ h })} /></Field>
        <Field label="自己的時薪成本" htmlFor="pj-r" hint="用來計算扣掉工時後的實際利潤"><Input id="pj-r" inputMode="numeric" value={v.r} onChange={(r) => set({ r })} /></Field>
        <Field label="開始日期" htmlFor="pj-s"><Input id="pj-s" type="date" value={v.startDate} onChange={(startDate) => set({ startDate })} /></Field>
        <Field label="交付日期" htmlFor="pj-d"><Input id="pj-d" type="date" value={v.dueDate} onChange={(dueDate) => set({ dueDate })} /></Field>
        <Field label="相關節目" htmlFor="pj-show"><Select id="pj-show" value={v.showId} onChange={(showId) => set({ showId })} options={showOptions(shows, '不連結節目')} /></Field>
        <Field label="備註" htmlFor="pj-note" wide><Area id="pj-note" placeholder="交付項目、修改次數、付款條件" value={v.note} onChange={(note) => set({ note })} /></Field>
      </div>
      {bad && <p className="bad" role="alert">報價、工時和時薪請填 0 以上的數字。</p>}
    </Dialog>
  );
}

function TimeForm({ id, projectId }: { id?: string; projectId: string }) {
  const [v, set, dirty] = useDraft(`tm${id ?? ''}`, () => { const t = (id && store.get('timelogs', id)) || make('timelogs', { projectId, date: today() }); return { ...t, h: t.minutes ? String(Math.round((t.minutes / 60) * 100) / 100) : '' }; });
  const n = toNum(v.h);
  const save = () => { if (!(n > 0) || !v.date) return; const { h: _h, ...t } = v; store.put('timelogs', { ...(t as TimeLog), minutes: Math.round(n * 60) }); closeDialog(); toast('工時已儲存'); };
  return (
    <Dialog title={id ? '編輯工時' : '新增工時'} onSubmit={save} dirty={dirty}>
      <div className="form">
        <Field label="時數（小時）" htmlFor="tm-h" hint={v.h && !(n > 0) ? '請填大於 0 的數字' : '1 小時 30 分請填 1.5'}><Input id="tm-h" required inputMode="decimal" autoFocus value={v.h} onChange={(h) => set({ h })} /></Field>
        <Field label="日期" htmlFor="tm-d"><Input id="tm-d" type="date" required value={v.date} onChange={(date) => set({ date })} /></Field>
        <Field label="工作內容" htmlFor="tm-t"><Select id="tm-t" value={v.task} onChange={(task) => set({ task })} options={TASKS} /></Field>
        <Field label="備註" htmlFor="tm-n"><Input id="tm-n" value={v.note} onChange={(note) => set({ note })} /></Field>
      </div>
    </Dialog>
  );
}

function MoneyForm({ id, projectId, dir }: { id?: string; projectId: string; dir: Money['dir'] }) {
  const cats = dir === 'in' ? IN_CATS : OUT_CATS;
  const [v, set, dirty] = useDraft(`mn${id ?? ''}${dir}`, () => { const m = (id && store.get('money', id)) || make('money', { projectId, dir, date: today(), category: cats[0] }); return { ...m, x: m.amount ? String(m.amount) : '' }; });
  const n = toNum(v.x);
  const save = () => { if (!(n > 0) || !v.date) return; const { x: _x, ...m } = v; store.put('money', { ...(m as Money), amount: n }); closeDialog(); toast(dir === 'in' ? '收入已儲存' : '成本已儲存'); };
  return (
    <Dialog title={`${id ? '編輯' : '新增'}${dir === 'in' ? '收入' : '成本'}`} onSubmit={save} dirty={dirty}>
      <div className="form">
        <Field label="金額（新台幣）" htmlFor="mn-x" hint={v.x && !(n > 0) ? '請填大於 0 的數字' : undefined}><Input id="mn-x" required inputMode="numeric" autoFocus value={v.x} onChange={(x) => set({ x })} /></Field>
        <Field label={dir === 'in' && !v.settled ? '預計入帳日' : '日期'} htmlFor="mn-d"><Input id="mn-d" type="date" required value={v.date} onChange={(date) => set({ date })} /></Field>
        <Field label="項目" htmlFor="mn-c"><Select id="mn-c" value={v.category} onChange={(category) => set({ category })} options={cats} /></Field>
        <Field label="備註" htmlFor="mn-n"><Input id="mn-n" value={v.note} onChange={(note) => set({ note })} /></Field>
        <div className="wide"><Check id="mn-s" checked={v.settled} onChange={(settled) => set({ settled })}>{dir === 'in' ? '已經入帳（未入帳的不算進利潤）' : '已經付款'}</Check></div>
      </div>
    </Dialog>
  );
}

function SpeakerForm({ epId, names }: { epId: string; names: string[] }) {
  const [v, set, dirty] = useDraft<Record<string, string>>('speaker', () => Object.fromEntries(names.map((n) => [n, n])));
  const save = async () => { const n = await store.editSegs(epId, (s) => { const to = v[s.s]?.trim(); return to !== undefined && to !== s.s && s.s in v ? { ...s, s: to } : s; }); closeDialog(); toast(n ? `已更新 ${n} 段的講者` : '沒有變更'); };
  return <Dialog title="講者名稱" onSubmit={() => void save()} dirty={dirty}><p className="muted">整份逐字稿會一起更新。清空名稱會移除該講者標示。</p><div className="form">{names.map((n, k) => <Field key={n} label={n} htmlFor={`sp-${k}`}><Input id={`sp-${k}`} value={v[n]} onChange={(x) => set({ [n]: x })} /></Field>)}</div></Dialog>;
}

function ReplaceForm({ epId }: { epId: string }) {
  const [v, set, dirty] = useDraft('replace', () => ({ find: '', to: '' }));
  const segs = store.segs(epId).segs;
  const n = v.find ? segs.reduce((x, s) => x + s.t.split(v.find).length - 1, 0) : 0;
  const save = async () => { if (!n) return; const k = await store.editSegs(epId, (s) => (s.t.includes(v.find) ? { ...s, t: s.t.replaceAll(v.find, v.to) } : s)); closeDialog(); toast(`已修正 ${n} 處，共 ${k} 段`); };
  return (
    <Dialog title="尋找並取代" onSubmit={() => void save()} submit={n ? `取代 ${n} 處` : '取代'} dirty={dirty}>
      <p className="muted">適合修正語音辨識反覆寫錯的人名或專有名詞。時間碼不會變動。</p>
      <div className="form">
        <Field label="尋找" htmlFor="rp-f" hint={v.find ? `找到 ${n} 處` : undefined}><Input id="rp-f" required autoFocus value={v.find} onChange={(find) => set({ find })} /></Field>
        <Field label="改成" htmlFor="rp-t"><Input id="rp-t" value={v.to} onChange={(to) => set({ to })} /></Field>
      </div>
    </Dialog>
  );
}

/** 依名稱開啟對話框，重新載入頁面時也能還原。 */
export function DialogHost() {
  const { dialog } = useUi();
  if (!dialog) return null;
  const p = dialog.props as never;
  switch (dialog.name) {
    case 'show': return <ShowForm {...(p as object)} />;
    case 'episode': return <EpisodeForm {...(p as object)} />;
    case 'transcript': return <ImportTranscript {...(p as object)} />;
    case 'mark': return <MarkForm {...(p as object)} />;
    case 'piece': return <PieceForm {...(p as object)} />;
    case 'use': return <UseForm {...(p as { kind: 'marks'; id: string })} />;
    case 'project': return <ProjectForm {...(p as object)} />;
    case 'time': return <TimeForm {...(p as { projectId: string })} />;
    case 'money': return <MoneyForm {...(p as { projectId: string; dir: 'in' })} />;
    case 'speaker': return <SpeakerForm {...(p as { epId: string; names: string[] })} />;
    case 'replace': return <ReplaceForm {...(p as { epId: string })} />;
    case 'manualCopy': return <ManualCopy {...(p as { text: string; what: string })} />;
    default: return null;
  }
}
export const coverStyle = (s: Pick<Show, 'color' | 'accent'>) => {
  const ink = contrast(s.color, s.accent) >= 4.5 ? s.accent : inkOn(s.color);
  return { '--c': s.color, '--ci': ink, '--ca': contrast(s.color, s.accent) >= 1.5 ? s.accent : inkOn(s.color) } as React.CSSProperties;
};
