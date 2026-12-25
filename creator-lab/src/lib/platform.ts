// 執行環境：在 claude.ai 內以 window.claude 取得能力；自行部署時一律使用瀏覽器標準功能。

export interface SampleError { code: string; message: string; text?: string; reason?: string }
export type SampleFn = ((input: string, opts?: {
  onText?: (u: { text: string; delta: string }) => void; signal?: AbortSignal; modelTier?: 'quick' | 'default' | 'complex'; cache?: boolean;
}) => Promise<{ text: string; truncated: boolean }>);
interface Downloads { save(o: { filename: string; data: string | Blob }): Promise<{ status: string }> }
interface ClaudeHost {
  use(name: string): Promise<unknown>;
  hot?: { data?: Record<string, unknown>; ready?: (cb: (d: Record<string, unknown>) => void) => void; snapshot?: (f: () => unknown) => void };
}
declare global { interface Window { claude?: ClaudeHost } }

export const hosted = () => typeof window !== 'undefined' && !!window.claude;
export async function use<T>(name: string): Promise<T | null> {
  if (!window.claude) return null;
  try { return (await window.claude.use(name)) as T | null; } catch { return null; }
}

let downloads: Downloads | null = null;
let sample: SampleFn | null = null;
export type AiState = 'checking' | 'ready' | 'none';
let ai: AiState = 'checking';
const subs = new Set<() => void>();
export const aiState = () => ai;
export const onAi = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const setAi = (s: AiState) => { ai = s; subs.forEach((f) => f()); };

export function initPlatform() {
  if (!window.claude) { setAi('none'); return; }
  void use<Downloads>('downloads').then((d) => { downloads = d; });
  void use<SampleFn>('sample').then((s) => { sample = s; setAi(s ? 'ready' : 'none'); });
}

const GONE = new Set(['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed']);
const AI_COPY: Record<string, string> = {
  not_granted: '你沒有允許這個頁面使用 Claude，所以沒有送出任何內容。可以改用「複製指令」方式，或重新整理頁面後再允許。',
  sampling_disabled: '這個帳號或組織目前不能從頁面呼叫 Claude。請改用「複製指令」方式。',
  rate_limited: '目前呼叫太頻繁，或你的 Claude 用量已達上限。請稍後再按一次。',
  session_expired: '登入已過期，請重新登入 claude.ai 後再試。',
  prompt_too_large: '這段逐字稿太長，請縮小範圍再分析。',
  refused: 'Claude 婉拒了這份內容。可以調整補充要求或範圍後再試。',
  empty_completion: 'Claude 沒有回覆內容。請減少要分析的項目再試。',
  upstream_error: '連線中斷，分析沒有完成。請再按一次。',
};
export async function askClaude(prompt: string, o: { onText: (t: string) => void; signal: AbortSignal; deep: boolean }): Promise<{ text: string; truncated: boolean }> {
  if (!sample) throw { code: 'capability_disabled', message: '' } satisfies SampleError;
  try {
    return await sample(prompt, { onText: (u) => o.onText(u.text), signal: o.signal, modelTier: o.deep ? 'complex' : 'default', cache: false });
  } catch (e) {
    if (GONE.has((e as SampleError).code)) setAi('none');
    throw e;
  }
}
export const aiError = (e: unknown) => AI_COPY[(e as SampleError)?.code] ?? '分析沒有完成，請再試一次。';

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 改用舊方法 */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  (document.querySelector('dialog[open]') ?? document.body).append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

// ── 存檔 ─────────────────────────────────────────────
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b: Uint8Array) { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** 不壓縮的最小 ZIP。claude.ai 不允許直接下載 .srt／.vtt，所以包成 ZIP。 */
export function zip(files: { name: string; text: string }[]): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [], dir: Uint8Array[] = [];
  let pos = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const head = (sig: number, central: boolean) => {
      const h = new DataView(new ArrayBuffer(central ? 46 : 30));
      let o = 0;
      const u16 = (v: number) => { h.setUint16(o, v, true); o += 2; }, u32 = (v: number) => { h.setUint32(o, v, true); o += 4; };
      u32(sig); if (central) u16(20);
      u16(20); u16(0x0800); u16(0); u16(0); u16(0x5821); // 0x0800：檔名為 UTF-8；日期固定
      u32(crc); u32(data.length); u32(data.length); u16(name.length); u16(0);
      if (central) { u16(0); u16(0); u16(0); u32(0); u32(pos); }
      return new Uint8Array(h.buffer);
    };
    dir.push(head(0x02014b50, true), name);
    parts.push(head(0x04034b50, false), name, data);
    pos += 30 + name.length + data.length;
  }
  const size = dir.reduce((n, d) => n + d.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, pos, true);
  return new Blob([...parts, ...dir, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' });
}

export type SaveOutcome = { ok: true; name: string } | { ok: false; reason: 'declined' | 'unavailable' | 'error'; message: string };
const MIME: Record<string, string> = { json: 'application/json', csv: 'text/csv', md: 'text/markdown', txt: 'text/plain', srt: 'application/x-subrip', vtt: 'text/vtt', zip: 'application/zip' };
export async function saveFile(filename: string, text: string): Promise<SaveOutcome> {
  const ext = filename.split('.').pop()!.toLowerCase();
  if (hosted()) {
    if (!downloads) return { ok: false, reason: 'unavailable', message: '這個畫面不能下載檔案。' };
    const wrap = ext === 'srt' || ext === 'vtt';
    const name = wrap ? `${filename}.zip` : filename;
    try {
      await downloads.save({ filename: name, data: wrap ? zip([{ name: filename, text }]) : text });
      return { ok: true, name };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'declined') return { ok: false, reason: 'declined', message: '已取消下載。' };
      if (code === 'rate_limited') return { ok: false, reason: 'error', message: '下載請求太頻繁，請稍後再試。' };
      return { ok: false, reason: 'unavailable', message: '這個畫面不能下載檔案。' };
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: `${MIME[ext] ?? 'text/plain'};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { ok: true, name: filename };
}
