import type { Money, Project, TimeLog } from './model.ts';

export interface Stats {
  received: number; incoming: number; unpaid: number; cost: number; minutes: number; labor: number;
  /** 已收 − 成本 */ cash: number;
  /** 已收 − 成本 − 工時成本 */ real: number;
  /** 報價 − 成本 − 工時成本 */ expected: number;
  /** 每小時實際賺到（已收 − 成本）÷ 工時；沒有工時為 null */ perHour: number | null;
}
export function projectStats(p: Project, logs: TimeLog[], money: Money[]): Stats {
  let received = 0, incoming = 0, cost = 0, minutes = 0;
  for (const m of money) if (m.projectId === p.id) { if (m.dir === 'out') cost += m.amount; else if (m.settled) received += m.amount; else incoming += m.amount; }
  for (const t of logs) if (t.projectId === p.id) minutes += t.minutes;
  const labor = (minutes / 60) * p.rate;
  const cash = received - cost;
  return { received, incoming, cost, minutes, labor, cash, real: cash - labor, unpaid: p.status === 'lost' || p.status === 'lead' ? 0 : Math.max(0, p.quote - received), expected: p.quote - cost - labor, perHour: minutes ? cash / (minutes / 60) : null };
}
export const sumStats = (list: Stats[]) => list.reduce((a, s) => ({
  received: a.received + s.received, incoming: a.incoming + s.incoming, unpaid: a.unpaid + s.unpaid, cost: a.cost + s.cost,
  minutes: a.minutes + s.minutes, labor: a.labor + s.labor, cash: a.cash + s.cash, real: a.real + s.real, expected: a.expected + s.expected, perHour: null as number | null,
}), { received: 0, incoming: 0, unpaid: 0, cost: 0, minutes: 0, labor: 0, cash: 0, real: 0, expected: 0, perHour: null as number | null });
