import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { hosted, initPlatform } from './lib/platform.ts';
import { store } from './lib/store.ts';
import { hotState, restoreHot } from './ui/kit.tsx';
import { applyTheme, exportBackup } from './pages/data.tsx';
import './styles.css';

/** 畫面出錯時不留白頁：資料仍在，讓使用者能備份或回首頁。 */
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="splash" role="alert"><h1>這個畫面出錯了</h1><p>已儲存的資料不受影響。可以先下載備份，再回到首頁。</p><p>{this.state.error.message}</p><div className="row"><button type="button" className="btn line" onClick={() => void exportBackup()}>下載備份</button><button type="button" className="btn line" onClick={() => { location.hash = '#home'; this.setState({ error: null }); }}>回到首頁</button></div></div>;
  }
}
let started = false;
function start(data?: Record<string, unknown>) {
  if (started) return;
  started = true;
  restoreHot(data);
  initPlatform();
  if (!hosted()) { try { applyTheme(localStorage.getItem('rere.theme') ?? 'auto'); } catch { /* 沒有權限就跟隨系統 */ } }
  void store.boot();
  createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>);
}
const hot = window.claude?.hot;
hot?.snapshot?.(hotState);
if (hot?.ready) { hot.ready(start); setTimeout(() => start(hot.data), 4000); } else start(hot?.data);
