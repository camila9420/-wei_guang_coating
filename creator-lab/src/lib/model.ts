// 資料模型與固定選項。所有文件都是純 JSON，方便雲端、IndexedDB 與備份檔共用同一格式。

export interface Doc { id: string; createdAt: number; updatedAt: number }

export type Kind =
  | 'shows' | 'episodes' | 'transcripts' | 'tchunks' | 'marks' | 'pieces'
  | 'analyses' | 'projects' | 'timelogs' | 'money' | 'meta';

export const KINDS: Kind[] = ['shows', 'episodes', 'transcripts', 'tchunks', 'marks', 'pieces', 'analyses', 'projects', 'timelogs', 'money', 'meta'];
/** 逐字稿內文較大，切塊存放並於需要時才讀取，其餘在啟動時載入。 */
export const LIVE_KINDS = KINDS.filter((k) => k !== 'tchunks') as Exclude<Kind, 'tchunks'>[];

export const KIND_LABEL: Record<Kind, string> = {
  shows: '節目', episodes: '單集', transcripts: '逐字稿', tchunks: '逐字稿內文區塊', marks: '標記',
  pieces: '內容', analyses: 'AI 分析紀錄', projects: '商業專案', timelogs: '工時', money: '收支', meta: '設定',
};

// ── 節目 ─────────────────────────────────────────────
export interface PlatformLink { name: string; url: string }
export interface Show extends Doc {
  name: string; tagline: string; kind: string; status: 'active' | 'paused' | 'ended';
  hosts: string; cadence: string; description: string;
  audience: string; tone: string; avoid: string; cta: string;
  color: string; accent: string;
  platforms: PlatformLink[]; hashtags: string[];
}
export const SHOW_KINDS = ['Podcast', '廣播節目', '影音節目', '客戶代製'];
export const SHOW_STATUS = { active: '製作中', paused: '暫停', ended: '已完結' } as const;
export const PLATFORM_OPTIONS = ['Apple Podcasts', 'Spotify', 'KKBOX', 'YouTube', 'SoundOn', 'Firstory', '廣播電台', 'Instagram', 'Threads', 'Facebook', 'TikTok', 'LINE', '電子報', '網站'];
export const PALETTE: { name: string; color: string; accent: string }[] = [
  { name: '鈷藍 × 粉桃', color: '#1233C4', accent: '#FFC2D1' },
  { name: '朱紅 × 天青', color: '#F2401B', accent: '#BFE6FF' },
  { name: '粉桃 × 鈷藍', color: '#FFC2D1', accent: '#1233C4' },
  { name: '檸檬 × 葡萄紫', color: '#FFE23D', accent: '#5B2BC9' },
  { name: '墨綠 × 橙', color: '#0C4B3E', accent: '#FF7A2F' },
  { name: '葡萄紫 × 檸檬', color: '#5B2BC9', accent: '#FFE23D' },
  { name: '天青 × 朱紅', color: '#A9DBFA', accent: '#E8360F' },
  { name: '墨黑 × 螢光粉', color: '#15161F', accent: '#FF5C93' },
];

// ── 單集 ─────────────────────────────────────────────
export type Stage = 'plan' | 'outline' | 'record' | 'edit' | 'review' | 'publish' | 'done';
export const STAGES: { id: Stage; label: string; verb: string }[] = [
  { id: 'plan', label: '企劃', verb: '定題與切角' },
  { id: 'outline', label: '訪綱', verb: '擬題與開場' },
  { id: 'record', label: '錄音', verb: '進棚收音' },
  { id: 'edit', label: '剪輯', verb: '剪接與混音' },
  { id: 'review', label: '審稿', verb: '試聽與修改' },
  { id: 'publish', label: '發布', verb: '上架與宣傳' },
  { id: 'done', label: '已上線', verb: '完成' },
];
export const stageIndex = (s: Stage) => STAGES.findIndex((x) => x.id === s);
export const stageLabel = (s: Stage) => STAGES[stageIndex(s)]?.label ?? s;

export interface CheckItem { id: string; text: string; done: boolean }
export interface Question { id: string; text: string; note: string; asked: boolean }
export interface ReviewNote { id: string; at: string; text: string; resolved: boolean }
export interface PublishItem { id: string; platform: string; url: string; done: boolean }
export interface Episode extends Doc {
  showId: string; no: string; title: string; stage: Stage; tags: string[];
  guest: string; angle: string; goal: string; refs: string;
  opening: string; questions: Question[]; closing: string;
  recordDate: string; recordPlace: string; recordNote: string; audioFile: string;
  editNote: string; duration: string; masterUrl: string;
  reviewer: string; reviews: ReviewNote[];
  publishDate: string; publishes: PublishItem[]; showNotes: string;
  checks: Partial<Record<Stage, CheckItem[]>>;
  stageLog: { stage: Stage; at: number }[];
}
export const DEFAULT_CHECKS: Record<Stage, string[]> = {
  plan: ['一句話說得出這集在講什麼', '確認來賓與檔期', '查過同主題的其他節目'],
  outline: ['訪綱寄給來賓', '確認敏感題與不談的題目', '寫好開場與收尾'],
  record: ['試音並確認輸入電平', '備份錄音原始檔', '取得來賓授權同意'],
  edit: ['剪掉口誤與空白', '音量響度統一', '片頭片尾與音樂授權確認'],
  review: ['完整試聽一次', '人名、數字、機構名稱查證', '來賓或客戶確認'],
  publish: ['標題與節目摘要定稿', '封面圖上傳', '社群貼文排程'],
  done: [],
};

// ── 逐字稿 ───────────────────────────────────────────
/** i 為段落編號（從 1 開始）；a、b 保留檔案裡的原始時間碼字串，沒有就是空字串。 */
export interface Seg { i: number; a: string; b: string; s: string; t: string }
export interface Transcript extends Doc {
  showId: string; fileName: string; format: 'srt' | 'vtt' | 'txt'; hasTime: boolean;
  segCount: number; chars: number; durationMs: number; rev: string; chunks: number; edited: number;
}
export interface TChunk extends Doc { epId: string; rev: string; n: number; segs: Seg[] }

// ── 標記 ─────────────────────────────────────────────
export type MarkType = 'highlight' | 'quote' | 'cut' | 'check';
export const MARK_TYPES: { id: MarkType; label: string; hint: string }[] = [
  { id: 'highlight', label: '精華', hint: '值得單獨剪成一支的段落' },
  { id: 'quote', label: '金句', hint: '一句話就能傳播' },
  { id: 'cut', label: '切點', hint: '章節轉換或建議剪掉的位置' },
  { id: 'check', label: '待查證', hint: '人名、數字、說法需要確認' },
];
export const markLabel = (t: MarkType) => MARK_TYPES.find((m) => m.id === t)?.label ?? t;
export type Source = 'manual' | 'ai' | 'import' | 'demo';
export const SOURCE_LABEL: Record<Source, string> = { manual: '手動', ai: 'Claude 產出', import: '匯入', demo: '示範資料' };

export interface UseLog { id: string; date: string; where: string; note: string }
export interface Reusable { tags: string[]; fav: boolean; uses: UseLog[] }
export interface Mark extends Doc, Reusable {
  epId: string; showId: string; type: MarkType; from: number; to: number;
  a: string; b: string; text: string; title: string; note: string; source: Source;
}

// ── 再製內容 ─────────────────────────────────────────
export type PieceType = 'short_title' | 'hook' | 'quote' | 'post' | 'summary' | 'hashtag' | 'knowledge';
export const PIECE_TYPES: { id: PieceType; label: string; unit: string; hint: string }[] = [
  { id: 'short_title', label: '短影音標題', unit: '則', hint: '建議 20 字內，手機一行看得完' },
  { id: 'hook', label: '前三秒鉤子', unit: '則', hint: '開口第一句，三秒約 13 個字' },
  { id: 'quote', label: '金句', unit: '句', hint: '必須是節目裡的原話' },
  { id: 'post', label: '社群貼文', unit: '篇', hint: '各平台字數上限會自動檢查' },
  { id: 'summary', label: '節目摘要', unit: '篇', hint: '上架平台的節目說明' },
  { id: 'hashtag', label: 'Hashtag', unit: '組', hint: '一組一則，用空白分隔' },
  { id: 'knowledge', label: '知識卡', unit: '張', hint: '可以跨集重複使用的觀點、方法或事實' },
];
export const pieceLabel = (t: PieceType) => PIECE_TYPES.find((p) => p.id === t)?.label ?? t;
export interface Evidence { seg: number; time: string; quote: string }
export interface Piece extends Doc, Reusable {
  epId: string; showId: string; type: PieceType; platform: string; title: string; text: string;
  status: 'draft' | 'ready' | 'used'; markId: string; evidence: Evidence[]; needsCheck: boolean;
  checkNote: string; source: Source;
}
export const PIECE_STATUS = { draft: '草稿', ready: '可發布', used: '已使用' } as const;
export const SOCIALS = ['Instagram', 'Threads', 'Facebook', 'YouTube', 'X', 'TikTok', 'LINE', '電子報'];
/** 平台官方文字上限，用於提醒，不會自動截斷。 */
export const LIMITS: Record<string, number> = { Instagram: 2200, Threads: 500, Facebook: 63206, YouTube: 5000, X: 280, TikTok: 2200 };

// ── AI 分析 ──────────────────────────────────────────
export type Verdict = 'pass' | 'warn' | 'fail';
export interface Finding {
  id: string; group: 'mark' | 'piece'; state: 'new' | 'kept' | 'dropped';
  verdict: Verdict; issues: string[];
  markType: MarkType; pieceType: PieceType; platform: string; title: string; text: string; reason: string;
  from: number; to: number; a: string; b: string; evidence: Evidence[]; tags: string[];
}
export interface Analysis extends Doc { epId: string; source: Source; focus: 'marks' | 'pieces'; range: string; findings: Finding[]; skipped: number }

// ── 商業 ─────────────────────────────────────────────
export type ProjectStatus = 'lead' | 'quoted' | 'active' | 'delivered' | 'closed' | 'lost';
export const PROJECT_STATUS: { id: ProjectStatus; label: string }[] = [
  { id: 'lead', label: '洽談' }, { id: 'quoted', label: '已報價' }, { id: 'active', label: '執行中' },
  { id: 'delivered', label: '已交付' }, { id: 'closed', label: '已結案' }, { id: 'lost', label: '未成案' },
];
export interface Project extends Doc {
  name: string; client: string; contact: string; showId: string; type: string; status: ProjectStatus;
  quote: number; tax: string; estHours: number; rate: number; startDate: string; dueDate: string; note: string;
}
export const PROJECT_TYPES = ['Podcast 代製', '單集製作', '短影音剪輯', '配音旁白', '活動主持', '課程講座', '業配合作', '顧問諮詢', '其他'];
export const TAX_OPTIONS = ['未稅', '含稅', '免稅或勞報'];
export interface TimeLog extends Doc { projectId: string; date: string; minutes: number; task: string; note: string }
export const TASKS = ['企劃', '訪綱', '錄音', '剪輯', '審稿', '發布', '短影音', '會議溝通', '行政', '其他'];
export interface Money extends Doc { projectId: string; dir: 'in' | 'out'; date: string; amount: number; category: string; note: string; settled: boolean }
export const IN_CATS = ['訂金', '期中款', '尾款', '一次付清', '贊助分潤', '其他收入'];
export const OUT_CATS = ['來賓車馬費', '錄音室場租', '外包剪輯', '外包設計', '音樂與素材授權', '軟體訂閱', '器材', '交通', '稅費', '其他支出'];

// ── 設定（單一文件）───────────────────────────────────
export interface Meta extends Doc {
  studio: string; rate: number; lastBackupAt: number;
  timer: { projectId: string; task: string; startedAt: number } | null;
}
export const META_ID = 'workspace';

export interface DocMap {
  shows: Show; episodes: Episode; transcripts: Transcript; tchunks: TChunk; marks: Mark; pieces: Piece;
  analyses: Analysis; projects: Project; timelogs: TimeLog; money: Money; meta: Meta;
}
