// 統一資料模型。鏈結方向：領域 → 年度目標 → 季度里程碑 → 月度行動 → 專案 → 任務 → 工時；事業 → 專案 → 收支。
export interface Doc { id: string; createdAt: number; updatedAt: number }

export type Mode = 'survive' | 'grow' | 'create';
export const MODES: { id: Mode; label: string; about: string }[] = [
  { id: 'survive', label: '生存', about: '先處理期限、財務與必要的事' },
  { id: 'grow', label: '成長', about: '先處理事業、學習與商業開發' },
  { id: 'create', label: '創造', about: '先處理作品、內容與創意' },
];

export type Cat = 'job' | 'side' | 'create' | 'learn' | 'move' | 'family' | 'love' | 'solo' | 'rest';
export const CATS: { id: Cat; label: string; work: boolean }[] = [
  { id: 'job', label: '正職', work: true }, { id: 'side', label: '副業', work: true }, { id: 'create', label: '創作', work: true }, { id: 'learn', label: '學習', work: true },
  { id: 'move', label: '運動', work: false }, { id: 'family', label: '家人與朋友', work: false }, { id: 'love', label: '親密關係', work: false }, { id: 'solo', label: '獨處', work: false }, { id: 'rest', label: '休息', work: false },
];
export const catLabel = (c: string) => CATS.find((x) => x.id === c)?.label ?? '';
export type Hours = Record<Cat, number>;

export type Factor = 'deadline' | 'money' | 'goal' | 'unlock' | 'effort' | 'energy' | 'lever' | 'fit';
export const FACTORS: { id: Factor; label: string; about: string }[] = [
  { id: 'deadline', label: '截止期限', about: '越接近期限分數越高' },
  { id: 'money', label: '財務影響', about: '任務的財務影響，或專案有待收款' },
  { id: 'goal', label: '目標關聯', about: '連到本月重點、季度或年度目標' },
  { id: 'unlock', label: '解開依賴', about: '完成後有其他任務能開始' },
  { id: 'effort', label: '容易完成', about: '預估時間越短分數越高' },
  { id: 'energy', label: '精力相符', about: '和今天的精力是否相配' },
  { id: 'lever', label: '長期累積', about: '你標記的長期價值' },
  { id: 'fit', label: '模式相符', about: '任務類別是否屬於目前模式' },
];
export type Weights = Record<Factor, number>;
export const DEFAULT_WEIGHTS: Record<Mode, Weights> = {
  survive: { deadline: 10, money: 9, goal: 3, unlock: 5, effort: 4, energy: 3, lever: 1, fit: 2 },
  grow: { deadline: 6, money: 5, goal: 9, unlock: 5, effort: 1, energy: 3, lever: 8, fit: 6 },
  create: { deadline: 5, money: 1, goal: 5, unlock: 3, effort: 1, energy: 6, lever: 6, fit: 10 },
};
export const MODE_CATS: Record<Mode, Cat[]> = { survive: ['job', 'side'], grow: ['side', 'learn'], create: ['create'] };

export type Level = '' | 'low' | 'mid' | 'high';
export interface Meta extends Doc {
  year: number; star: string; starNote: string; mode: Mode; quarterFocus: Record<string, string>;
  growthLimit: number; weekPlan: Hours; sleep: number; highEnergy: number; monthBudget: number; profitLine: number;
  weights: Record<Mode, Weights>; energyDate: string; energy: Level; timerTask: string; timerStart: number; lastBackupAt: number; demo: boolean;
}
export interface Review { id: string; date: string; text: string }
export interface Area extends Doc { name: string; order: number; vision: string; metric: string; resources: string; obstacles: string; reviewEvery: 'month' | 'quarter'; reviews: Review[] }
export const DEFAULT_AREAS = ['事業與使命', '財務與富足', '健康與身體', '親密關係', '自我成長', '創造力與個人品牌', '自由與生活體驗', '家人、人際與合作夥伴'];

export type GoalLevel = 'year' | 'quarter' | 'month';
export const GOAL_LEVEL: Record<GoalLevel, string> = { year: '年度目標', quarter: '季度里程碑', month: '月度行動' };
export type Measure = 'auto' | 'number' | 'manual';
export type Source = 'typed' | 'month-income' | 'avg-income' | 'year-income';
export const SOURCES: { value: Source; label: string }[] = [
  { value: 'typed', label: '我自己更新' }, { value: 'month-income', label: '自動：當月已入帳收入' }, { value: 'avg-income', label: '自動：今年月均已入帳收入' }, { value: 'year-income', label: '自動：今年累計已入帳收入' },
];
export interface Goal extends Doc {
  areaId: string; parentId: string; level: GoalLevel; period: string; title: string; status: 'active' | 'done' | 'dropped'; focus: boolean;
  measure: Measure; unit: string; from: number; to: number; now: number; source: Source; percent: number; resources: string; obstacles: string; note: string;
}

export const STAGES = ['靈感', '孵化', '市場驗證', '建立品牌', '開始營收', '穩定營運', '擴張', '暫停', '結束'] as const;
export type Verdict = '加碼' | '維持' | '驗證' | '暫停' | '退出';
export const VERDICTS: Verdict[] = ['加碼', '維持', '驗證', '暫停', '退出'];
export interface Brand extends Doc {
  name: string; type: 'job' | 'own' | 'personal'; order: number; position: string; model: string; audience: string; offers: string; sources: string; edge: string;
  stage: string; yearTarget: number; hasEstimate: boolean; estIncome: number; estCost: number; potential: number; growth: string; next: string; verdict: string;
}

export type ProjectStatus = 'idea' | 'active' | 'hold' | 'done' | 'dropped';
export const PROJECT_STATUS: { id: ProjectStatus; label: string }[] = [
  { id: 'idea', label: '構想中' }, { id: 'active', label: '進行中' }, { id: 'hold', label: '暫停' }, { id: 'done', label: '完成' }, { id: 'dropped', label: '不做了' },
];
export interface Milestone { id: string; title: string; due: string; done: boolean }
export interface Link { id: string; label: string; url: string }
export interface Project extends Doc {
  name: string; brandId: string; goalId: string; template: string; status: ProjectStatus; growth: boolean; cat: Cat; client: string; start: string; due: string;
  milestones: Milestone[]; links: Link[]; notes: string; budget: number; went: string; hard: string; learned: string; after: string;
}
export type TaskStatus = 'todo' | 'doing' | 'waiting' | 'done';
export const TASK_STATUS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: '待辦' }, { id: 'doing', label: '進行中' }, { id: 'waiting', label: '等別人' }, { id: 'done', label: '完成' },
];
export interface Sub { id: string; title: string; done: boolean }
export interface Task extends Doc {
  title: string; projectId: string; goalId: string; status: TaskStatus; cat: Cat | ''; due: string; week: string; day: string; at: string; est: number; energy: Level;
  money: number; lever: number; deps: string[]; subs: Sub[]; note: string; pin: string; later: string; doneAt: string;
}
export interface Log extends Doc { date: string; min: number; cat: Cat; taskId: string; projectId: string; brandId: string; note: string }
export interface Money extends Doc { dir: 'in' | 'out'; amount: number; date: string; settled: boolean; scope: 'biz' | 'me'; brandId: string; projectId: string; who: string; note: string }
export interface Person { id: string; name: string; need: string; done: boolean }
/** 一週的資源計畫；extra 是沒有逐筆記錄、直接補上的實際時數（小時）。 */
export interface Week extends Doc { monday: string; plan: Hours; extra: Hours; people: Person[] }

export type InboxType = 'todo' | 'task' | 'idea' | 'out' | 'in' | 'deal' | 'note' | 'decision';
export const INBOX_TYPES: { id: InboxType; label: string }[] = [
  { id: 'todo', label: '待處理' }, { id: 'task', label: '任務' }, { id: 'idea', label: '靈感' }, { id: 'out', label: '支出' }, { id: 'in', label: '收入' }, { id: 'deal', label: '商機' }, { id: 'note', label: '筆記' }, { id: 'decision', label: '決策' },
];
export interface Inbox extends Doc { type: InboxType; text: string; amount: number; date: string; state: 'new' | 'kept' | 'done'; toKind: string; toId: string }

export interface DocMap { meta: Meta; areas: Area; goals: Goal; brands: Brand; projects: Project; tasks: Task; logs: Log; money: Money; weeks: Week; inbox: Inbox }
export type Kind = keyof DocMap;
export const KINDS: Kind[] = ['meta', 'areas', 'goals', 'brands', 'projects', 'tasks', 'logs', 'money', 'weeks', 'inbox'];
export const KIND_LABEL: Record<Kind, string> = { meta: '設定', areas: '領域', goals: '目標', brands: '事業', projects: '專案', tasks: '任務', logs: '工時', money: '收支', weeks: '週計畫', inbox: '收件匣' };
export const META_ID = 'main';
/** 計算函式的輸入：整個工作區的快照，不依賴畫面或儲存方式。 */
export type Data = { [K in Exclude<Kind, 'meta'>]: DocMap[K][] } & { meta: Meta };
