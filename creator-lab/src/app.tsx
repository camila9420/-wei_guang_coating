import { useEffect, useState } from 'react';
import { store, useAll, useMeta, useStatus, type Status } from './lib/store.ts';
import { ConfirmHost, Btn, href, toast, Toasts, useRoute, type Page } from './ui/kit.tsx';
import { DialogHost } from './ui/forms.tsx';
import { Home } from './pages/home.tsx';
import { ShowPage, Shows } from './pages/shows.tsx';
import { EpisodePage, Episodes } from './pages/episodes.tsx';
import { TranscriptPage, Transcripts } from './pages/transcript.tsx';
import { RemixPage } from './pages/remix.tsx';
import { Library } from './pages/library.tsx';
import { Business, ProjectPage } from './pages/business.tsx';
import { BackupPage, exportBackup } from './pages/backup.tsx';

declare module 'react' { namespace JSX { interface IntrinsicElements { 'claude-share': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> } } }

const NAV: { page: Page; label: string; also?: Page[] }[] = [
  { page: 'home', label: '總覽' }, { page: 'shows', label: '節目', also: ['show'] }, { page: 'episodes', label: '單集製作', also: ['episode'] },
  { page: 'transcripts', label: '逐字稿', also: ['transcript'] }, { page: 'remix', label: '內容再製' }, { page: 'library', label: '資產庫' },
  { page: 'business', label: '商業管理', also: ['project'] }, { page: 'backup', label: '備份與設定' },
];

function saveText(s: Status): [string, string] {
  if (s.failed.length) return [`${s.failed.length} 筆沒有存成功`, 'err'];
  if (s.pending) return [`儲存中…`, 'busy'];
  return s.backend === 'cloud' ? ['已存到雲端', ''] : s.backend === 'local' ? ['已存在這個瀏覽器', ''] : ['只存在這個分頁', 'err'];
}

function Spine({ page }: { page: Page }) {
  const st = useStatus(), meta = useMeta();
  const [open, setOpen] = useState(false);
  const n = { shows: useAll('shows').length, episodes: useAll('episodes').filter((e) => e.stage !== 'done').length } as Partial<Record<Page, number>>;
  const [text, cls] = saveText(st);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  return (
    <header className={`spine ${open ? 'open' : ''}`}>
      <a className="brand" href={href('home')} onClick={() => setOpen(false)}><b>{meta.studio.trim() || 'Sound Journey Studio'}</b><span>Creator Lab</span></a>
      <button type="button" className="toc-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '關閉' : '目錄'}</button>
      <nav aria-label="主選單">{NAV.map((i) => <a key={i.page} href={href(i.page)} aria-current={i.page === page || i.also?.includes(page) ? 'page' : undefined} onClick={() => setOpen(false)}>{i.label}{!!n[i.page] && <span className="n">{n[i.page]}</span>}</a>)}</nav>
      <div className="foot"><span className={`save ${cls}`} role="status">{text}</span><claude-share /></div>
    </header>
  );
}

function Notices() {
  const st = useStatus();
  const [busy, setBusy] = useState(false);
  const code = st.failed[0]?.code;
  return <>
    {st.failed.length > 0 && <div className="notice err" role="alert"><p>{code === 'quota_exceeded' ? '儲存空間已滿，新資料存不進去。請先下載備份，再刪除不需要的逐字稿或單集。' : code === 'invalid_argument' ? '寫入被拒絕，可能是你對這個頁面只有檢視權限。改動目前只在這個分頁裡。' : code === 'revoked' || code === 'not_granted' ? '和雲端的連線已中斷。請先下載備份，再重新整理頁面。' : `有 ${st.failed.length} 筆資料沒有存成功，目前只在這個分頁裡。`}</p><Btn onClick={() => store.retryFailed()}>重試</Btn><Btn onClick={() => void exportBackup()}>下載備份</Btn></div>}
    {st.partial && <div className="notice"><p>雲端資料還沒完全讀到，畫面可能不是最新內容。</p></div>}
    {st.fellBack && st.backend === 'local' && <div className="notice"><p>這次沒有連上雲端空間，資料暫存在這個瀏覽器。下次連上時，可以一鍵併入。</p></div>}
    {st.backend === 'memory' && <div className="notice err"><p>這個瀏覽器不允許儲存資料，關閉分頁後內容會消失。請下載備份，或換瀏覽器開啟。</p><Btn onClick={() => void exportBackup()}>下載備份</Btn></div>}
    {st.leftovers > 0 && <div className="notice"><p>這個瀏覽器裡有 {st.leftovers} 筆先前離線時留下的資料。</p><Btn disabled={busy} onClick={() => { setBusy(true); store.mergeLeftovers().then(() => toast('已併入雲端'), () => toast('併入沒有完成，請再試一次', { tone: 'bad' })).finally(() => setBusy(false)); }}>{busy ? '併入中…' : '併入雲端'}</Btn></div>}
  </>;
}

export function App() {
  const st = useStatus(), { page, id } = useRoute();
  useEffect(() => { document.body.dataset.page = page; }, [page]);
  if (st.phase === 'booting') return <div className="splash" role="status"><h1>Sound Journey Studio<br />Creator Lab</h1>{st.slow ? <><p>雲端資料超過十秒沒有回應，仍在嘗試。請確認網路連線。</p>{store.hasSomething() && <Btn onClick={() => store.enterPartial()}>先用已讀到的資料進入</Btn>}</> : <p>正在打開你的工作室…</p>}</div>;
  const view = () => {
    switch (page) {
      case 'shows': return <Shows />;
      case 'show': return <ShowPage key={id} id={id} />;
      case 'episodes': return <Episodes />;
      case 'episode': return <EpisodePage key={id} id={id} />;
      case 'transcripts': return <Transcripts key="t" mode="transcript" />;
      case 'transcript': return id ? <TranscriptPage key={id} id={id} /> : <Transcripts key="t" mode="transcript" />;
      case 'remix': return id ? <RemixPage key={id} id={id} /> : <Transcripts key="r" mode="remix" />;
      case 'library': return <Library />;
      case 'business': return <Business />;
      case 'project': return <ProjectPage key={id} id={id} />;
      case 'backup': return <BackupPage />;
      default: return <Home />;
    }
  };
  return <><div className="app"><Spine page={page} /><main><Notices />{view()}</main></div><DialogHost /><ConfirmHost /><Toasts /></>;
}
