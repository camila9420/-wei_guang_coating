// 跨頁共用的動作：刪除（附復原）、匯出、階段推進。
import type { Episode, Kind, Mark, Piece, Seg, Show, Stage } from '../lib/model.ts';
import { KIND_LABEL, PIECE_STATUS, PIECE_TYPES, SOURCE_LABEL, STAGES, markLabel, pieceLabel, stageIndex, stageLabel } from '../lib/model.ts';
import { epName, marksOf, store } from '../lib/store.ts';
import { endMs, msToTime, timeToMs, toSrt, toTxt, toVtt } from '../lib/transcript.ts';
import { safeName, speakSeconds, toCsv, today } from '../lib/util.ts';
import { confirm, download, toast } from './kit.tsx';

export async function removeDoc(kind: Kind, id: string, name: string, after?: () => void) {
  const refs = await store.related(kind, id);
  const count = new Map<Kind, number>();
  for (const r of refs.slice(1)) if (r.kind !== 'tchunks') count.set(r.kind, (count.get(r.kind) ?? 0) + 1);
  const run = async () => {
    after?.();
    const undo = await store.remove(refs);
    toast(`已刪除「${name.slice(0, 18)}」`, { action: { label: '復原', run: undo } });
  };
  // 單筆、沒有附屬資料的直接刪除並提供復原，不多問一次
  if (!count.size && !['shows', 'episodes', 'projects', 'transcripts'].includes(kind)) { await run(); return; }
  confirm({
    title: `刪除「${name}」？`, yes: '刪除',
    body: count.size ? `底下的資料會一起刪除：${[...count].map(([k, n]) => `${KIND_LABEL[k]} ${n} 筆`).join('、')}。刪除後幾秒內可以按「復原」。` : '刪除後幾秒內可以按「復原」。',
    run: () => void run(),
  });
}

export function moveStage(ep: Episode, to: Stage) {
  if (ep.stage === to) return;
  const go = () => {
    store.patch('episodes', ep.id, { stage: to, stageLog: [...ep.stageLog, { stage: to, at: Date.now() }], ...(to === 'done' && !ep.publishDate ? { publishDate: today() } : {}) });
    toast(`「${ep.title}」移到${stageLabel(to)}`, { action: { label: '復原', run: () => store.patch('episodes', ep.id, { stage: ep.stage, stageLog: ep.stageLog, publishDate: ep.publishDate }) } });
  };
  const left = stageIndex(to) > stageIndex(ep.stage) ? STAGES.slice(stageIndex(ep.stage), stageIndex(to)).flatMap((s) => (ep.checks[s.id] ?? []).filter((c) => !c.done).map((c) => `${s.label}：${c.text}`)) : [];
  if (left.length) confirm({ title: `還有 ${left.length} 項沒勾選`, yes: `仍要移到${stageLabel(to)}`, body: left.slice(0, 8).join('；'), run: go });
  else go();
}

const fileBase = (epId: string) => safeName([store.get('shows', store.get('episodes', epId)?.showId ?? '')?.name, epName(epId)].filter(Boolean).join('_'));

export async function exportTranscript(epId: string, fmt: 'srt' | 'vtt' | 'txt') {
  const segs = await store.segsNow(epId);
  if (fmt !== 'txt' && !segs.some((s) => s.a)) { toast('這份逐字稿沒有時間碼，不能輸出字幕檔。', { tone: 'bad' }); return; }
  await download(`${fileBase(epId)}.${fmt}`, fmt === 'srt' ? toSrt(segs) : fmt === 'vtt' ? toVtt(segs) : toTxt(segs));
}
export async function exportClipSrt(m: Mark) {
  const segs = (await store.segsNow(m.epId)).filter((s) => s.i >= m.from && s.i <= m.to);
  if (!segs[0]?.a) { toast('這段沒有時間碼，不能輸出字幕。', { tone: 'bad' }); return; }
  await download(`${fileBase(m.epId)}_${safeName(m.title || markLabel(m.type))}.srt`, toSrt(segs, timeToMs(segs[0].a)));
}
/** 剪輯單：給剪輯師的進出點清單。 */
export async function exportCutList(epId: string) {
  const segs: Seg[] = await store.segsNow(epId);
  const rows = marksOf(store.all('marks'), epId).map((m) => {
    const k = segs.findIndex((s) => s.i === m.to), a = timeToMs(m.a);
    const end = m.b || (k >= 0 && segs[k].a ? `${msToTime(endMs(segs, k))}（推算）` : '');
    const e = timeToMs(m.b) || (k >= 0 ? endMs(segs, k) : NaN);
    return [markLabel(m.type), m.title, m.a, end, Number.isNaN(e - a) ? '' : Math.round((e - a) / 100) / 10, m.text, m.note, m.tags.join('、')];
  });
  if (!rows.length) { toast('這一集還沒有標記。', { tone: 'bad' }); return; }
  await download(`${fileBase(epId)}_剪輯單.csv`, toCsv([['類型', '標題', '開始', '結束', '長度（秒）', '原文', '備註', '標籤'], ...rows]));
}

export function piecesMarkdown(show: Show | undefined, ep: Episode, pieces: Piece[]): string {
  const out = [`# ${ep.title || epName(ep.id)}`, '', [show?.name, ep.no && `第 ${ep.no} 集`, ep.guest && `來賓：${ep.guest}`, ep.publishDate && `上線：${ep.publishDate}`].filter(Boolean).join('｜')];
  for (const t of PIECE_TYPES) {
    const list = pieces.filter((p) => p.type === t.id);
    if (!list.length) continue;
    out.push('', `## ${t.label}`);
    for (const p of list) {
      out.push('');
      if (p.platform || p.title) out.push(`### ${[p.platform, p.title].filter(Boolean).join('｜')}`);
      out.push(p.text);
      if (p.needsCheck) out.push('', `> 待查證：${p.checkNote || '尚未確認'}`);
      for (const e of p.evidence) out.push('', `> 依據 ${e.time || `第 ${e.seg} 段`}：「${e.quote}」`);
    }
  }
  return out.join('\n') + '\n';
}
export const exportPieces = (ep: Episode, pieces: Piece[]) => download(`${fileBase(ep.id)}_內容.md`, piecesMarkdown(store.get('shows', ep.showId), ep, pieces));

export type Asset = { kind: 'marks'; d: Mark } | { kind: 'pieces'; d: Piece };
export const assetLabel = (a: Asset) => (a.kind === 'marks' ? markLabel(a.d.type) : pieceLabel(a.d.type));
export function assetsCsv(list: Asset[]): string {
  return toCsv([['類別', '節目', '單集', '標題', '內容', '平台', '時間碼', '口播秒數', '標籤', '收藏', '狀態', '使用次數', '使用紀錄', '來源'], ...list.map((a) => [
    assetLabel(a), store.get('shows', a.d.showId)?.name ?? '', epName(a.d.epId), a.d.title, a.d.text, a.kind === 'pieces' ? a.d.platform : '',
    a.kind === 'marks' ? a.d.a : a.d.evidence[0]?.time ?? '', speakSeconds(a.d.text), a.d.tags.join('、'), a.d.fav ? '是' : '', a.kind === 'pieces' ? PIECE_STATUS[a.d.status] : '',
    a.d.uses.length, a.d.uses.map((u) => `${u.date} ${u.where}`).join('；'), SOURCE_LABEL[a.d.source],
  ])]);
}
