import { useState } from 'react';
import { KIND_LABEL, LIVE_KINDS } from '../lib/model.ts';
import { readBackup, writeBackup, type ReadResult } from '../lib/backup.ts';
import { demoCount, loadDemo, removeDemo } from '../lib/demo.ts';
import { store, useAll, useMeta, useStatus } from '../lib/store.ts';
import { hosted } from '../lib/platform.ts';
import { stamp, today } from '../lib/util.ts';
import { Btn, confirm, download, Field, Input, toast } from '../ui/kit.tsx';
import { useAi } from './analysis.tsx';

export async function exportBackup() {
  const name = `CreatorLab備份_${today()}.json`;
  // 先記錄再輸出，備份檔裡也會有這次的時間
  const before = store.meta().lastBackupAt;
  store.setMeta({ lastBackupAt: Date.now() });
  const ok = await download(name, writeBackup(await store.everything()));
  if (!ok) store.setMeta({ lastBackupAt: before });
}

export function BackupPage() {
  const st = useStatus(), meta = useMeta(), ai = useAi();
  useAll('shows'); useAll('episodes'); useAll('pieces');
  const [read, setRead] = useState<ReadResult | null>(null), [err, setErr] = useState(''), [left, setLeft] = useState<number | null>(null);
  const [rate, setRate] = useState(String(meta.rate));
  const demo = demoCount();
  const pick = async (f?: File) => { setErr(''); setRead(null); if (!f) return; try { setRead(readBackup(await f.text())); } catch (e) { setErr((e as Error).message); } };
  const run = async (mode: 'merge' | 'replace') => {
    if (!read) return;
    try { setLeft(read.total); const n = await store.restore(read.data, mode, setLeft); toast(n ? `已匯入 ${n} 筆` : '現有資料都比備份新，沒有需要更新的'); setRead(null); }
    catch (e) { setErr((e as Error).message); } finally { setLeft(null); }
  };
  return (
    <>
      <div className="head"><div><h1>備份與設定</h1><p>{meta.lastBackupAt ? `上次備份：${stamp(meta.lastBackupAt)}` : '還沒有下載過備份。建議每週或每次交件後備份一次。'}</p></div></div>
      <div className="sec cols">
        <section style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          <h2>下載備份</h2><p>把全部節目、單集、逐字稿、標記、內容、專案與設定存成一個 JSON 檔。</p><div><Btn kind="solid" id="export-json" onClick={() => void exportBackup()}>下載 JSON 備份</Btn></div>
          <h2 style={{ marginTop: 20 }}>匯入備份</h2>
          <Field label="選擇 Creator Lab 的 JSON 備份檔" htmlFor="bk-file"><input id="bk-file" type="file" accept=".json,application/json" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></Field>
          {err && <p className="bad" role="alert">{err}</p>}
          {read && <div className="prose"><h3>備份內容{read.exportedAt && `，匯出於 ${stamp(Date.parse(read.exportedAt))}`}</h3><p className="meta">{read.counts.filter((c) => c.n).map((c) => <span key={c.label}>{c.label} {c.n}</span>)}{!read.counts.some((c) => c.n) && <span>這份備份沒有資料</span>}</p>{read.warnings.map((w) => <p key={w} className="flag"><span>{w}</span></p>)}
            {left !== null ? <p role="status">匯入中，還有 {left} 筆…請不要關閉頁面。</p> : <div className="row"><Btn kind="solid" id="bk-merge" onClick={() => void run('merge')}>合併到現有資料</Btn><Btn id="bk-replace" onClick={() => confirm({ title: '用備份取代全部資料？', typed: '取代', yes: '取代全部資料', body: '目前的資料會全部換成備份檔的內容，備份裡沒有的會被刪除，無法復原。建議先下載一份現在的備份。', run: () => void run('replace') })}>取代全部資料</Btn></div>}
            <p className="muted small">合併時，同一筆資料以較新的版本為準，不會產生重複。</p></div>}
        </section>
        <section className="prose" style={{ alignContent: 'start' }}>
          <h2>資料存在哪裡</h2>
          {st.backend === 'cloud' && <><p>目前存在 <b>claude.ai 上這個頁面專屬的雲端空間</b>，放在你個人的私人區域。</p><ul><li>用同一個 Claude 帳號登入，手機和電腦看到的是同一份資料。</li><li>重新整理、換瀏覽器或清除快取都不會遺失。</li><li>把頁面分享給別人時，對方看到的是自己的空白工作區，看不到你的資料。</li><li>整個頁面共用 100 MB、25,000 筆資料的上限，單份逐字稿已自動切塊。</li><li><b>刪除這個頁面，雲端資料會一起消失。</b>請定期下載備份。</li></ul></>}
          {st.backend === 'local' && <><p>目前存在<b>這台裝置、這個瀏覽器</b>的 IndexedDB。{st.fellBack && '這次沒有連上 claude.ai 的雲端空間。'}</p><ul><li>重新整理或關閉瀏覽器後仍在。</li><li>不會自動同步到其他裝置或其他瀏覽器，要靠 JSON 備份搬移。</li><li>清除瀏覽器網站資料、使用無痕視窗、或換網址開啟，都會看不到這些資料。</li><li>Safari 可能在七天沒有造訪後清除網站資料。</li></ul></>}
          {st.backend === 'memory' && <p className="flag"><span>這個瀏覽器不允許儲存資料，目前內容只存在這個分頁，關閉就會消失。請立刻下載備份，或換一個瀏覽器開啟。</span></p>}
          <p>音檔不會上傳或保存，只在你選取檔案的那個分頁播放。{hosted() ? (ai === 'ready' ? '按下「開始分析」時，逐字稿與節目設定會送給 Claude。' : '這個畫面目前不能直接呼叫 Claude。') : '這個版本沒有直接連接 AI，分析採用複製指令與匯入結果的方式。'}</p>
          <p className="meta">{LIVE_KINDS.filter((k) => k !== 'meta').map((k) => <span key={k}>{KIND_LABEL[k]} {store.all(k).length}</span>)}</p>
        </section>
        <section style={{ display: 'grid', gap: 14, alignContent: 'start' }}><h2>工作室設定</h2><div className="form"><Field label="工作室名稱" htmlFor="st-name" hint="顯示在導覽列"><Input id="st-name" value={meta.studio} placeholder="Sound Journey Studio" onChange={(studio) => store.setMeta({ studio })} /></Field><Field label="預設時薪成本（新台幣）" htmlFor="st-rate" hint={Number.isFinite(+rate) && +rate >= 0 ? '新專案會帶入這個數字' : '請填 0 以上的數字'}><Input id="st-rate" inputMode="numeric" value={rate} onChange={(v) => { setRate(v); if (v.trim() && Number.isFinite(+v) && +v >= 0) store.setMeta({ rate: +v }); }} /></Field></div></section>
        <section style={{ display: 'grid', gap: 14, alignContent: 'start' }}><h2>示範資料與清空</h2>
          {demo ? <><p>目前有 {demo} 筆示範資料，內容為虛構，全部標有「示範」。</p><div><Btn id="demo-off" onClick={() => void removeDemo().then(() => toast('示範資料已移除'))}>移除示範資料</Btn></div></> : <><p>載入一組虛構的節目、逐字稿和專案，方便熟悉流程。隨時可以一鍵移除。</p><div><Btn onClick={() => void loadDemo().then(() => toast('已載入示範資料'))}>載入示範資料</Btn></div></>}
          <div><Btn className="warn" onClick={() => confirm({ title: '清空全部資料？', typed: '清空', yes: '清空全部資料', body: '所有節目、單集、逐字稿、內容和專案都會刪除，無法復原。請先下載備份。', run: () => void store.clearAll().then(() => toast('已清空')) })}>清空全部資料</Btn></div></section>
      </div>
    </>
  );
}
