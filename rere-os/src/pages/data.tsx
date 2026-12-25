import { useState } from 'react';
import { DEFAULT_WEIGHTS, FACTORS, KIND_LABEL, KINDS, MODE_CATS, MODES, catLabel } from '../lib/model.ts';
import { readBackup, writeBackup, type ReadResult } from '../lib/backup.ts';
import { demoCount, loadDemo, removeDemo } from '../lib/demo.ts';
import { store, useData, useStatus } from '../lib/store.ts';
import { hosted } from '../lib/platform.ts';
import { stamp, today } from '../lib/util.ts';
import { Head, Sec } from '../ui/bits.tsx';
import { Btn, confirm, download, Field, Num, openDialog, Select, toast, usePref } from '../ui/kit.tsx';

export async function exportBackup() {
  // 先記錄再輸出，備份檔裡也會有這次的時間
  const before = store.meta().lastBackupAt;
  store.setMeta({ lastBackupAt: Date.now() });
  if (!(await download(`RERE備份_${today()}.json`, writeBackup(await store.everything())))) store.setMeta({ lastBackupAt: before });
}
export type Theme = 'auto' | 'light' | 'dark';
export function applyTheme(t: string) { const r = document.documentElement; if (t === 'light' || t === 'dark') r.dataset.theme = t; else delete r.dataset.theme; }

export function DataPage() {
  const st = useStatus(), d = useData(), m = d.meta, demo = demoCount(), [read, setRead] = useState<ReadResult | null>(null), [err, setErr] = useState(''), [left, setLeft] = useState<number | null>(null), [theme, setTheme] = usePref<Theme>('theme', 'auto');
  const pick = async (f?: File) => { setErr(''); setRead(null); if (!f) return; try { setRead(readBackup(await f.text())); } catch (e) { setErr((e as Error).message); } };
  const run = async (mode: 'merge' | 'replace') => {
    if (!read) return;
    try { setLeft(read.total); const n = await store.restore(read.data, mode, setLeft); toast(n ? `已匯入 ${n} 筆` : '現有資料都比備份新，沒有需要更新的'); setRead(null); } catch (e) { setErr((e as Error).message); } finally { setLeft(null); }
  };
  return (
    <>
      <Head title="設定與備份" about={m.lastBackupAt ? `上次備份：${stamp(m.lastBackupAt)}` : '還沒有下載過備份。建議每週備份一次。'}><Btn kind="solid" id="export-json" onClick={() => void exportBackup()}>下載完整備份</Btn></Head>
      <div className="duo">
        <Sec title="匯入備份">
          <Field label="選擇 RERE OS 的 JSON 備份檔" htmlFor="bk-file"><input id="bk-file" type="file" accept=".json,application/json" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></Field>
          {err && <p className="bad" role="alert">{err}</p>}
          {read && <div className="readout"><h3>備份內容{read.exportedAt && `，匯出於 ${stamp(Date.parse(read.exportedAt))}`}</h3><p className="meta">{read.counts.filter((c) => c.n).map((c) => <span key={c.label}>{c.label} {c.n}</span>)}{!read.counts.some((c) => c.n) && <span>這份備份沒有資料</span>}</p>{read.warnings.map((w) => <p key={w} className="bad">{w}</p>)}
            {left !== null ? <p role="status">匯入中，還有 {left} 筆，請不要關閉頁面。</p> : <div className="row"><Btn kind="solid" id="bk-merge" onClick={() => void run('merge')}>合併到現有資料</Btn><Btn id="bk-replace" onClick={() => confirm({ title: '用備份取代全部資料？', typed: '取代', yes: '取代全部資料', body: '目前的資料會全部換成備份檔的內容，備份裡沒有的會被刪除，無法復原。建議先下載一份現在的備份。', run: () => void run('replace') })}>取代全部資料</Btn></div>}
            <p className="muted">合併時，同一筆資料以較新的版本為準，不會重複。</p></div>}
        </Sec>
        <Sec title="資料存在哪裡" className="prose">
          {st.backend === 'cloud' && <ul><li>目前存在 claude.ai 上這個頁面專屬的雲端空間，放在你個人的私人區域。</li><li>用同一個 Claude 帳號登入，手機和電腦看到同一份資料。</li><li>把頁面分享給別人時，對方看到的是自己的空白工作區。</li><li>刪除這個頁面，雲端資料會一起消失，請定期下載備份。</li></ul>}
          {st.backend === 'local' && <ul><li>目前存在這台裝置、這個瀏覽器裡。{st.fellBack && '這次沒有連上 claude.ai 的雲端空間。'}</li><li>關閉或重新整理後仍在，但不會同步到其他裝置，要靠備份檔搬移。</li><li>清除網站資料、使用無痕視窗或換網址開啟，都會看不到。</li><li>Safari 可能在七天沒有造訪後清除網站資料。</li></ul>}
          {st.backend === 'memory' && <p className="bad">這個瀏覽器不允許儲存資料，關閉分頁就會消失。請立刻下載備份，或換瀏覽器開啟。</p>}
          <p className="meta">{KINDS.filter((k) => k !== 'meta').map((k) => <span key={k}>{KIND_LABEL[k]} {store.all(k).length}</span>)}</p>
          <p className="muted">這個版本沒有連接 AI。排序、建議與提醒都由固定規則計算，資料不會送到其他服務。</p>
        </Sec>
      </div>
      <Sec title="上限與標準"><div className="form three">
        <Field label="同時進行的成長型專案" htmlFor="st-limit" hint="超過時會先提醒你"><Num id="st-limit" min={1} value={m.growthLimit} onChange={(growthLimit) => store.setMeta({ growthLimit: Math.round(growthLimit) })} /></Field>
        <Field label="一週睡眠時數" htmlFor="st-sleep"><Num id="st-sleep" value={m.sleep} onChange={(sleep) => store.setMeta({ sleep: Math.min(168, sleep) })} /></Field>
        <Field label="一週能承受的高耗能時數" htmlFor="st-high"><Num id="st-high" value={m.highEnergy} onChange={(highEnergy) => store.setMeta({ highEnergy })} placeholder="還沒設定" /></Field>
        <Field label="每月願意投入事業的金額" htmlFor="st-budget"><Num id="st-budget" value={m.monthBudget} onChange={(monthBudget) => store.setMeta({ monthBudget })} placeholder="還沒設定" /></Field>
        <Field label="事業矩陣的獲利分界" htmlFor="st-line" hint="每月獲利高於這個數字算穩定"><Num id="st-line" value={m.profitLine} onChange={(profitLine) => store.setMeta({ profitLine })} placeholder="0" /></Field>
        <Field label="年度與核心目標" htmlFor="st-edit"><Btn id="st-edit" onClick={() => openDialog('star')}>{m.year} 年，編輯</Btn></Field>
        {!hosted() && <Field label="外觀" htmlFor="st-theme"><Select id="st-theme" value={theme} onChange={(v) => { setTheme(v as Theme); applyTheme(v); }} options={[{ value: 'auto', label: '跟隨系統' }, { value: 'light', label: '淺色' }, { value: 'dark', label: '深色' }]} /></Field>}
      </div></Sec>
      <Sec title="任務排序規則" act={<Btn className="s" onClick={() => { const old = m.weights; store.setMeta({ weights: structuredClone(DEFAULT_WEIGHTS) }); toast('已恢復預設權重', { action: { label: '復原', run: () => store.setMeta({ weights: old }) } }); }}>恢復預設</Btn>}>
        <p className="muted">每件任務在八個項目各得 0 到 1 分，乘上權重後加總，換算成 0 到 100 分。這只是輔助，你隨時可以在首頁指定今天要做的事。</p>
        <div className="scroll"><table className="table weights"><thead><tr><th>項目</th>{MODES.map((x) => <th key={x.id}>{x.label}<small>{MODE_CATS[x.id].map(catLabel).join('、')}</small></th>)}</tr></thead><tbody>{FACTORS.map((f) => <tr key={f.id}><td className="name">{f.label}<small>{f.about}</small></td>{MODES.map((x) => <td key={x.id}><Num id={`w-${x.id}-${f.id}`} label={`${x.label}模式的${f.label}權重`} value={m.weights[x.id][f.id]} placeholder="0" onChange={(n) => store.setMeta({ weights: { ...store.meta().weights, [x.id]: { ...store.meta().weights[x.id], [f.id]: Math.min(10, n) } } })} /></td>)}</tr>)}</tbody></table></div>
      </Sec>
      <div className="duo">
        <Sec title="示範資料">{demo ? <><p>目前有 {demo} 筆示範資料，全部虛構。移除時會保留你自己新增的內容。</p><div className="row"><Btn id="demo-off" onClick={() => void removeDemo().then(() => toast('示範資料已移除'))}>移除示範資料</Btn></div></> : <><p>載入一組虛構的目標、事業、專案和收支，熟悉操作後可以一鍵移除。</p><div className="row"><Btn id="demo-on" onClick={() => void loadDemo().then(() => toast('已載入示範資料'), () => toast('示範資料沒有全部存好', { tone: 'bad' }))}>載入示範資料</Btn></div></>}</Sec>
        <Sec title="清空"><p>刪除這裡的全部資料，無法復原。</p><div className="row"><Btn id="clear-all" onClick={() => confirm({ title: '清空全部資料？', typed: '清空', yes: '清空全部資料', body: '所有目標、事業、專案、任務、工時與收支都會刪除，無法復原。請先下載備份。', run: () => void store.clearAll().then(() => toast('已清空')) })}>清空全部資料</Btn></div></Sec>
      </div>
    </>
  );
}
