import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { copyText, saveFile } from '../lib/platform.ts';
import { parseNum } from '../lib/util.ts';

// ── 全域介面狀態：對話框、草稿、提示 ───────────────────────
export interface DialogState { name: string; props: Record<string, unknown> }
interface Toast { id: number; text: string; tone: 'ok' | 'bad'; action?: { label: string; run: () => void } }
interface UiState { dialog: DialogState | null; toasts: Toast[]; confirm: ConfirmOptions | null }
interface ConfirmOptions { title: string; body: ReactNode; yes: string; typed?: string; run: () => void }
let ui: UiState = { dialog: null, toasts: [], confirm: null };
const subs = new Set<() => void>();
const set = (p: Partial<UiState>) => { ui = { ...ui, ...p }; subs.forEach((f) => f()); };
export const useUi = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => ui);

let drafts: Record<string, unknown> = {};
/** 頁面被新版本重新載入時，把開著的表單與打到一半的內容帶過去。 */
export const hotState = () => ({ dialog: ui.dialog, drafts });
export function restoreHot(d: Record<string, unknown> | undefined) {
  if (d?.drafts && typeof d.drafts === 'object') drafts = d.drafts as Record<string, unknown>;
  if (d?.dialog && typeof d.dialog === 'object') ui = { ...ui, dialog: d.dialog as DialogState };
}

export const openDialog = (name: string, props: Record<string, unknown> = {}) => set({ dialog: { name, props } });
export const closeDialog = () => { drafts = {}; set({ dialog: null }); };
export const confirm = (o: ConfirmOptions) => set({ confirm: o });

let toastId = 0;
export function toast(text: string, o: { tone?: 'ok' | 'bad'; action?: Toast['action'] } = {}) {
  const id = ++toastId;
  set({ toasts: [...ui.toasts.slice(-2), { id, text, tone: o.tone ?? 'ok', action: o.action }] });
  setTimeout(() => dropToast(id), o.action ? 9000 : 4000);
}
const dropToast = (id: number) => set({ toasts: ui.toasts.filter((t) => t.id !== id) });

export async function copy(text: string, what = '內容') {
  if (!text.trim()) { toast(`${what}是空的，沒有東西可以複製。`, { tone: 'bad' }); return; }
  if (await copyText(text)) toast(`已複製${what}`); else openDialog('manualCopy', { text, what });
}
/** 下載；這個畫面不能存檔時，改成顯示內容讓使用者自行複製。 */
export async function download(name: string, text: string): Promise<boolean> {
  const r = await saveFile(name, text);
  if (r.ok) { toast(`已輸出 ${r.name}`); return true; }
  if (r.reason === 'unavailable') openDialog('manualCopy', { text, what: name });
  else toast(r.message, { tone: 'bad' });
  return false;
}

export function useDraft<T extends object>(key: string, init: () => T) {
  const [v, setV] = useState<T>(() => (drafts[key] as T | undefined) ?? init());
  const [dirty, setDirty] = useState(() => key in drafts);
  const patch = (p: Partial<T>) => setV((old) => { const n = { ...old, ...p }; drafts[key] = n; setDirty(true); return n; });
  return [v, patch, dirty] as const;
}

// ── 基本元件 ─────────────────────────────────────────
export function Btn({ kind = 'line', onClick, children, disabled, title, type = 'button', id, pressed, className = '' }: {
  kind?: 'solid' | 'line' | 'text' | 'danger'; onClick?: () => void; children: ReactNode; disabled?: boolean; title?: string; type?: 'button' | 'submit'; id?: string; pressed?: boolean; className?: string;
}) {
  return <button id={id} type={type} className={`btn ${kind} ${className}`} onClick={onClick} disabled={disabled} title={title} aria-pressed={pressed}>{children}</button>;
}

export function Field({ label, hint, children, wide, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean; htmlFor?: string }) {
  return <div className={`field${wide ? ' wide' : ''}`}><label htmlFor={htmlFor}>{label}</label>{children}{hint && <small>{hint}</small>}</div>;
}

interface TextProps { value: string; onChange: (v: string) => void; placeholder?: string; id?: string; label?: string; className?: string; readOnly?: boolean }
/** 編輯中以輸入框自己的內容為準，注音選字時不會被外部更新打斷。 */
function useLocal(value: string, onChange: (v: string) => void) {
  const [v, setV] = useState(value);
  const focus = useRef(false);
  useEffect(() => { if (!focus.current) setV(value); }, [value]);
  return {
    v,
    change: (x: string) => { setV(x); onChange(x); },
    onFocus: () => { focus.current = true; },
    onBlur: () => { focus.current = false; setV(value); },
  };
}
export function Input({ value, onChange, type = 'text', inputMode, required, max, min, step, list, autoFocus, ...p }: TextProps & { type?: string; inputMode?: 'numeric' | 'decimal' | 'url'; required?: boolean; max?: string; min?: string; step?: string; list?: string; autoFocus?: boolean }) {
  const l = useLocal(value, onChange);
  return <input id={p.id} aria-label={p.label} className={p.className} type={type} inputMode={inputMode} required={required} min={min} max={max} step={step} list={list} data-focus={autoFocus || undefined} placeholder={p.placeholder} readOnly={p.readOnly} value={l.v} onChange={(e) => l.change(e.target.value)} onFocus={l.onFocus} onBlur={l.onBlur} />;
}
/** 數字欄位：可含逗號；格式不對時標示錯誤，且不會覆蓋原本的數字。 */
export function Num({ value, onChange, id, label, placeholder, unit, min = 0 }: { value: number; onChange: (n: number) => void; id?: string; label?: string; placeholder?: string; unit?: string; min?: number }) {
  const show = (n: number) => (n ? n.toLocaleString('en-US') : '');
  const [v, setV] = useState(() => show(value)), focus = useRef(false);
  useEffect(() => { if (!focus.current) setV(show(value)); }, [value]);
  const n = parseNum(v), bad = Number.isNaN(n) || n < min;
  return <span className="num"><input id={id} aria-label={label} aria-invalid={bad} inputMode="decimal" placeholder={placeholder} value={v} onChange={(e) => { setV(e.target.value); const x = parseNum(e.target.value); if (!Number.isNaN(x) && x >= min) onChange(x); }} onFocus={(e) => { focus.current = true; e.currentTarget.select(); }} onBlur={() => { focus.current = false; setV(show(value)); }} />{unit && <i>{unit}</i>}{bad && <small role="alert">請輸入數字</small>}</span>;
}
export function Area({ value, onChange, rows = 2, ...p }: TextProps & { rows?: number }) {
  const l = useLocal(value, onChange);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const t = ref.current; if (t) { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; } };
  useLayoutEffect(fit, [l.v]);
  useEffect(() => { const t = ref.current; if (!t) return; let w = 0; const ro = new ResizeObserver(() => { if (t.clientWidth !== w) { w = t.clientWidth; fit(); } }); ro.observe(t); return () => ro.disconnect(); }, []);
  return <textarea ref={ref} id={p.id} aria-label={p.label} className={p.className} rows={rows} placeholder={p.placeholder} readOnly={p.readOnly} value={l.v} onChange={(e) => l.change(e.target.value)} onFocus={l.onFocus} onBlur={l.onBlur} />;
}
export function Select({ value, onChange, options, id, label, className }: { value: string; onChange: (v: string) => void; options: (string | { value: string; label: string })[]; id?: string; label?: string; className?: string }) {
  const list = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  if (value && !list.some((o) => o.value === value)) list.unshift({ value, label: value });
  return <select id={id} aria-label={label} className={className} value={value} onChange={(e) => onChange(e.target.value)}>{list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}
export function Check({ checked, onChange, children, id }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; id?: string }) {
  return <label className="check"><input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{children}</span></label>;
}
export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; n?: number }[]; label: string }) {
  return <div className="tabs scroll" role="group" aria-label={label}>{items.map((i) => <button type="button" key={i.id} aria-pressed={value === i.id} onClick={() => onChange(i.id)}>{i.label}{i.n !== undefined && <span className="n">{i.n}</span>}</button>)}</div>;
}
export function Search({ value, onChange, placeholder, id }: { value: string; onChange: (v: string) => void; placeholder: string; id: string }) {
  return <div className="search"><input id={id} type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />{value && <button type="button" className="btn text" onClick={() => onChange('')}>清除</button>}</div>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children}</div>;
}
/** 把搜尋字詞標出來。 */
export function Hl({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const low = text.toLowerCase(), k = q.toLowerCase();
  const out: ReactNode[] = [];
  let p = 0;
  for (let i = low.indexOf(k); i >= 0; i = low.indexOf(k, p)) { out.push(text.slice(p, i), <em className="hit" key={i}>{text.slice(i, i + k.length)}</em>); p = i + k.length; }
  out.push(text.slice(p));
  return <>{out}</>;
}

// ── 對話框 ───────────────────────────────────────────
export function Dialog({ title, children, onSubmit, submit = '儲存', dirty = false, wide, foot, onClose = closeDialog }: {
  title: string; children: ReactNode; onSubmit?: () => void; submit?: string; dirty?: boolean; wide?: boolean; foot?: ReactNode; onClose?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ask, setAsk] = useState(false);
  const hid = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); (d.querySelector<HTMLElement>('[data-focus]') ?? d.querySelector<HTMLElement>('h2'))?.focus(); return () => { if (d.open) d.close(); }; }, []);
  const leave = () => { if (dirty && !ask) setAsk(true); else onClose(); };
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={hid} onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); leave(); } }}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
        <header><h2 id={hid} tabIndex={-1}>{title}</h2><Btn kind="text" onClick={leave}>關閉</Btn></header>
        <div className="body">{children}</div>
        {ask ? <footer className="ask" role="alert"><p>這份內容還沒儲存，要放棄嗎？</p><Btn onClick={() => setAsk(false)}>繼續編輯</Btn><Btn kind="danger" onClick={onClose}>放棄修改</Btn></footer>
          : (onSubmit || foot) && <footer>{foot}<span className="grow" />{onSubmit && <Btn kind="solid" type="submit">{submit}</Btn>}</footer>}
      </form>
    </dialog>
  );
}
export function ConfirmHost() {
  const { confirm: c } = useUi();
  const [typed, setTyped] = useState('');
  useEffect(() => setTyped(''), [c]);
  if (!c) return null;
  const close = () => set({ confirm: null });
  return (
    <Dialog key={c.title} title={c.title} onClose={close} foot={<><span className="grow" /><Btn onClick={close}>取消</Btn><Btn kind="danger" id="confirm-yes" disabled={!!c.typed && typed.trim() !== c.typed} onClick={() => { close(); c.run(); }}>{c.yes}</Btn></>}>
      <div className="prose">{c.body}</div>
      {c.typed && <Field label={`請輸入「${c.typed}」確認`} htmlFor="confirm-typed"><input id="confirm-typed" data-focus value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>}
    </Dialog>
  );
}
export function Toasts() {
  const { toasts } = useUi();
  const ref = useRef<HTMLDivElement>(null);
  // 對話框開著時，提示也要浮在最上層
  useEffect(() => { const el = ref.current; if (!el?.showPopover) return; if (el.matches(':popover-open')) el.hidePopover(); if (toasts.length) el.showPopover(); }, [toasts]);
  return <div className="toasts" ref={ref} popover="manual" role="status">{toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}><span>{t.text}</span>{t.action && <button type="button" onClick={() => { t.action!.run(); dropToast(t.id); }}>{t.action.label}</button>}</div>)}</div>;
}
export function ManualCopy({ text, what }: { text: string; what: string }) {
  return <Dialog title={`手動複製：${what}`} wide><p>這個畫面不允許自動複製或下載。請點進下方文字框，全選後複製。</p><textarea readOnly rows={14} value={text} aria-label={what} onFocus={(e) => e.currentTarget.select()} /></Dialog>;
}

// ── 路由：網址只用 #名稱 或 #名稱-編號 ─────────────────────
const PAGES = ['home', 'strategy', 'area', 'brands', 'brand', 'projects', 'project', 'week', 'inbox', 'ledger', 'data'] as const;
export type Page = (typeof PAGES)[number];
const readRoute = () => {
  const [page, ...rest] = decodeURIComponent(location.hash.slice(1)).split('-');
  return { page: PAGES.includes(page as Page) ? (page as Page) : 'home', id: rest.join('-') };
};
let route = readRoute();
addEventListener('hashchange', () => { route = readRoute(); subs.forEach((f) => f()); scrollTo(0, 0); });
export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => route);
export const href = (p: Page, id?: string) => `#${p}${id ? `-${id}` : ''}`;
export const go = (p: Page, id?: string) => { location.hash = href(p, id); };

/** 記在這台裝置上的小偏好，例如上次開的單集；讀不到就用預設值。 */
export function usePref<T extends string>(key: string, init: T) {
  const [v, setV] = useState<T>(() => { try { return (localStorage.getItem(`rere.${key}`) as T | null) ?? init; } catch { return init; } });
  return [v, (x: T) => { setV(x); try { localStorage.setItem(`rere.${key}`, x); } catch { /* 沒有權限就只在這次有效 */ } }] as const;
}
