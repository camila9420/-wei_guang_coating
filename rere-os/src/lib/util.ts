export function newId(): string {
  const rnd = crypto.getRandomValues(new Uint32Array(2));
  return Date.now().toString(36) + (rnd[0].toString(36) + rnd[1].toString(36)).slice(0, 8);
}

// ── 日期：一律使用本地日期字串 YYYY-MM-DD，不經過 UTC ──────────
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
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
export const monthOf = (s: string) => s.slice(0, 7);
export const quarterOf = (s: string) => `${s.slice(0, 4)}-Q${Math.ceil(+s.slice(5, 7) / 3)}`;
/** 週從星期一開始。 */
export function mondayOf(s: string): string { return addDays(s, -((parseYmd(s)!.getDay() + 6) % 7)); }
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export const quartersOf = (year: number) => [1, 2, 3, 4].map((q) => `${year}-Q${q}`);
export const monthsOf = (quarter: string) => { const [y, q] = quarter.split('-Q'); return [2, 1, 0].map((k) => `${y}-${pad(+q * 3 - k)}`); };
const WEEK = '日一二三四五六';
export const weekday = (s: string) => WEEK[parseYmd(s)?.getDay() ?? 0];
export const shortDate = (s: string) => { const d = parseYmd(s); return d ? `${d.getMonth() + 1}/${d.getDate()}` : ''; };
export function dateLabel(s: string, withYear = false): string {
  const d = parseYmd(s);
  if (!d) return '';
  const y = withYear || d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()} 年 ` : '';
  return `${y}${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEK[d.getDay()]}）`;
}
export function periodLabel(p: string): string {
  const q = /^(\d{4})-Q([1-4])$/.exec(p), m = /^(\d{4})-(\d\d)$/.exec(p);
  return q ? `${q[1]} 第 ${q[2]} 季` : m ? `${m[1]} 年 ${+m[2]} 月` : p ? `${p} 年` : '';
}
export function dueLabel(s: string, now = today()): string {
  const n = dayDiff(now, s);
  if (Number.isNaN(n)) return '';
  return n === 0 ? '今天' : n === 1 ? '明天' : n < 0 ? `過期 ${-n} 天` : `${n} 天後`;
}
export function stamp(t: number): string { const d = new Date(t); return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }

// ── 數字 ──
export const nt = (n: number) => `${n < 0 ? '−' : ''}NT$${Math.abs(Math.round(n)).toLocaleString('zh-TW')}`;
export const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString('zh-TW');
export const hrs = (min: number) => `${num(min / 60)} 小時`;
export const parseNum = (s: string): number => { const v = s.replace(/[,，\s]|NT\$|\$/gi, ''); return v === '' ? 0 : Number(v); };

// ── 文字 ──
export const byText = (q: string) => {
  const parts = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (...fields: (string | undefined)[]) => { const hay = fields.join('\n').toLowerCase(); return parts.every((p) => hay.includes(p)); };
};
export const isHttp = (u: string) => /^https?:\/\//i.test(u);
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    let s = String(v);
    // 避免試算表把使用者文字當成公式執行
    if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
