import { useEffect, useState } from 'react';
import { Compass, FolderKanban, Gauge, Menu, Plus, Search, Sun } from 'lucide-react';
import { store, useAll, useMeta, useStatus, type Status } from './lib/store.ts';
import { demoCount, removeDemo } from './lib/demo.ts';
import { stopTimer } from './ui/actions.ts';
import { Btn, ConfirmHost, href, openDialog, toast, Toasts, useRoute, useUi, type Page } from './ui/kit.tsx';
import { DialogHost } from './ui/forms.tsx';
import { HomePage } from './pages/home.tsx';
import { AreaPage, StrategyPage } from './pages/strategy.tsx';
import { BrandPage, BrandsPage } from './pages/brands.tsx';
import { ProjectPage, ProjectsPage } from './pages/projects.tsx';
import { WeekPage } from './pages/week.tsx';
import { InboxPage } from './pages/inbox.tsx';
import { LedgerPage } from './pages/ledger.tsx';
import { DataPage, exportBackup } from './pages/data.tsx';

declare module 'react' { namespace JSX { interface IntrinsicElements { 'claude-share': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> } } }

const NAV: { page: Page; label: string; also?: Page[] }[] = [
  { page: 'home', label: '今天' }, { page: 'strategy', label: '人生戰略', also: ['area'] }, { page: 'brands', label: '事業版圖', also: ['brand'] }, { page: 'projects', label: '專案', also: ['project'] },
  { page: 'week', label: '資源配置' }, { page: 'inbox', label: '收件匣' }, { page: 'ledger', label: '收支' }, { page: 'data', label: '設定與備份' },
];
const DOCK = [{ page: 'home', label: '今天', Icon: Sun }, { page: 'strategy', label: '戰略', Icon: Compass, also: 'area' }, { page: 'projects', label: '專案', Icon: FolderKanban, also: 'project' }, { page: 'week', label: '資源', Icon: Gauge }] as const;

function saveText(s: Status): [string, string] {
  if (s.failed.length) return [`${s.failed.length} 筆沒有存成功`, 'err'];
  if (s.pending) return ['儲存中', 'busy'];
  return s.backend === 'cloud' ? ['已存到雲端', ''] : s.backend === 'local' ? ['已存在這個瀏覽器', ''] : ['只存在這個分頁', 'err'];
}
function Side({ page }: { page: Page }) {
  const st = useStatus(), fresh = useAll('inbox').filter((i) => i.state === 'new').length, [text, cls] = saveText(st);
  return (
    <header className="side">
      <a className="brand" href={href('home')}><b>RERE OS</b><span>Design a life worth living.</span></a>
      <div className="quick"><Btn kind="solid" id="capture" title="快捷鍵 C" onClick={() => openDialog('capture')}><Plus size={18} />快速收集</Btn><button type="button" className="icon" id="open-search" aria-label="搜尋" title="搜尋，快捷鍵 /" onClick={() => openDialog('search')}><Search size={20} /></button></div>
      <nav aria-label="主選單">{NAV.map((i) => <a key={i.page} href={href(i.page)} aria-current={i.page === page || i.also?.includes(page) ? 'page' : undefined}>{i.label}{i.page === 'inbox' && fresh > 0 && <span className="n">{fresh}</span>}</a>)}</nav>
      <div className="foot"><span className={`save ${cls}`} role="status">{text}</span><claude-share /></div>
    </header>
  );
}
function Dock({ page }: { page: Page }) {
  const rest = !DOCK.some((i) => i.page === page || ('also' in i && i.also === page));
  return <><button type="button" className="fab" aria-label="快速收集" onClick={() => openDialog('capture')}><Plus size={26} /></button><nav className="dock" aria-label="主選單">{DOCK.map((i) => <a key={i.page} href={href(i.page)} aria-current={i.page === page || ('also' in i && i.also === page) ? 'page' : undefined}><i.Icon size={20} /><span>{i.label}</span></a>)}<button type="button" aria-current={rest ? 'page' : undefined} onClick={() => openDialog('more')}><Menu size={20} /><span>更多</span></button></nav></>;
}
function TimerBar() {
  const m = useMeta(), [, tick] = useState(0), t = store.get('tasks', m.timerTask);
  useEffect(() => { if (!m.timerTask) return; const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, [m.timerTask]);
  if (!m.timerTask) return null;
  const s = Math.max(0, Math.floor((Date.now() - m.timerStart) / 1000)), p = (n: number) => String(n).padStart(2, '0');
  return <div className="timer"><b>{p(Math.floor(s / 3600))}:{p(Math.floor(s / 60) % 60)}:{p(s % 60)}</b><button type="button" className="name" onClick={() => t && openDialog('task', { id: t.id })}>{t?.title ?? '已刪除的任務'}</button><Btn className="s" id="stop-timer" onClick={stopTimer}>停止並記錄</Btn><Btn className="s" kind="text" onClick={() => { const old = { timerTask: m.timerTask, timerStart: m.timerStart }; store.setMeta({ timerTask: '', timerStart: 0 }); toast('沒有記錄這次計時', { action: { label: '繼續計時', run: () => store.setMeta(old) } }); }}>不記錄</Btn></div>;
}
function Banners() {
  const st = useStatus(), [busy, setBusy] = useState(false), code = st.failed[0]?.code;
  KINDS_WATCH.forEach((k) => useAll(k));
  const demo = demoCount();
  return <>
    {st.failed.length > 0 && <div className="banner err" role="alert"><p>{code === 'quota_exceeded' ? '儲存空間已滿，新資料存不進去。請先下載備份，再刪除不需要的內容。' : code === 'invalid_argument' ? '寫入被拒絕，可能是你對這個頁面只有檢視權限。改動目前只在這個分頁裡。' : code === 'revoked' || code === 'not_granted' ? '和雲端的連線已中斷。請先下載備份，再重新整理頁面。' : `有 ${st.failed.length} 筆資料沒有存成功，目前只在這個分頁裡。`}</p><Btn className="s" onClick={() => store.retryFailed()}>重試</Btn><Btn className="s" onClick={() => void exportBackup()}>下載備份</Btn></div>}
    {st.partial && <div className="banner"><p>雲端資料還沒完全讀到，畫面可能不是最新內容。</p></div>}
    {st.fellBack && st.backend === 'local' && <div className="banner"><p>這次沒有連上雲端空間，資料暫存在這個瀏覽器。下次連上時可以一鍵併入。</p></div>}
    {st.backend === 'memory' && <div className="banner err"><p>這個瀏覽器不允許儲存資料，關閉分頁後內容會消失。請下載備份，或換瀏覽器開啟。</p><Btn className="s" onClick={() => void exportBackup()}>下載備份</Btn></div>}
    {st.leftovers > 0 && <div className="banner"><p>這個瀏覽器裡有 {st.leftovers} 筆先前離線時留下的資料。</p><Btn className="s" disabled={busy} onClick={() => { setBusy(true); store.mergeLeftovers().then(() => toast('已併入雲端'), () => toast('併入沒有完成，請再試一次', { tone: 'bad' })).finally(() => setBusy(false)); }}>{busy ? '併入中' : '併入雲端'}</Btn></div>}
    {demo > 0 && <div className="banner soft"><p>畫面中包含示範資料，內容全部虛構。</p><Btn className="s" id="demo-clear" onClick={() => void removeDemo().then(() => toast('示範資料已移除'))}>移除示範資料</Btn></div>}
  </>;
}
const KINDS_WATCH = ['goals', 'projects', 'tasks', 'areas', 'brands', 'inbox', 'weeks', 'logs', 'money'] as const;

export function App() {
  const st = useStatus(), { page, id } = useRoute(), { dialog, confirm } = useUi();
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openDialog('search'); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); openDialog('search'); }
      if (e.key.toLowerCase() === 'c') { e.preventDefault(); openDialog('capture'); }
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  if (st.phase === 'booting') return <div className="splash" role="status"><h1>RERE OS</h1>{st.slow ? <><p>雲端資料超過十秒沒有回應，仍在嘗試。請確認網路連線。</p>{store.hasSomething() && <Btn onClick={() => store.enterPartial()}>先用已讀到的資料進入</Btn>}</> : <p>正在打開</p>}</div>;
  const view = () => {
    switch (page) {
      case 'strategy': return <StrategyPage />;
      case 'area': return <AreaPage key={id} id={id} />;
      case 'brands': return <BrandsPage />;
      case 'brand': return <BrandPage key={id} id={id} />;
      case 'projects': return <ProjectsPage />;
      case 'project': return <ProjectPage key={id} id={id} />;
      case 'week': return <WeekPage />;
      case 'inbox': return <InboxPage />;
      case 'ledger': return <LedgerPage />;
      case 'data': return <DataPage />;
      default: return <HomePage />;
    }
  };
  return <><div className="app"><Side page={page} /><main id="main" className={`p-${page}`}><Banners /><TimerBar />{view()}</main></div><Dock page={page} />{dialog && <DialogHost />}{confirm && <ConfirmHost />}<Toasts /></>;
}
