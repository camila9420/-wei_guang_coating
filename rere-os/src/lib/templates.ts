import type { Cat, Level, Milestone, Task } from './model.ts';
import { addDays, dayDiff, newId } from './util.ts';

/** after：要先完成第幾步（從 0 起算）；沒寫就是接在前一步之後。 */
interface Step { t: string; after?: number; day: number; min: number; e: Level; cat?: Cat; lever?: number; money?: number }
export interface Template { id: string; label: string; cat: Cat; growth: boolean; steps: Step[]; marks: { t: string; day: number }[] }
/** 時數與天數是常見起點，建立後都能修改。 */
export const TEMPLATES: Template[] = [
  { id: 'podcast', label: 'Podcast 單集製作', cat: 'create', growth: false, marks: [{ t: '錄音完成', day: 5 }, { t: '上線', day: 11 }], steps: [
    { t: '確定主題與來賓', day: 0, min: 60, e: 'mid' }, { t: '寫訪綱', day: 2, min: 90, e: 'high' }, { t: '錄音', day: 5, min: 120, e: 'high' }, { t: '剪輯', day: 8, min: 180, e: 'mid' }, { t: '寫標題與節目說明', day: 9, min: 45, e: 'mid' }, { t: '上架並發布貼文', day: 11, min: 45, e: 'low' }, { t: '挑出可再利用的片段', after: 3, day: 11, min: 30, e: 'low', lever: 3 }] },
  { id: 'host', label: '活動主持', cat: 'side', growth: false, marks: [{ t: '流程定稿', day: 10 }, { t: '活動當天', day: 14 }], steps: [
    { t: '確認需求、時間與報價', day: 0, min: 45, e: 'mid', money: 3 }, { t: '確認訂金', day: 3, min: 15, e: 'low', money: 3 }, { t: '蒐集活動與貴賓資料', after: 0, day: 6, min: 60, e: 'mid' }, { t: '寫主持稿', day: 10, min: 120, e: 'high' }, { t: '彩排', day: 13, min: 90, e: 'mid' }, { t: '活動主持', day: 14, min: 240, e: 'high' }, { t: '請款與感謝', day: 15, min: 20, e: 'low', money: 3 }] },
  { id: 'short', label: '短影音製作', cat: 'create', growth: false, marks: [{ t: '發布', day: 5 }], steps: [
    { t: '定題目與前三秒', day: 0, min: 30, e: 'mid' }, { t: '寫腳本', day: 1, min: 45, e: 'high' }, { t: '拍攝', day: 2, min: 60, e: 'high' }, { t: '剪輯與字幕', day: 4, min: 90, e: 'mid' }, { t: '發布', day: 5, min: 15, e: 'low' }, { t: '記錄成效', day: 12, min: 15, e: 'low', lever: 2 }] },
  { id: 'brand', label: '品牌建立', cat: 'side', growth: true, marks: [{ t: '定位確定', day: 14 }, { t: '對外公開', day: 45 }], steps: [
    { t: '寫下要解決誰的什麼問題', day: 3, min: 90, e: 'high', lever: 3 }, { t: '訪談三位目標客群', day: 12, min: 180, e: 'high', lever: 3 }, { t: '確定定位與一句話介紹', day: 14, min: 90, e: 'high', lever: 3 }, { t: '設計第一個服務與價格', day: 21, min: 120, e: 'high', lever: 3, money: 2 }, { t: '準備介紹頁與視覺', after: 2, day: 35, min: 240, e: 'mid', lever: 2 }, { t: '對外公開', day: 45, min: 60, e: 'mid', lever: 2 }] },
  { id: 'workshop', label: '工作坊籌備', cat: 'side', growth: true, marks: [{ t: '開放報名', day: 14 }, { t: '工作坊當天', day: 42 }], steps: [
    { t: '確定主題、對象與成果', day: 3, min: 90, e: 'high', lever: 3 }, { t: '估算成本與最低開班人數', day: 6, min: 60, e: 'mid', money: 3 }, { t: '確認場地與日期', day: 10, min: 60, e: 'mid' }, { t: '寫招生文案並開放報名', day: 14, min: 120, e: 'high', money: 2 }, { t: '設計流程與教材', after: 1, day: 32, min: 300, e: 'high', lever: 3 }, { t: '試跑一次', day: 37, min: 120, e: 'mid' }, { t: '工作坊當天', day: 42, min: 240, e: 'high', money: 2 }, { t: '整理回饋', day: 45, min: 60, e: 'low', lever: 2 }] },
  { id: 'deal', label: '商業合作', cat: 'side', growth: false, marks: [{ t: '合約確認', day: 10 }, { t: '交付', day: 30 }], steps: [
    { t: '釐清對方需求', day: 1, min: 60, e: 'mid' }, { t: '提案與報價', day: 5, min: 120, e: 'high', money: 3 }, { t: '確認合約與付款條件', day: 10, min: 45, e: 'mid', money: 3 }, { t: '執行', day: 25, min: 480, e: 'high' }, { t: '交付並修改', day: 30, min: 120, e: 'mid' }, { t: '請款', day: 31, min: 20, e: 'low', money: 3 }] },
  { id: 'work', label: '個人創作', cat: 'create', growth: false, marks: [{ t: '初稿', day: 14 }, { t: '發表', day: 30 }], steps: [
    { t: '寫下想表達的一件事', day: 0, min: 45, e: 'mid', lever: 2 }, { t: '蒐集素材', day: 5, min: 90, e: 'low' }, { t: '完成初稿', day: 14, min: 240, e: 'high', lever: 3 }, { t: '放幾天再修改', day: 22, min: 120, e: 'mid' }, { t: '發表', day: 30, min: 30, e: 'low' }] },
  { id: 'course', label: '課程學習', cat: 'learn', growth: false, marks: [{ t: '第一次實際應用', day: 14 }, { t: '完成作品', day: 30 }], steps: [
    { t: '寫下學完要用在哪裡', day: 0, min: 20, e: 'low', lever: 3 }, { t: '挑出最需要的三個單元', day: 1, min: 20, e: 'low' }, { t: '學習並做筆記', day: 10, min: 240, e: 'mid' }, { t: '實際用一次', day: 14, min: 90, e: 'high', lever: 3 }, { t: '做出一個作品', day: 30, min: 180, e: 'high', lever: 3 }] },
];
/** 任務會依步驟建立先後關係，首頁只會推薦目前能做的那一步。有開始與截止日時，按比例排進區間；只有其中一個時，從那一天推算。 */
export function applyTemplate(tpl: Template, start: string, due: string): { tasks: Partial<Task>[]; milestones: Milestone[]; start: string; due: string } {
  const main = Math.max(...tpl.marks.map((m) => m.day));
  const s = start || (due ? addDays(due, -main) : ''), span = s && due ? Math.max(0, dayDiff(s, due)) : main;
  const at = (day: number) => (s ? addDays(s, day <= main ? Math.round((day / main) * span) : span + day - main) : '');
  const ids = tpl.steps.map(newId);
  return {
    tasks: tpl.steps.map((x, i) => ({ id: ids[i], deps: i ? [ids[x.after ?? i - 1]] : [], title: x.t, due: at(x.day), est: x.min, energy: x.e, lever: x.lever ?? 0, money: x.money ?? 0, cat: x.cat ?? '' })),
    milestones: tpl.marks.map((m) => ({ id: newId(), title: m.t, due: at(m.day), done: false })), start: s, due: due || at(main),
  };
}
