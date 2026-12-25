import type { Cat, Inbox, Kind, Project, ProjectStatus, Task } from '../lib/model.ts';
import { KIND_LABEL } from '../lib/model.ts';
import { store } from '../lib/store.ts';
import { catOf, growthActive, loggedOn, planOf } from '../lib/calc.ts';
import { hrs, mondayOf, today, toCsv } from '../lib/util.ts';
import { confirm, download, openDialog, toast } from './kit.tsx';

export function removeWithUndo(kind: Kind, id: string, name: string, after?: () => void) {
  const refs = store.related(kind, id), extra = refs.length - 1;
  const what = kind === 'projects' ? '任務' : '下層目標';
  confirm({
    title: `刪除「${name || '未命名'}」？`, yes: '刪除',
    body: extra ? `會一起刪除 ${extra} 筆${what}。工時與收支紀錄會保留。刪除後可以立刻復原。` : kind === 'brands' ? '相關的專案、工時與收支都會保留，只是不再連到這個事業。刪除後可以立刻復原。' : '刪除後可以立刻復原。',
    run: () => { after?.(); const undo = store.remove(refs); toast(`已刪除${KIND_LABEL[kind]}「${name || '未命名'}」`, { action: { label: '復原', run: undo } }); },
  });
}
export function toggleTask(t: Task) {
  if (t.status === 'done') { store.patch('tasks', t.id, { status: 'todo', doneAt: '' }); return; }
  store.patch('tasks', t.id, { status: 'done', doneAt: today() });
  if (store.meta().timerTask === t.id) stopTimer();
  else if (t.est && !loggedOn(store.data(), t.id)) toast(`完成「${t.title}」`, { action: { label: `記 ${hrs(t.est)}`, run: () => { addLog(t.id, t.est); toast('已記錄工時'); } } });
  else toast(`完成「${t.title}」`);
}
export function addLog(taskId: string, min: number, date = today()) {
  const t = store.get('tasks', taskId), p = t && store.get('projects', t.projectId);
  store.add('logs', { date, min, taskId, projectId: t?.projectId ?? '', brandId: p?.brandId ?? '', cat: t ? catOf(store.data(), t) : 'side' });
}
export function startTimer(taskId: string) {
  if (store.meta().timerTask) stopTimer();
  const t = store.get('tasks', taskId);
  if (t?.status === 'todo') store.patch('tasks', taskId, { status: 'doing' });
  store.setMeta({ timerTask: taskId, timerStart: Date.now() });
}
export function stopTimer() {
  const m = store.meta();
  if (!m.timerTask) return;
  const min = Math.max(1, Math.round((Date.now() - m.timerStart) / 60_000));
  // 忘記關掉的計時不直接寫入，讓使用者確認實際時間
  if (min > 480) openDialog('log', { taskId: m.timerTask, min: 60, note: '計時超過 8 小時，請填實際時間' });
  else { addLog(m.timerTask, min); toast(`已記錄 ${min} 分鐘`); }
  store.setMeta({ timerTask: '', timerStart: 0 });
}
/** 排到某一週或某一天；空字串代表放回待排。 */
export const planTask = (id: string, week: string, day = '') => store.patch('tasks', id, { week, day });

export function setProjectStatus(p: Project, status: ProjectStatus) {
  const go = () => { store.patch('projects', p.id, { status }); if (status === 'done') toast(`「${p.name}」完成`, { action: { label: '寫復盤', run: () => { location.hash = `#project-${p.id}`; } } }); };
  guardLimit(p.id, p.growth && status === 'active', go);
}
/** 成長型專案超過上限時，先說明資源衝突再讓使用者決定。 */
export function guardLimit(id: string, willCount: boolean, go: () => void) {
  const m = store.meta(), others = growthActive(store.data()).filter((x) => x.id !== id);
  if (!willCount || others.length < m.growthLimit) { go(); return; }
  const side = planOf(store.data(), mondayOf(today())).side;
  confirm({
    title: '注意力已經滿了', yes: '還是要開始',
    body: `已經有 ${others.length} 個成長型專案進行中：${others.map((x) => x.name).join('、')}。上限是 ${m.growthLimit} 個。${side ? `每週副業時間 ${side} 小時，平均分給 ${others.length + 1} 個，每個約 ${Math.round((side / (others.length + 1)) * 10) / 10} 小時。` : ''}可以先放在「構想中」，或先暫停其中一個。`,
    run: go,
  });
}
export const settleInbox = (id: string, kind: string, toId: string) => { if (id && store.get('inbox', id)) store.patch('inbox', id, { state: 'done', toKind: kind, toId }); };
export function inboxToTask(i: Inbox) {
  const t = store.add('tasks', { title: i.text.split('\n')[0].slice(0, 120), note: i.text.includes('\n') ? i.text : '', due: i.date });
  settleInbox(i.id, 'tasks', t.id);
  toast('已變成任務', { action: { label: '補細節', run: () => openDialog('task', { id: t.id }) } });
}
export function inboxToMoney(i: Inbox) {
  const dir = i.type === 'in' ? 'in' : 'out';
  if (!i.amount) { openDialog('money', { dir, note: i.text, date: i.date, inboxId: i.id }); return; }
  const m = store.add('money', { dir, amount: i.amount, date: i.date || today(), note: i.text, scope: 'me' });
  settleInbox(i.id, 'money', m.id);
  toast('已記到收支', { action: { label: '補細節', run: () => openDialog('money', { id: m.id }) } });
}
export const exportCsv = (name: string, rows: (string | number)[][]) => void download(`${name}_${today()}.csv`, toCsv(rows));
export const catOptions = (cats: { id: Cat; label: string }[]) => cats.map((c) => ({ value: c.id, label: c.label }));
