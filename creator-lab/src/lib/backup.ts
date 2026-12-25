import type { Doc, Kind } from './model.ts';
import { KINDS, KIND_LABEL } from './model.ts';
import { hydrate } from './blank.ts';

export const APP_ID = 'sound-journey-creator-lab';
export const SCHEMA = 1;
export interface Backup { app: string; schema: number; exportedAt: string; data: Record<Kind, Doc[]> }

export function writeBackup(data: Record<Kind, Doc[]>): string {
  return JSON.stringify({ app: APP_ID, schema: SCHEMA, exportedAt: new Date().toISOString(), data } satisfies Backup, null, 1);
}

export interface ReadResult { data: Record<Kind, Doc[]>; exportedAt: string; total: number; counts: { label: string; n: number }[]; warnings: string[] }
export function readBackup(text: string): ReadResult {
  let raw: Partial<Backup>;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')) as Partial<Backup>; } catch { throw new Error('這不是有效的 JSON 檔，可能下載不完整。'); }
  if (!raw || raw.app !== APP_ID || !raw.data || typeof raw.data !== 'object') throw new Error('這不是 Creator Lab 的備份檔。');
  if (Number(raw.schema) > SCHEMA) throw new Error('這份備份來自較新版本的 Creator Lab，請先更新再匯入。');
  const warnings: string[] = [];
  const data = {} as Record<Kind, Doc[]>;
  let total = 0;
  for (const k of KINDS) {
    const rows = Array.isArray(raw.data[k]) ? raw.data[k] : [];
    const good = new Map<string, Doc>();
    for (const r of rows) { const d = hydrate(k, r); if (d) good.set(d.id, d); }
    if (good.size < rows.length) warnings.push(`${KIND_LABEL[k]}有 ${rows.length - good.size} 筆格式不正確，會略過。`);
    data[k] = [...good.values()];
    total += good.size;
  }
  return { data, exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '', total, warnings, counts: KINDS.filter((k) => k !== 'tchunks' && k !== 'meta').map((k) => ({ label: KIND_LABEL[k], n: data[k].length })) };
}
