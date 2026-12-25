import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import type { Brand } from '../lib/model.ts';
import { PROJECT_STATUS, STAGES, VERDICTS } from '../lib/model.ts';
import { store, useData } from '../lib/store.ts';
import { brandStats, projectProgress, suggest } from '../lib/calc.ts';
import { hrs, nt, today } from '../lib/util.ts';
import { exportCsv, removeWithUndo } from '../ui/actions.ts';
import { Bar, Head, Sec } from '../ui/bits.tsx';
import { BRAND_TYPES } from '../ui/forms.tsx';
import { Area as Text, Btn, Check, Empty, Field, go, href, Input, Num, openDialog, Select } from '../ui/kit.tsx';

interface Pt { id: string; name: string; x: number; y: number; z: number; guess: boolean; min: number; verdict: string }
/** 直接在泡泡旁標名稱；空心代表使用估計值。 */
function Bubble(p: { cx?: number; cy?: number; size?: number; payload?: Pt; right?: number }) {
  const { cx = 0, cy = 0, size = 100, payload: d } = p;
  if (!d) return null;
  const r = Math.sqrt(size / Math.PI), left = cx > (p.right ?? 1e9) * 0.62;
  return <g className="bubble" role="link" tabIndex={0} aria-label={`${d.name}，每月獲利 ${nt(d.x)}，潛力 ${d.y}`} onClick={() => go('brand', d.id)} onKeyDown={(e) => { if (e.key === 'Enter') go('brand', d.id); }}><circle cx={cx} cy={cy} r={Math.max(r, 14)} fill="transparent" /><circle cx={cx} cy={cy} r={r} className={d.guess ? 'guess' : 'real'} /><text x={left ? cx - r - 7 : cx + r + 7} y={cy + 5} textAnchor={left ? 'end' : 'start'}>{d.name}</text></g>;
}
const short = (n: number) => (Math.abs(n) >= 10000 ? `${Math.round(n / 1000) / 10} 萬` : n.toLocaleString('zh-TW'));
function Matrix({ pts, line }: { pts: Pt[]; line: number }) {
  const xs = [...pts.map((p) => p.x), line, 0], lo = Math.min(...xs), hi = Math.max(...xs), pad = Math.max(3000, (hi - lo) * 0.18), step = [1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000].find((s) => (hi - lo + pad * 2) / s <= 6) ?? 1000000;
  const a = lo < 0 ? Math.floor((lo - pad / 2) / step) * step : 0, b = Math.ceil((hi + pad) / step) * step, ticks = Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => a + i * step);
  return (
    <figure className="matrix">
      <div className="quad" aria-hidden="true"><span>先驗證</span><span>加碼</span><span>暫停或退出</span><span>維持</span></div>
      <ResponsiveContainer width="100%" height={400}>
        <ScatterChart margin={{ top: 14, right: 14, bottom: 30, left: 0 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis type="number" dataKey="x" domain={[a, b]} ticks={ticks} tickFormatter={short} stroke="var(--line2)" tick={{ fill: 'var(--soft)', fontSize: 13 }} label={{ value: '平均每月獲利（新台幣）', position: 'insideBottom', offset: -18, fill: 'var(--soft)', fontSize: 13 }} />
          <YAxis type="number" dataKey="y" domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} width={34} stroke="var(--line2)" tick={{ fill: 'var(--soft)', fontSize: 13 }} />
          <ZAxis type="number" dataKey="z" domain={[0, Math.max(600, ...pts.map((p) => p.z))]} range={[180, 2600]} />
          <ReferenceLine x={line} stroke="var(--soft)" strokeWidth={1.5} strokeDasharray="6 4" />
          <ReferenceLine y={5.5} stroke="var(--soft)" strokeWidth={1.5} strokeDasharray="6 4" />
          <Tooltip cursor={false} content={({ payload }) => { const p = payload?.[0]?.payload as Pt | undefined; return p ? <div className="tip"><strong>{p.name}</strong><span>每月獲利 {nt(p.x)}{p.guess ? '（估計）' : ''}</span><span>潛力 {p.y}/10</span><span>近 90 天 {hrs(p.min)}</span><span>建議：{p.verdict}</span></div> : null; }} />
          <Scatter data={pts} isAnimationActive={false} shape={(p: object) => <Bubble {...p} right={(typeof document === 'undefined' ? 900 : document.querySelector('.matrix')?.clientWidth) ?? 900} />} />
        </ScatterChart>
      </ResponsiveContainer>
      <figcaption>縱軸是你判斷的未來潛力，泡泡越大代表近 90 天投入越多時間。實心用實際收支計算，空心用你的估計。分界線 {nt(line)} 可在<a href={href('data')}>設定</a>調整。</figcaption>
    </figure>
  );
}
export function BrandsPage() {
  const d = useData(), now = today(), list = [...d.brands].sort((a, b) => a.order - b.order), rows = list.map((b) => ({ b, s: brandStats(d, b, now), v: suggest(d, b, now) }));
  const pts: Pt[] = rows.filter((r) => r.s.monthly !== null && r.b.potential > 0 && r.b.stage !== '結束').map(({ b, s, v }) => ({ id: b.id, name: b.name, x: Math.round(s.monthly!), y: b.potential, z: s.min90, guess: s.basis === 'guess', min: s.min90, verdict: v.verdict ?? '還沒有' }));
  if (!list.length) return <><Head title="事業版圖" /><Empty title="還沒有事業"><p>把正職、自己的品牌和正在醞釀的計畫都放進來，才能一起比較該把時間放在哪裡。</p><Btn kind="solid" id="new-brand" onClick={() => openDialog('brand')}>新增事業</Btn></Empty></>;
  return (
    <>
      <Head title="事業版圖" about="用經營者的角度，看每個事業現在賺多少、未來有多大、用掉你多少時間。"><Btn onClick={() => exportCsv('RERE事業版圖', [['名稱', '階段', '每月獲利', '依據', '潛力', '今年營收', '今年成本', '近90天工時', '每小時獲利', '建議'], ...rows.map(({ b, s, v }) => [b.name, b.stage, s.monthly === null ? '' : Math.round(s.monthly), { real: '實際', guess: '估計', none: '' }[s.basis], b.potential || '', s.yearIncome, s.yearCost, Math.round(s.min90 / 6) / 10, s.perHour === null ? '' : Math.round(s.perHour), v.verdict ?? ''])])}>匯出 CSV</Btn><Btn kind="solid" id="new-brand" onClick={() => openDialog('brand')}>新增事業</Btn></Head>
      {pts.length ? <Matrix pts={pts} line={d.meta.profitLine} /> : <p className="hint">在事業頁填入「未來潛力」，並記錄收支或填每月估計值後，這裡會畫出事業組合矩陣。</p>}
      <table className="table stackable"><thead><tr><th>事業</th><th>階段</th><th className="r">每月獲利</th><th className="r">潛力</th><th className="r">近 90 天工時</th><th className="r">每小時獲利</th><th>建議</th></tr></thead>
        <tbody>{rows.map(({ b, s, v }) => <tr key={b.id}><td className="name"><a href={href('brand', b.id)}>{b.name}</a>{b.position && <small>{b.position}</small>}</td><td data-l="階段">{b.stage || <span className="muted">還沒設定</span>}</td><td data-l="每月獲利" className="r">{s.monthly === null ? '—' : <>{nt(s.monthly)}{s.basis === 'guess' && <small>估計</small>}</>}</td><td data-l="潛力" className="r">{b.potential || '—'}</td><td data-l="近 90 天工時" className="r">{hrs(s.min90)}</td><td data-l="每小時獲利" className="r">{s.perHour === null ? '—' : nt(s.perHour)}</td><td data-l="建議" title={v.why}>{v.verdict ? <b>{v.verdict}</b> : <span className="muted">資料不足</span>}{v.mine && <small>你的判斷</small>}</td></tr>)}</tbody></table>
    </>
  );
}

export function BrandPage({ id }: { id: string }) {
  const d = useData(), b = d.brands.find((x) => x.id === id), now = today();
  if (!b) return <Empty title="找不到這個事業"><p>可能已經刪除。</p><Btn onClick={() => go('brands')}>回到事業版圖</Btn></Empty>;
  const set = (p: Partial<Brand>) => store.patch('brands', b.id, p), s = brandStats(d, b, now), v = suggest(d, b, now), projects = d.projects.filter((p) => p.brandId === b.id), t = (k: keyof Brand, label: string, ph = '', rows = 1) => <Field label={label} htmlFor={`b-${k}`}><Text id={`b-${k}`} rows={rows} placeholder={ph} value={String(b[k])} onChange={(x) => set({ [k]: x })} /></Field>;
  return (
    <>
      <p className="crumb"><a href={href('brands')}>事業版圖</a></p>
      <Head title={b.name || '未命名事業'} about={b.position}><Btn onClick={() => openDialog('money', { dir: 'in', brandId: b.id })}>記收支</Btn><Btn kind="solid" id="brand-project" onClick={() => openDialog('project', { brandId: b.id })}>新增專案</Btn></Head>
      <dl className="now">
        <div><dt>平均每月獲利</dt><dd>{s.monthly === null ? '—' : nt(s.monthly)}<small>{{ real: '近 90 天實際收支', guess: '你填的估計值', none: '還沒有資料' }[s.basis]}</small></dd></div>
        <div><dt>今年營收</dt><dd>{nt(s.yearIncome)}<small>{b.yearTarget ? `目標 ${nt(b.yearTarget)}，達成 ${Math.round((s.yearIncome / b.yearTarget) * 100)}%` : '還沒設定年度目標'}</small></dd></div>
        <div><dt>今年營運利潤</dt><dd>{nt(s.yearIncome - s.yearCost)}<small>成本 {nt(s.yearCost)}</small></dd></div>
        <div><dt>今年投入</dt><dd>{hrs(s.yearMin)}<small>{s.perHour === null ? '記錄工時後會算出時薪' : `近 90 天每小時 ${nt(s.perHour)}`}</small></dd></div>
      </dl>
      <Sec title={v.verdict ? `建議：${v.verdict}` : '還沒有建議'}><p>{v.why}。</p>{!v.mine && v.verdict && <p className="muted">這是依照固定規則推算，不是預測。你可以在下方改成自己的判斷。</p>}</Sec>
      <div className="duo">
        <Sec title="定位" className="inlineform">
          <Field label="名稱" htmlFor="b-name"><Input id="b-name" value={b.name} onChange={(name) => set({ name })} /></Field>
          <Field label="類型" htmlFor="b-type"><Select id="b-type" value={b.type} onChange={(x) => set({ type: x as Brand['type'] })} options={BRAND_TYPES} /></Field>
          {t('position', '品牌定位', '幫誰解決什麼問題', 2)}{t('audience', '目標客群')}{t('offers', '產品與服務', '', 2)}{t('model', '商業模式', '誰付錢，為什麼付錢')}{t('sources', '收入來源')}{t('edge', '核心競爭力')}
        </Sec>
        <Sec title="經營" className="inlineform">
          <Field label="目前階段" htmlFor="b-stage"><Select id="b-stage" value={b.stage} onChange={(stage) => set({ stage })} options={[{ value: '', label: '還沒設定' }, ...STAGES]} /></Field>
          <Field label={`未來成長潛力：${b.potential ? `${b.potential}/10` : '還沒評估'}`} htmlFor="b-pot" hint="你的主觀判斷，不是預測"><input id="b-pot" type="range" min={0} max={10} step={1} value={b.potential} onChange={(e) => set({ potential: +e.target.value })} /></Field>
          <Field label="年度營收目標" htmlFor="b-target"><Num id="b-target" value={b.yearTarget} onChange={(yearTarget) => set({ yearTarget })} placeholder="0" /></Field>
          <Check id="b-est" checked={b.hasEstimate} onChange={(hasEstimate) => set({ hasEstimate })}>還沒有收支紀錄時，先用估計值</Check>
          {b.hasEstimate && <div className="form"><Field label="每月收入估計" htmlFor="b-ein"><Num id="b-ein" value={b.estIncome} onChange={(estIncome) => set({ estIncome })} placeholder="0" /></Field><Field label="每月成本估計" htmlFor="b-eout"><Num id="b-eout" value={b.estCost} onChange={(estCost) => set({ estCost })} placeholder="0" /></Field></div>}
          {t('growth', '成長機會', '', 2)}{t('next', '下一步行動', '接下來最小的一步')}
          <Field label="資源配置的決定" htmlFor="b-verdict"><Select id="b-verdict" value={b.verdict} onChange={(verdict) => set({ verdict })} options={[{ value: '', label: '依規則建議' }, ...VERDICTS]} /></Field>
        </Sec>
      </div>
      <Sec title="專案">{projects.length ? projects.map((p) => <div className="goal" key={p.id}><div className="main"><a className="name" href={href('project', p.id)}>{p.name}</a><Bar p={projectProgress(d, p)} label={p.name} /></div><span className="muted">{PROJECT_STATUS.find((x) => x.id === p.status)!.label}</span></div>) : <p className="muted">還沒有專案連到這個事業。</p>}</Sec>
      <div className="row endrow"><Btn kind="text" onClick={() => removeWithUndo('brands', b.id, b.name, () => go('brands'))}>刪除事業</Btn></div>
    </>
  );
}
