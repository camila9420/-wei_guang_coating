import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { initPlatform } from './lib/platform.ts';
import { store } from './lib/store.ts';
import { hotState, restoreHot } from './ui/kit.tsx';
import { exportBackup } from './pages/backup.tsx';
import './styles.css';

/** 畫面出錯時不留白頁：資料仍在，讓使用者能備份或回首頁。 */
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="splash" role="alert"><h1>這個畫面出錯了</h1><p>已儲存的資料不受影響。可以先下載備份，再回到總覽。</p><p>{this.state.error.message}</p><button type="button" className="btn" onClick={() => void exportBackup()}>下載備份</button><button type="button" className="btn" onClick={() => { location.hash = '#home'; this.setState({ error: null }); }}>回到總覽</button></div>;
  }
}

let started = false;
function start(data?: Record<string, unknown>) {
  if (started) return;
  started = true;
  restoreHot(data);
  initPlatform();
  void store.boot();
  createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>);
}
const hot = window.claude?.hot;
hot?.snapshot?.(hotState);
if (hot?.ready) { hot.ready(start); setTimeout(() => start(hot.data), 4000); } else start(hot?.data);
