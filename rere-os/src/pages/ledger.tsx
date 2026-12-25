import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Money } from '../lib/model.ts';
import { store, useData } from '../lib/store.ts';
import { monthMoney, receivables } from '../lib/calc.ts';
import { addMonths, byText, monthOf, nt, shortDate, today } from '../lib/util.ts';
import { exportCsv } from '../ui/actions.ts';
import { brandOptions, Head, nameOf, Sec } from '../ui/bits.tsx';
import { Btn, Empty, openDialog, Search, Select, toast } from '../ui/kit.tsx';

const settle = (m: Money) => { store.patch('money', m.id, { settled: true, date: today() }); toast(m.dir === 'in' ? '已記為入帳' : '已記為付清', { action: { label: '復原', run: () => store.patch('money', m.id, { settled: false, date: m.date }) } }); };
export function LedgerPage() {
  const d = useData(), now = today(), [month, setMonth] = useState(monthOf(now)), [all, setAll] = useState(false), [q, setQ] = useState(''), [dir, setDir] = useState(''), [brand, setBrand] = useState('');
  const m = byText(q), s = monthMoney(d, month), wait = receivables(d), pay = d.money.filter((x) => x.dir === 'out' && !x.settled).sort((a, b) => a.date.localeCompare(b.date));
  const list = d.money.filter((x) => (all || monthOf(x.date) === month) && (!dir || x.dir === dir) && (!brand || x.brandId === brand) && m(x.who, x.note, nameOf('projects', x.projectId), nameOf('brands', x.brandId))).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const row = (x: Money) => <li key={x.id} className="line"><button type="button" className="name" onClick={() => openDialog('money', { id: x.id })}>{x.who || x.note || '未命名'}</button><span className="muted">{x.date ? `${shortDate(x.date)}${x.date < now ? '，已過預計日' : ''}` : '日期未定'}</span><b>{nt(x.amount)}</b><Btn className="s" onClick={() => settle(x)}>{x.dir === 'in' ? '已入帳' : '已付清'}</Btn></li>;
  return (
    <>
      <Head title="收支" about="記下實際發生的錢，事業獲利與年度目標會跟著更新。"><Btn onClick={() => exportCsv('RERE收支', [['日期', '類型', '金額', '狀態', '歸類', '對象', '說明', '專案', '事業'], ...d.money.map((x) => [x.date, x.dir === 'in' ? '收入' : '支出', x.amount, x.settled ? (x.dir === 'in' ? '已入帳' : '已付清') : x.dir === 'in' ? '待收' : '待付', x.scope === 'biz' ? '事業' : '個人', x.who, x.note, nameOf('projects', x.projectId), nameOf('brands', x.brandId)])])}>匯出 CSV</Btn><Btn onClick={() => openDialog('money', { dir: 'out' })}>記支出</Btn><Btn kind="solid" id="add-income" onClick={() => openDialog('money', { dir: 'in' })}>記收入</Btn></Head>
      <div className="pager"><button type="button" className="icon" aria-label="上個月" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></button><h2>{+month.slice(0, 4)} 年 {+month.slice(5)} 月</h2><button type="button" className="icon" aria-label="下個月" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></button>{month !== monthOf(now) && <Btn className="s" onClick={() => setMonth(monthOf(now))}>回到本月</Btn>}</div>
      <dl className="now"><div><dt>已入帳</dt><dd>{nt(s.in)}<small>待收 {nt(s.inWait)}</small></dd></div><div><dt>已付出</dt><dd>{nt(s.out)}<small>待付 {nt(s.outWait)}</small></dd></div><div><dt>目前結餘</dt><dd>{nt(s.net)}<small>已入帳減已付出</small></dd></div><div><dt>預計月底</dt><dd>{nt(s.netAll)}<small>加上待收與待付</small></dd></div></dl>
      {(wait.length > 0 || pay.length > 0) && <div className="duo">{wait.length > 0 && <Sec title={`等待入帳 ${nt(wait.reduce((n, x) => n + x.amount, 0))}`}><ul className="list">{wait.map(row)}</ul></Sec>}{pay.length > 0 && <Sec title={`等待付款 ${nt(pay.reduce((n, x) => n + x.amount, 0))}`}><ul className="list">{pay.map(row)}</ul></Sec>}</div>}
      <Sec title="明細">
        {d.money.length > 0 && <div className="toolbar"><Search id="mn-q" value={q} onChange={setQ} placeholder="搜尋對象、說明、專案" /><Select label="範圍" value={all ? 'all' : 'month'} onChange={(v) => setAll(v === 'all')} options={[{ value: 'month', label: '這個月' }, { value: 'all', label: '全部期間' }]} /><Select label="類型" value={dir} onChange={setDir} options={[{ value: '', label: '收入與支出' }, { value: 'in', label: '收入' }, { value: 'out', label: '支出' }]} /><Select label="事業" value={brand} onChange={setBrand} options={brandOptions(d, '全部事業')} /></div>}
        {!list.length ? (d.money.length ? <p className="muted">這個範圍沒有收支紀錄。</p> : <Empty title="還沒有收支"><p>從最近一筆收入或支出開始就好。</p></Empty>)
          : <table className="table stackable"><thead><tr><th>項目</th><th>日期</th><th>狀態</th><th>專案或事業</th><th className="r">金額</th></tr></thead><tbody>{list.map((x) => <tr key={x.id}><td className="name"><button type="button" onClick={() => openDialog('money', { id: x.id })}>{x.note || x.who || (x.dir === 'in' ? '收入' : '支出')}</button>{x.note && x.who && <small>{x.who}</small>}</td><td data-l="日期">{shortDate(x.date)}</td><td data-l="狀態">{x.settled ? (x.dir === 'in' ? '已入帳' : '已付清') : x.dir === 'in' ? '待收' : '待付'}</td><td data-l="歸屬">{nameOf('projects', x.projectId) || nameOf('brands', x.brandId) || (x.scope === 'me' ? '個人' : '—')}</td><td data-l="金額" className="r"><b>{x.dir === 'in' ? '' : '−'}{nt(x.amount)}</b></td></tr>)}</tbody></table>}
      </Sec>
    </>
  );
}
