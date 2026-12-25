import type { Seg, Transcript } from './model.ts';

export interface Parsed {
  format: Transcript['format']; segs: Seg[]; hasTime: boolean; warnings: string[]; encoding?: string;
}

/** 接受 1:02:03,456、01:02:03.456、02:03.4、[00:12]；讀不出來回傳 NaN。 */
export function timeToMs(raw: string): number {
  const m = /^(?:(\d+):)?(\d{1,3}):(\d{1,2})(?:[.,:;](\d{1,3}))?$/.exec(raw.trim());
  if (!m) return NaN;
  const frac = m[4] ? +m[4].padEnd(3, '0') : 0;
  return ((+(m[1] ?? 0) * 60 + +m[2]) * 60 + +m[3]) * 1000 + frac;
}
export function msToTime(ms: number, sep: ',' | '.' = '.'): string {
  const n = Math.max(0, Math.round(ms));
  const p = (v: number, w = 2) => String(v).padStart(w, '0');
  return `${p(Math.floor(n / 3600000))}:${p(Math.floor(n / 60000) % 60)}:${p(Math.floor(n / 1000) % 60)}${sep}${p(n % 1000, 3)}`;
}
/** 畫面顯示用：去掉毫秒，不滿一小時就只顯示分秒。原始字串仍完整保存。 */
export function shortTime(raw: string): string {
  const ms = timeToMs(raw);
  if (Number.isNaN(ms)) return raw;
  const s = Math.floor(ms / 1000);
  const p = (v: number) => String(v).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`;
}

/** 台灣常見的字幕檔可能是 UTF-8、UTF-16 或 Big5，依序嘗試。 */
export function decodeText(buf: ArrayBuffer): { text: string; encoding: string } {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(b), encoding: 'UTF-16' };
  if (b[0] === 0xfe && b[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(b), encoding: 'UTF-16' };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('big5').decode(b), encoding: 'Big5' };
  }
}

const ARROW = /^\s*((?:\d+:)?\d{1,3}:\d{1,2}(?:[.,]\d{1,3})?)\s*-->\s*((?:\d+:)?\d{1,3}:\d{1,2}(?:[.,]\d{1,3})?)(?:\s+.*)?$/;
// 冒號前 1–16 字、不含標點的短詞視為講者
const SPEAKER = /^([^\s:：，。！？、,.!?「」()（）[\]\d][^:：，。！？、,.!?「」\n]{0,15}?)\s*[:：]\s*(\S[\s\S]*)$/;

const ENT: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&lrm;': '', '&rlm;': '' };
function cueText(lines: string[]): { s: string; t: string } {
  let raw = lines.join('\n');
  const voice = /<v(?:\.[^\s>]*)?\s+([^>]+)>/.exec(raw);
  raw = raw.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '').replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (e) => ENT[e]).trim();
  if (voice) return { s: voice[1].trim(), t: raw };
  return splitSpeaker(raw);
}
function splitSpeaker(raw: string): { s: string; t: string } {
  const m = SPEAKER.exec(raw);
  return m && !/^https?$/i.test(m[1]) ? { s: m[1].trim(), t: m[2].trim() } : { s: '', t: raw };
}

function parseCues(text: string, format: 'srt' | 'vtt'): Parsed {
  const lines = text.split('\n');
  const segs: Seg[] = [];
  const warnings: string[] = [];
  let lost = 0, backwards = 0, prev = -1;
  let k = 0;
  if (format === 'vtt') { while (k < lines.length && lines[k].trim() !== '') k++; }
  while (k < lines.length) {
    const line = lines[k].trim();
    if (!line) { k++; continue; }
    if (format === 'vtt' && /^(NOTE|STYLE|REGION)\b/.test(line)) { while (k < lines.length && lines[k].trim()) k++; continue; }
    let m = ARROW.exec(line);
    if (!m && k + 1 < lines.length) { const next = ARROW.exec(lines[k + 1]); if (next) { m = next; k++; } }
    if (!m) { lost++; k++; continue; }
    k++;
    const body: string[] = [];
    while (k < lines.length && lines[k].trim() !== '') {
      // 有些檔案段落間沒有空行：遇到「編號＋時間碼」就視為下一段
      if (ARROW.test(lines[k]) || (/^\s*\d+\s*$/.test(lines[k]) && ARROW.test(lines[k + 1] ?? ''))) break;
      body.push(lines[k]); k++;
    }
    const { s, t } = cueText(body);
    if (!t) continue;
    const start = timeToMs(m[1]);
    if (start < prev) backwards++;
    prev = start;
    segs.push({ i: segs.length + 1, a: m[1], b: m[2], s, t });
  }
  if (lost) warnings.push(`有 ${lost} 行不屬於任何時間碼段落，沒有匯入。`);
  if (backwards) warnings.push(`有 ${backwards} 處時間碼往回跳，已照檔案原樣保留，請留意。`);
  return { format, segs, hasTime: segs.length > 0, warnings };
}

const T = String.raw`(?:\d{1,2}:)?\d{1,3}:\d{2}(?:[.,]\d{1,3})?`;
// [00:01:02] 小安：文字 ／ 00:01:02 文字 ／ (01:02 - 01:09) 文字
const LEAD = new RegExp(String.raw`^\s*[\[(（【]?\s*(${T})\s*(?:(?:-->|[-–—~～至])\s*(${T}))?\s*[\])）】]?\s*[:：]?\s*(.*)$`);
// 小安 00:01:02（下一行才是內文，常見於線上逐字稿服務）
const NAMED = new RegExp(String.raw`^\s*(\S[^:：，。！？]{0,20}?)\s+[\[(（]?(${T})[\])）]?\s*$`);

function parseTxt(text: string): Parsed {
  const lines = text.split('\n').map((l) => l.trim());
  const used = lines.filter(Boolean);
  const timed = used.filter((l) => LEAD.test(l) || NAMED.test(l)).length;
  const segs: Seg[] = [];
  const warnings: string[] = [];
  const push = (a: string, b: string, s: string, t: string) => { if (t) segs.push({ i: segs.length + 1, a, b, s, t }); };

  if (timed && timed / used.length > 0.15) {
    let cur: { a: string; b: string; s: string; t: string[] } | null = null;
    const flush = () => { if (cur) push(cur.a, cur.b, cur.s, cur.t.join('\n').trim()); cur = null; };
    for (const l of used) {
      const n = NAMED.exec(l), m = n ? null : LEAD.exec(l);
      if (n) { flush(); cur = { a: n[2], b: '', s: n[1].trim(), t: [] }; }
      else if (m) { flush(); const sp = splitSpeaker(m[3]); cur = { a: m[1], b: m[2] ?? '', s: sp.s, t: sp.t ? [sp.t] : [] }; }
      else if (cur) (cur as { t: string[] }).t.push(l);
      else { const sp = splitSpeaker(l); push('', '', sp.s, sp.t); }
    }
    flush();
    if (segs.some((x) => !x.b)) warnings.push('這份 TXT 只有開始時間，沒有結束時間。匯出字幕時，結束時間會以下一段的開始推算並註明。');
    return { format: 'txt', segs, hasTime: segs.some((x) => x.a), warnings };
  }

  const names = new Map<string, number>();
  for (const l of used) { const sp = splitSpeaker(l); if (sp.s) names.set(sp.s, (names.get(sp.s) ?? 0) + 1); }
  for (const l of used) {
    const sp = splitSpeaker(l);
    // 只出現一次的「某某：」很可能是句子的一部分，不當成講者
    if (sp.s && (names.get(sp.s) ?? 0) > 1) push('', '', sp.s, sp.t); else push('', '', '', l);
  }
  warnings.push('這份 TXT 沒有時間碼，所以剪輯單與字幕檔無法標出時間。需要時間碼請匯入 SRT 或 VTT。');
  return { format: 'txt', segs, hasTime: false, warnings };
}

export function parseTranscript(name: string, input: string): Parsed {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  const isVtt = /^WEBVTT/.test(text);
  if (isVtt || ext === 'vtt') return parseCues(isVtt ? text : `WEBVTT\n\n${text}`, 'vtt');
  if (ext === 'srt' || text.split('\n').filter((l) => ARROW.test(l)).length >= 2) {
    const r = parseCues(text, 'srt');
    if (r.segs.length || ext !== 'srt') return r;
  }
  return parseTxt(text);
}

export function endMs(segs: Seg[], k: number): number {
  const b = timeToMs(segs[k].b);
  if (!Number.isNaN(b)) return b;
  const next = segs[k + 1] ? timeToMs(segs[k + 1].a) : NaN;
  if (!Number.isNaN(next)) return next;
  // 最後一段沒有結束時間：以字數估算，至少一秒
  return timeToMs(segs[k].a) + Math.max(1000, [...segs[k].t].length * 230);
}
export function durationOf(segs: Seg[]): number {
  let max = 0;
  segs.forEach((s, k) => { if (s.a) { const e = endMs(segs, k); if (e > max) max = e; } });
  return max;
}

/** 沒改過就輸出原始時間碼字串（只換小數分隔符號），不重新計算。 */
function cueTime(raw: string, ms: number, sep: ',' | '.'): string {
  if (/^\d{2,}:\d{2}:\d{2}[.,]\d{3}$/.test(raw)) return raw.replace(/[.,](?=\d{3}$)/, sep);
  return msToTime(ms, sep);
}
export function toSrt(segs: Seg[], offsetMs = 0): string {
  return segs.map((s, k) => ({ s, k })).filter((x) => x.s.a).map(({ s, k }, n) => {
    const a = timeToMs(s.a) - offsetMs, b = endMs(segs, k) - offsetMs;
    const A = offsetMs ? msToTime(a, ',') : cueTime(s.a, a, ','), B = offsetMs || !s.b ? msToTime(b, ',') : cueTime(s.b, b, ',');
    return `${n + 1}\n${A} --> ${B}\n${s.s ? `${s.s}：` : ''}${s.t}\n`;
  }).join('\n');
}
export function toVtt(segs: Seg[]): string {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return 'WEBVTT\n\n' + segs.map((s, k) => ({ s, k })).filter((x) => x.s.a).map(({ s, k }) =>
    `${cueTime(s.a, timeToMs(s.a), '.')} --> ${s.b ? cueTime(s.b, timeToMs(s.b), '.') : msToTime(endMs(segs, k))}\n${s.s ? `<v ${s.s.replace(/[<>]/g, '')}>` : ''}${esc(s.t)}\n`).join('\n');
}
export function toTxt(segs: Seg[]): string {
  return segs.map((s) => `${s.a ? `[${s.a}] ` : ''}${s.s ? `${s.s}：` : ''}${s.t}`).join('\n') + '\n';
}

// ── 比對 ─────────────────────────────────────────────
const SKIP = /[\s\p{P}\p{S}]/u;
export interface Index { norm: string; at: { seg: number; off: number; len: number }[]; segs: Seg[] }
/** 建立「去標點、統一全半形」的索引，並記住每個字在原文的位置，才能取回原話。 */
export function buildIndex(segs: Seg[]): Index {
  const at: Index['at'] = [];
  let norm = '';
  segs.forEach((s, k) => {
    let off = 0;
    for (const ch of s.t) {
      if (!SKIP.test(ch)) for (const c of ch.normalize('NFKC').toLowerCase()) {
        if (SKIP.test(c)) continue;
        // 以 UTF-16 長度對齊 indexOf 的結果
        for (let u = 0; u < c.length; u++) at.push({ seg: k, off, len: ch.length });
        norm += c;
      }
      off += ch.length;
    }
  });
  return { norm, at, segs };
}
export function normalize(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFKC').toLowerCase()) if (!SKIP.test(ch)) out += ch;
  return out;
}
export interface Hit { from: number; to: number; text: string }
/** 在逐字稿找一段話；near 為優先尋找的段落編號。回傳原文，不是輸入的字串。 */
export function locate(ix: Index, quote: string, near?: number): Hit | null {
  const q = normalize(quote);
  if (q.length < 2) return null;
  let best = -1, dist = Infinity;
  for (let p = ix.norm.indexOf(q); p >= 0; p = ix.norm.indexOf(q, p + 1)) {
    const d = near ? Math.abs(ix.segs[ix.at[p].seg].i - near) : 0;
    if (d < dist) { best = p; dist = d; }
    if (!d) break;
  }
  if (best < 0) return null;
  const s = ix.at[best], e = ix.at[best + q.length - 1];
  const S = ix.segs[s.seg], E = ix.segs[e.seg];
  // 引文以標點收尾時，把原文緊接著的句尾標點一起取回
  let stop = e.off + e.len;
  if (/[。！？!?…」』）)]\s*$/.test(quote)) stop += /^[。！？!?…」』）)]*/.exec(E.t.slice(stop))![0].length;
  const text = s.seg === e.seg ? S.t.slice(s.off, stop) : [S.t.slice(s.off), ...ix.segs.slice(s.seg + 1, e.seg).map((x) => x.t), E.t.slice(0, stop)].join('');
  return { from: S.i, to: E.i, text };
}
/** 段落間接合：中文直接相連，英文補空白。 */
export function joinSegs(segs: Seg[]): string {
  return segs.map((s) => s.t.replace(/\n/g, ' ')).reduce((a, t) => a + (a && /[A-Za-z0-9,.!?]$/.test(a) && /^[A-Za-z0-9]/.test(t) ? ' ' : '') + t, '');
}

export const CHUNK_BYTES = 120_000;
/** 雲端每份文件上限 256 KB，長節目要切塊。 */
export function chunkSegs(segs: Seg[], limit = CHUNK_BYTES): Seg[][] {
  const enc = new TextEncoder();
  const out: Seg[][] = [];
  let cur: Seg[] = [], size = 0;
  for (const s of segs) {
    const n = enc.encode(JSON.stringify(s)).length + 1;
    if (cur.length && size + n > limit) { out.push(cur); cur = []; size = 0; }
    cur.push(s); size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}
