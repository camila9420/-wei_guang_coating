export function newId(): string {
  const rnd = crypto.getRandomValues(new Uint32Array(2));
  return Date.now().toString(36) + (rnd[0].toString(36) + rnd[1].toString(36)).slice(0, 8);
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
/** 「2026-01-05」要當作本地日期，不能讓瀏覽器以 UTC 解讀。 */
export function parseYmd(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
export function addDays(s: string, n: number): string {
  const d = parseYmd(s)!;
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export function dayDiff(from: string, to: string): number {
  const a = parseYmd(from), b = parseYmd(to);
  if (!a || !b) return NaN;
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
}
const WEEK = '日一二三四五六';
export function dateLabel(s: string, withYear = false): string {
  const d = parseYmd(s);
  if (!d) return '';
  const y = withYear || d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()} 年 ` : '';
  return `${y}${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEK[d.getDay()]}）`;
}
export function dueLabel(s: string): string {
  const n = dayDiff(today(), s);
  if (Number.isNaN(n)) return '';
  if (n === 0) return '今天';
  if (n === 1) return '明天';
  if (n < 0) return `逾期 ${-n} 天`;
  return `${n} 天後`;
}
export function stamp(t: number): string {
  const d = new Date(t);
  return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const nt = (n: number) => `${n < 0 ? '−' : ''}NT$${Math.abs(Math.round(n)).toLocaleString('zh-TW')}`;
export const hours = (min: number) => `${(Math.round(min / 6) / 10).toLocaleString('zh-TW')} 小時`;

/** 字數：中文每字算一，英數以連續字串算一。 */
export function countChars(s: string): number { return [...s.replace(/\s/g, '')].length; }
/** X 的計算方式：中日韓與全形字元算兩個。 */
export function weightedLen(s: string): number {
  let n = 0;
  for (const ch of s) n += ch.codePointAt(0)! > 0x10ff ? 2 : 1;
  return n;
}
/** 以廣播口播約每分鐘 260 字估算秒數；英文單字算 1.5 字。 */
export function speakSeconds(s: string): number {
  const cjk = (s.match(/[\u3400-\u9fff]/g) ?? []).length;
  const words = (s.match(/[A-Za-z]+|\d+/g) ?? []).length;
  return Math.round(((cjk + words * 1.5) / 260) * 600) / 10;
}

export function splitTags(s: string): string[] {
  return [...new Set(s.split(/[\s,，、#＃]+/).map((x) => x.trim()).filter(Boolean))];
}
export const byText = (q: string) => {
  const parts = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (...fields: (string | undefined)[]) => {
    if (!parts.length) return true;
    const hay = fields.join('\n').toLowerCase();
    return parts.every((p) => hay.includes(p));
  };
};
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]+/g, '_').trim().slice(0, 80) || '未命名';

/** 決定色塊上的文字該用深色或白色。 */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0;
  const v = parseInt(m[1], 16);
  const f = (c: number) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(v >> 16) + 0.7152 * f((v >> 8) & 255) + 0.0722 * f(v & 255);
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const inkOn = (bg: string) => (contrast(bg, '#FFFFFF') >= contrast(bg, '#10121F') ? '#FFFFFF' : '#10121F');
export const isHttp = (u: string) => /^https?:\/\//i.test(u);

export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    let s = String(v);
    // 避免 Excel 把使用者文字當成公式執行
    if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
