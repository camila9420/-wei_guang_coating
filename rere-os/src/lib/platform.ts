// 執行環境：在 claude.ai 內以 window.claude 取得能力；自行部署時一律使用瀏覽器標準功能。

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
export function initPlatform() {
  if (window.claude) void use<Downloads>('downloads').then((d) => { downloads = d; });
}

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
export type SaveOutcome = { ok: true; name: string } | { ok: false; reason: 'declined' | 'unavailable' | 'error'; message: string };
const MIME: Record<string, string> = { json: 'application/json', csv: 'text/csv', md: 'text/markdown', txt: 'text/plain' };
export async function saveFile(filename: string, text: string): Promise<SaveOutcome> {
  const ext = filename.split('.').pop()!.toLowerCase();
  if (hosted()) {
    if (!downloads) return { ok: false, reason: 'unavailable', message: '這個畫面不能下載檔案。' };
    try {
      await downloads.save({ filename, data: text });
      return { ok: true, name: filename };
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
