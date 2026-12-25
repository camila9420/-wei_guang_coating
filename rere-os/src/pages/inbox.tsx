import { useState } from 'react';
import type { Inbox, InboxType } from '../lib/model.ts';
import { INBOX_TYPES } from '../lib/model.ts';
import { store, useAll } from '../lib/store.ts';
import { byText, nt, shortDate, ymd } from '../lib/util.ts';
import { inboxToMoney, inboxToTask, removeWithUndo } from '../ui/actions.ts';
import { Head } from '../ui/bits.tsx';
import { Area, Btn, Empty, go, openDialog, Search, Select, Tabs, toast } from '../ui/kit.tsx';

type Tab = 'new' | 'kept' | 'done';
const WENT: Record<string, string> = { tasks: '變成任務', projects: '變成專案', money: '記到收支' };
export function InboxPage() {
  const all = useAll('inbox'), [tab, setTab] = useState<Tab>('new'), [q, setQ] = useState(''), [type, setType] = useState('');
  const m = byText(q), n = (s: Tab) => all.filter((i) => i.state === s).length;
  const list = all.filter((i) => i.state === tab && m(i.text) && (!type || i.type === type)).sort((a, b) => b.createdAt - a.createdAt);
  return (
    <>
      <Head title="收件匣" about="先收集，再分類。每一筆只要決定一次：做、排成專案、留著，或刪除。"><Btn kind="solid" id="inbox-add" onClick={() => openDialog('capture')}>快速收集</Btn></Head>
      <Tabs label="狀態" value={tab} onChange={setTab} items={[{ id: 'new', label: '待整理', n: n('new') }, { id: 'kept', label: '留著參考', n: n('kept') }, { id: 'done', label: '已處理', n: n('done') }]} />
      {all.length > 0 && <div className="toolbar"><Search id="in-q" value={q} onChange={setQ} placeholder="搜尋收件匣" /><Select label="類型" value={type} onChange={setType} options={[{ value: '', label: '全部類型' }, ...INBOX_TYPES.map((t) => ({ value: t.id, label: t.label }))]} /></div>}
      {!list.length ? <Empty title={q || type ? '沒有符合的內容' : tab === 'new' ? '收件匣是空的' : '這裡還沒有內容'}>{tab === 'new' && !q && !type && <p>在任何頁面按「快速收集」或鍵盤 C，先記下來就好。</p>}</Empty>
        : <ul className="inbox">{list.map((i) => <Item key={i.id} i={i} />)}</ul>}
    </>
  );
}
function Item({ i }: { i: Inbox }) {
  const [edit, setEdit] = useState(false), cash = i.type === 'in' || i.type === 'out', project = i.type === 'idea' || i.type === 'deal';
  const set = (p: Partial<Inbox>) => store.patch('inbox', i.id, p);
  const keep = () => { set({ state: 'kept' }); toast('已留著參考', { action: { label: '復原', run: () => set({ state: 'new' }) } }); };
  const toProject = () => openDialog('project', { name: i.text.split('\n')[0].slice(0, 60), notes: i.text.includes('\n') ? i.text : '', template: i.type === 'deal' ? 'deal' : '', inboxId: i.id });
  const money = <Btn key="m" className="s" onClick={() => inboxToMoney(i)}>記到收支</Btn>, task = <Btn key="t" className="s" onClick={() => inboxToTask(i)}>變成任務</Btn>, proj = <Btn key="p" className="s" onClick={toProject}>變成專案</Btn>;
  return (
    <li data-id={i.id}>
      <div className="main">{edit ? <Area id={`in-${i.id}`} label="內容" value={i.text} onChange={(text) => set({ text })} rows={2} /> : <p className="text">{i.text}{i.amount > 0 && <b>　{nt(i.amount)}</b>}</p>}
        <p className="meta"><span>{shortDate(ymd(new Date(i.createdAt)))}</span>{i.state === 'done' && <span>{WENT[i.toKind] ?? '已處理'}{i.toId && i.toKind === 'projects' && store.get('projects', i.toId) && <button type="button" className="link" onClick={() => go('project', i.toId)}>打開</button>}{i.toKind === 'tasks' && store.get('tasks', i.toId) && <button type="button" className="link" onClick={() => openDialog('task', { id: i.toId })}>打開</button>}{i.toKind === 'money' && store.get('money', i.toId) && <button type="button" className="link" onClick={() => openDialog('money', { id: i.toId })}>打開</button>}</span>}</p></div>
      <div className="row"><Select label="類型" className="mini" value={i.type} onChange={(v) => set({ type: v as InboxType })} options={INBOX_TYPES.map((t) => ({ value: t.id, label: t.label }))} />
        {i.state !== 'done' && (cash ? [money, task] : project ? [proj, task] : [task, proj])}
        {i.state === 'new' ? <Btn className="s" onClick={keep}>留著</Btn> : <Btn className="s" onClick={() => set({ state: 'new', toKind: '', toId: '' })}>放回待整理</Btn>}
        <Btn className="s" kind="text" onClick={() => setEdit(!edit)}>{edit ? '完成' : '改字'}</Btn><Btn className="s" kind="text" onClick={() => removeWithUndo('inbox', i.id, i.text.slice(0, 20))}>刪除</Btn></div>
    </li>
  );
}
